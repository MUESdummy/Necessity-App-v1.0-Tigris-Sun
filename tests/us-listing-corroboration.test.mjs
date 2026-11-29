import test from 'node:test';
import assert from 'node:assert/strict';
import {checkNasdaqCloses,nasdaqHistoryUrl} from '../lib/core/nasdaq-close-check.ts';
import {checkedUSListings} from '../lib/core/nasdaq-close-check.ts';
import {shiftUSSession} from '../lib/core/us-sessions.ts';
import {usPriceTape,usClosingPrice,usHistoryURL} from '../lib/core/us-equity-tape.ts';
import {marketCatalog} from '../lib/core/market-catalog.ts';
import {listing,marketField} from '../lib/core/forecast-markets.ts';
import {contextPlan} from '../lib/core/market-context.ts';
import {outcomeVenue} from '../lib/core/forecast-outcome.ts';

const day=86400000,last=Date.parse('2026-11-27T00:00Z');
function chart(symbol,dates){
    const equal=value=>dates.map(()=>value);
    return {chart:{error:null,result:[{meta:{symbol,exchangeName:checkedUSListings[symbol].exchange,currency:'USD',
        exchangeTimezoneName:'America/New_York',dataGranularity:'1d',instrumentType:marketField(symbol)==='etfs'?'ETF':'EQUITY'},
        timestamp:dates.map(date=>date/1000+14*3600+1800),indicators:{quote:[{open:equal(100),high:equal(101),low:equal(99),close:equal(100),volume:equal(2e6)}]}}]}};
}
const format=at=>new Date(at).toLocaleDateString('en-US',{timeZone:'UTC',year:'numeric',month:'2-digit',day:'2-digit'});
function history(symbol,through=last){
    const rows=Array.from({length:10},(_,i)=>({date:format(shiftUSSession(through,-i)),close:'$100.00'}));
    return {status:{rCode:200},data:{symbol,totalRecords:10,tradesTable:{headers:{close:'Close/Last'},rows}}};
}
const primary=new Map(Array.from({length:12},(_,i)=>[shiftUSSession(last,-i),{close:100}]));

test('the four listed instruments bind the share class, real exchange, currency, source and session calendar',async()=>{
    for(const [symbol,expectedVenue,group] of [['XLP','PCX','etfs'],['XLV','PCX','etfs'],['IEF','NGM','etfs'],['JPM','NYQ','equities']]){
        assert.equal(marketField(symbol),group);
        const menu=marketCatalog().find(row=>row.symbol===symbol);
        assert.equal(menu.group,group);
        assert.equal(menu.listingVenue,{PCX:'NYSE Arca',NGM:'Nasdaq Global Market',NYQ:'New York Stock Exchange'}[expectedVenue]);
        assert.equal(checkedUSListings[symbol].exchange,expectedVenue);
        assert.equal(listing(symbol).currency,'USD');
        const exchange=chart(symbol,[last]),cutoff=last+day;
        assert.equal((await usClosingPrice(symbol,cutoff,cutoff,async()=>exchange)).close,100);
        assert.equal(outcomeVenue({instrument:symbol,historyProvider:'Yahoo Finance',historyUrl:usHistoryURL(symbol)}),'Yahoo Finance');
        exchange.chart.result[0].meta.exchangeName='OTHER';
        await assert.rejects(usClosingPrice(symbol,cutoff,cutoff,async()=>exchange),/another exchange/);
    }
    assert.ok(contextPlan('JPM',last).some(source=>source.cik==='0000019617'));
    assert.ok(contextPlan('XLP',last).some(source=>source.url.includes('consumer+staples')));
});

test('the quote tape records ten recent observed closes, including when Nasdaq is one session behind',async()=>{
    const symbol='JPM',dates=Array.from({length:720},(_,i)=>shiftUSSession(last,i-719));
    const primaryFeed=chart(symbol,dates),corroboration=history(symbol,shiftUSSession(last,-1));
    corroboration.data.tradesTable.rows[0].close='$100.01';
    const read=async url=>url===usHistoryURL(symbol)?primaryFeed:corroboration;
    const tape=await usPriceTape(symbol,last+day,read,720,usHistoryURL(symbol),true);
    assert.equal(tape.priceCrossCheck.sessions,10);
    assert.equal(tape.priceCrossCheck.through,'2026-11-25');
    assert.equal(tape.priceCrossCheck.maxDifferenceUsd,.01);
    assert.deepEqual(tape.urls,[usHistoryURL(symbol),nasdaqHistoryUrl(symbol,last)]);
    assert.equal(tape.prices.at(-1).close,100);
});

