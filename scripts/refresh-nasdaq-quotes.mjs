import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {checkedUSListings,nasdaqHistoryUrl} from '../lib/core/nasdaq-close-check.ts';
import {listingReference,shiftListingSession} from '../lib/core/listing-sessions.ts';
import {usHistoryURL,usPriceTape} from '../lib/core/us-equity-tape.ts';
import {boundedBytes} from '../lib/server/response-size.ts';

const day=86400000;
const sha256=text=>createHash('sha256').update(text,'utf8').digest('hex');
const iso=at=>new Date(at).toISOString().slice(0,10);
class ProviderUnavailable extends Error {}
const headers={Accept:'application/json','User-Agent':'NecessityResearchDemo/1.0 (https://necessity-markets.c9f6jspny4.chatgpt.site; public data research)'};
async function readPublicJSON(url,maxBytes,request){
    const deadline=AbortSignal.timeout(25000);
    let response;
    try{response=await request(url,{headers,redirect:'manual',signal:deadline});}
    catch{throw new ProviderUnavailable('public provider connection failed');}
    const media=(response.headers.get('content-type')??'').toLowerCase();
    const temporary=[403,408,425,429].includes(response.status)||response.status>=500;
    if(response.status!==200&&!temporary)throw Error('unverified public response');
    let bytes;
    try{bytes=response.body?await boundedBytes(response,maxBytes):new Uint8Array();}
    catch(error){
        if(deadline.aborted||error instanceof TypeError||['TimeoutError','AbortError','NetworkError'].includes(error.name))
            throw new ProviderUnavailable('public provider response interrupted');
        throw error;
    }
    const body=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
    const financialFields=/"(?:symbol|rows|tradesTable|totalRecords|close)"\s*:/i.test(body);
    if(temporary){
        if(financialFields)throw Error('unverified data returned with an error status');
        if(body.trim()&&(media.includes('json')||/^\s*[\[{]/.test(body))){
            const issue=JSON.parse(body);
            if(!issue||typeof issue!=='object'||Array.isArray(issue)||issue.data!=null||
                issue.status?.rCode===200)throw Error('unverified data returned with an error status');
        }
        throw new ProviderUnavailable('public provider HTTP '+response.status);
    }
    if(media.includes('text/html')&&!financialFields&&/^\s*(?:<!doctype html|<html)/i.test(body)&&
        /access denied|request blocked|just a moment|verification required/i.test(body))throw new ProviderUnavailable('public provider unavailable');
    if(!media.includes('json'))throw Error('unverified public response');
    return {body,json:JSON.parse(body)};
}

function validPrior(row,symbol,url,last,now){
    if(!row||row.symbol!==symbol||row.url!==url||typeof row.body!=='string'||Buffer.byteLength(row.body)>100000||
        typeof row.capturedAt!=='string'||!Number.isFinite(Date.parse(row.capturedAt))||new Date(Date.parse(row.capturedAt)).toISOString()!==row.capturedAt||
        now-Date.parse(row.capturedAt)<0||now-Date.parse(row.capturedAt)>=2*day||sha256(row.body)!==row.sha256||
        row.sessions!==10)return false;
    const through=Date.parse(row.through);
    if(through!==last&&through!==shiftListingSession('US',last,-1))return false;
    return row.from===iso(shiftListingSession('US',through,-9));
}

async function capture(symbol,old,now,request,clock){
    const anchor=Math.floor(now/day)*day,last=listingReference(symbol,anchor)-day;
    const url=nasdaqHistoryUrl(symbol,last),prior=validPrior(old,symbol,url,last,now)?old:null;
    let article,retained=false;
    try{
        const data=await readPublicJSON(url,100000,request);
        article={symbol,url,capturedAt:new Date(clock()).toISOString(),body:data.body,sha256:sha256(data.body)};
    }catch(error){
        if(!(error instanceof ProviderUnavailable)||!prior)throw error;
        article=prior;retained=true;
    }
    // Check both fresh and retained Nasdaq bytes against a separately fetched primary tape.
    const primary=await readPublicJSON(usHistoryURL(symbol),2500000,request);
    const tape=await usPriceTape(symbol,anchor,async source=>{
        if(source===usHistoryURL(symbol))return primary.json;
        if(source===url)return JSON.parse(article.body);
        throw Error('unrecognized public source');
    },1080,undefined,true);
    const cross=tape.priceCrossCheck;
    if(!cross||cross.url!==url||cross.sessions!==10||retained&&(article.from!==cross.from||article.through!==cross.through))throw Error('unverified price overlap');
    const {from,through,sessions}=cross;
    return {record:{...article,from,through,sessions},retained};
}

export async function refreshNasdaqQuotes(previous,{request=fetch,clock=Date.now}={}){
    const now=clock(),quotes={},updated=[],retained=[],withheld={};
    const symbols=Object.keys(checkedUSListings);
    // Nasdaq's public history is often slower than the primary feed. Limit demand
    // and give each official response a bounded time to complete.
    for(let i=0;i<symbols.length;i+=2){
        await Promise.all(symbols.slice(i,i+2).map(async symbol=>{
            try{
                const result=await capture(symbol,previous?.schema===1?previous.quotes?.[symbol]:null,now,request,clock);
                quotes[symbol]=result.record;
                (result.retained?retained:updated).push(symbol);
            }catch(error){withheld[symbol]=error instanceof ProviderUnavailable?error.message:'provider data or price overlap could not be verified';}
        }));
    }
    return {publication:{schema:1,quotes:Object.fromEntries(Object.entries(quotes).sort(([a],[b])=>a.localeCompare(b)))},updated,retained,withheld};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const [previousPath,outputPath]=process.argv.slice(2);if(!previousPath||!outputPath)throw Error('Pass prior and output paths.');
    let previous;
    try{previous=JSON.parse(await readFile(previousPath,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
    const {publication,updated,retained,withheld}=await refreshNasdaqQuotes(previous);
    console.log('Nasdaq corroboration',JSON.stringify({updated,retained,withheld}));
    await writeFile(outputPath,JSON.stringify(publication)+'\n');
}
