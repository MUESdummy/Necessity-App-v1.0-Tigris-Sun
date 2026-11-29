import {nasdaqHistoryUrl,NasdaqHistoryError,type CheckedUSSymbol,type PriceCrossCheck} from '../core/nasdaq-close-check.ts';
import {listingReference} from '../core/listing-sessions.ts';
import {DAY} from '../core/trial.ts';
import {usHistoryURL,usPriceTape} from '../core/us-equity-tape.ts';
import {boundedText} from './response-size.ts';

export const nasdaqCopyUrl='https://raw.githubusercontent.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/weather-data/market-nasdaq.json';
const copyMaxAge=2*DAY;
type VerifiedCopy={raw:unknown;from:string;through:string;provenance:NonNullable<PriceCrossCheck['publicCopy']>};
type CopyRecord={symbol?:string;url?:string;capturedAt?:string;body?:string;sha256?:string;from?:string;through?:string;sessions?:number};
type CopyEnvelope={schema?:number;quotes?:Record<string,CopyRecord>};
const unavailable=()=>new NasdaqHistoryError();

async function readPublicCopy(symbol:CheckedUSSymbol,url:string,now:number,signal:AbortSignal,request:typeof fetch):Promise<VerifiedCopy>{
    const response=await request(nasdaqCopyUrl,{redirect:'manual',signal:AbortSignal.any([signal,AbortSignal.timeout(12000)])});
    if(response.status!==200)throw unavailable();
    const publication=JSON.parse(await boundedText(response,650_000)) as CopyEnvelope;
    const item=publication?.quotes?.[symbol];
    if(publication?.schema!==1||item?.symbol!==symbol||item.url!==url||typeof item.capturedAt!=='string'||
        typeof item.body!=='string'||item.body.length>100_000||typeof item.sha256!=='string'||!/^[a-f0-9]{64}$/.test(item.sha256)||
        typeof item.from!=='string'||typeof item.through!=='string'||item.sessions!==10)throw unavailable();
    const at=Date.parse(item.capturedAt),through=Date.parse(item.through+'T00:00:00Z');
    if(!Number.isFinite(at)||new Date(at).toISOString()!==item.capturedAt||at>now||now-at>=copyMaxAge||
        !Number.isFinite(through)||at<through+DAY)throw unavailable();
    const bytes=new TextEncoder().encode(item.body);
    if(bytes.length>100_000)throw unavailable();
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    const hash=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
    if(hash!==item.sha256)throw unavailable();
    return {raw:JSON.parse(item.body),from:item.from,through:item.through,
        provenance:{url:nasdaqCopyUrl,capturedAt:item.capturedAt,sha256:hash}};
}

async function readNasdaq(url:string,signal:AbortSignal,request:typeof fetch):Promise<{raw:unknown}|null>{
    const deadline=AbortSignal.any([signal,AbortSignal.timeout(10000)]);
    let response:Response;
    try{
        response=await request(url,{redirect:'manual',headers:{Accept:'application/json','User-Agent':'NecessityResearchDemo/1.0 (public market data research)'},signal:deadline});
    }catch{signal.throwIfAborted();return null;}
    const transient=[403,408,425,429].includes(response.status)||response.status>=500;
    if(response.status!==200&&!transient)throw unavailable();
    const contentType=(response.headers.get('content-type')??'').toLowerCase();
    let text:string;
    try{text=response.body?await boundedText(response,100_000):'';}
    catch(error){
        signal.throwIfAborted();
        if(deadline.aborted||error instanceof TypeError||error instanceof DOMException&&['AbortError','NetworkError','TimeoutError'].includes(error.name))return null;
        throw error;
    }
    const financialFields=/"(?:symbol|rows|tradesTable|totalRecords|close)"\s*:/i.test(text);
    if(transient){
        if(financialFields)throw unavailable();
        if(text.trim()&&(contentType.includes('json')||/^\s*[\[{]/.test(text))){
            const errorBody=JSON.parse(text);
            if(!errorBody||typeof errorBody!=='object'||Array.isArray(errorBody)||errorBody.data!=null||
                errorBody.status?.rCode===200)throw unavailable();
        }
        return null;
    }
    if(contentType.includes('text/html')&&!financialFields&&/^\s*(?:<!doctype html|<html)\b/i.test(text)&&
        /access denied|request blocked|just a moment|verification required/i.test(text))return null;
    // Any delivered financial report must stand on its own, including a wrong symbol or missing close.
    if(!contentType.includes('json'))throw unavailable();
    return {raw:JSON.parse(text)};
}

/** Both transports run the same ten-session comparison against the primary tape read for this issuance. */
export async function corroboratedUSTape(symbol:CheckedUSSymbol,anchor:number,readPrimary:(url:string)=>Promise<unknown>,
    signal:AbortSignal,request:typeof fetch=fetch,now:()=>number=Date.now){
    const last=listingReference(symbol,anchor)-DAY,url=nasdaqHistoryUrl(symbol,last);
    const primaryUrl=usHistoryURL(symbol);
    async function secondary(){
        try{
            const live=await readNasdaq(url,signal,request);
            if(live)return {raw:live.raw,copy:null};
            const copy=await readPublicCopy(symbol,url,now(),signal,request);
            return {raw:copy.raw,copy};
        }catch{signal.throwIfAborted();throw unavailable();}
    }
    signal.throwIfAborted();
    const [primary,{raw,copy}]=await Promise.all([readPrimary(primaryUrl),secondary()]);
    signal.throwIfAborted();
    const tape=await usPriceTape(symbol,anchor,async requested=>{
        if(requested===url)return raw;
        if(requested===primaryUrl)return primary;
        throw unavailable();
    },1080,undefined,true);
    if(!copy)return tape;
    const check=tape.priceCrossCheck;
    if(!check||check.from!==copy.from||check.through!==copy.through||now()-Date.parse(copy.provenance.capturedAt)>=copyMaxAge)throw unavailable();
    return {...tape,urls:[...tape.urls,nasdaqCopyUrl],priceCrossCheck:{...check,publicCopy:copy.provenance}};
}