test('wrong series, two-session staleness, gaps, provider outages, duplicate rows and visible disagreement fail the source check',()=>{
    const src=()=>history('JPM');
    for(const change of [
        r=>r.data.symbol='JPM-PC',r=>r.status.rCode=400,r=>r.data.tradesTable.headers.close='Adjusted close',
        r=>r.data.tradesTable.rows.pop(),r=>r.data.tradesTable.rows[2].close='$99.98',
        r=>r.data.tradesTable.rows[1].date=r.data.tradesTable.rows[0].date,
        r=>r.data.tradesTable.rows[4].date='11/31/2026',r=>r.data.tradesTable.rows[4].close='unavailable',
        r=>r.data.tradesTable.rows[0].date='11/29/2026',
    ]){
        const input=src();change(input);assert.throws(()=>checkNasdaqCloses('JPM',last,primary,input),/corroborate/);
    }
    for(const input of [null,{},history('JPM',shiftUSSession(last,-2))])assert.throws(()=>checkNasdaqCloses('JPM',last,primary,input));
});

const {corroboratedUSTape,nasdaqCopyUrl}=await import('../lib/server/nasdaq-transport.ts');
const reportDate=Date.parse('2026-11-29T09:00:00Z'),issueDate=Date.parse('2026-11-29T12:00:00Z');
const dates=[last];while(dates.length<1080)dates.unshift(shiftUSSession(dates[0],-1));
async function hashText(body){
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body));
    return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}
async function copyFor(symbol){
    const raw=history(symbol),body=JSON.stringify(raw),check=checkNasdaqCloses(symbol,last,primary,raw);
    return {schema:1,quotes:{[symbol]:{symbol,url:nasdaqHistoryUrl(symbol,last),capturedAt:new Date(reportDate).toISOString(),sha256:await hashText(body),body,
        from:check.from,through:check.through,sessions:10}}};
}
function transport(symbol,direct,copy,at=issueDate,signal=new AbortController().signal){
    const calls=[];
    const pending=corroboratedUSTape(symbol,Math.floor(at/day)*day,async url=>{
        assert.equal(url,usHistoryURL(symbol));return chart(symbol,dates);
    },signal,async (url,options)=>{
        calls.push(url);assert.equal(options.redirect,'manual');
        if(url===nasdaqHistoryUrl(symbol,last))return direct();
        assert.equal(url,nasdaqCopyUrl);return copy();
    },()=>at);
    return {calls,pending};
}
test('all four US source checks can reproduce a dated Nasdaq body only after a transport outage',async()=>{
    const symbols=Object.keys(checkedUSListings);
    const outages=[()=>new Response(null,{status:503}),()=>Response.json({message:'rate limited'},{status:429}),()=>{throw TypeError('network unavailable');},
        ()=>new Response('<html>Access Denied</html>',{headers:{'content-type':'text/html'}})];
    for(const [i,symbol] of symbols.entries()){
        const copy=await copyFor(symbol),q=copy.quotes[symbol];
        const {calls,pending}=transport(symbol,outages[i],()=>Response.json(copy));
        const tape=await pending;
        assert.deepEqual(calls,[q.url,nasdaqCopyUrl]);
        assert.deepEqual(tape.urls,[usHistoryURL(symbol),q.url,nasdaqCopyUrl]);
        assert.deepEqual(tape.priceCrossCheck.publicCopy,{url:nasdaqCopyUrl,capturedAt:q.capturedAt,sha256:q.sha256});
        assert.equal(tape.priceCrossCheck.url,q.url);
        assert.equal(tape.priceCrossCheck.from,q.from);
        assert.equal(tape.priceCrossCheck.through,q.through);
        assert.equal(tape.prices.at(-1).close,100);
        const live=transport(symbol,()=>Response.json(history(symbol)),()=>{throw Error('Unnecessary copy read');});
        assert.equal((await live.pending).priceCrossCheck.publicCopy,undefined);
        assert.deepEqual(live.calls,[q.url]);
    }
});
test('delivered disagreements, invalid reports and HTTP redirects never fall back to earlier Nasdaq observations',async()=>{
    const disagree=history('JPM');disagree.data.tradesTable.rows[0].close='$100.03';
    for(const direct of [()=>Response.json(disagree),()=>Response.json(history('XLP')),
        ()=>Response.json(history('JPM',shiftUSSession(last,-2))),()=>Response.json({status:{rCode:200},data:null}),
        ()=>new Response('{"data":',{headers:{'content-type':'application/json'}}),()=>Response.json(disagree,{status:503}),
        ...['text/plain','text/html'].map(type=>()=>new Response(JSON.stringify(disagree),{status:503,headers:{'content-type':type}})),
        ()=>new Response('<html>Access Denied <pre>'+JSON.stringify(disagree)+'</pre></html>',{headers:{'content-type':'text/html'}}),
        ()=>Response.redirect('https://other.example.invalid/report',307)]){
        const {calls,pending}=transport('JPM',direct,()=>{throw Error('A conflicting or invalid report cannot use a mirror.');});
        await assert.rejects(pending,/Nasdaq could not corroborate/);
        assert.deepEqual(calls,[nasdaqHistoryUrl('JPM',last)]);
    }
    const controller=new AbortController();
    const attempt=transport('JPM',()=>{controller.abort();throw controller.signal.reason;},()=>{throw Error('No mirror after cancellation.');},issueDate,controller.signal);
    await assert.rejects(attempt.pending,{name:'AbortError'});assert.equal(attempt.calls.length,1);
});
test('copy integrity, exact session window, source identity and strict 48-hour expiry are checked before use',async()=>{
    for(const change of [
        f=>{f.schema=2;},f=>{delete f.quotes.JPM;},f=>{f.quotes.JPM.symbol='XLP';},
        f=>{f.quotes.JPM.url=nasdaqHistoryUrl('JPM',shiftUSSession(last,-1));},f=>{f.quotes.JPM.url+='&unused=1';},
        f=>{f.quotes.JPM.body+=' ';},f=>{f.quotes.JPM.capturedAt=new Date(issueDate+1).toISOString();},
        f=>{f.quotes.JPM.capturedAt=new Date(issueDate-2*day).toISOString();},f=>{f.quotes.JPM.from='2026-11-16';},
        f=>{f.quotes.JPM.through='2026-11-25';},f=>{f.quotes.JPM.sessions=9;},
        async f=>{const q=f.quotes.JPM,r=JSON.parse(q.body);r.data.tradesTable.rows[5].close='$105.00';q.body=JSON.stringify(r);q.sha256=await hashText(q.body);},
    ]){
        const f=await copyFor('JPM');await change(f);
        const {pending}=transport('JPM',()=>new Response(null,{status:403}),()=>Response.json(f));
        await assert.rejects(pending,/Nasdaq could not corroborate/);
    }
    const {pending}=transport('JPM',()=>new Response(null,{status:403}),()=>Response.redirect('https://other.example.invalid/copy',301));
    await assert.rejects(pending,/Nasdaq could not corroborate/);
});

test('a verified copy can recover an interrupted response body while caller cancellation still stops it',async()=>{
    const copy=await copyFor('JPM');
    function interrupted(callback=()=>{}){
        return new Response(new ReadableStream({pull(controller){callback();controller.error(new TypeError('socket closed'));}}),{headers:{'content-type':'application/json'}});
    }
    const recovered=transport('JPM',()=>interrupted(),()=>Response.json(copy));
    assert.ok((await recovered.pending).priceCrossCheck.publicCopy);
    const controller=new AbortController();
    const cancelled=transport('JPM',()=>interrupted(()=>controller.abort()),()=>{throw Error('No copy after cancellation');},issueDate,controller.signal);
    await assert.rejects(cancelled.pending,{name:'AbortError'});assert.equal(cancelled.calls.length,1);
});
