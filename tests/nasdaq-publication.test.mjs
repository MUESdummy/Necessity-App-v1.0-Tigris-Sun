import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {refreshNasdaqQuotes} from '../scripts/refresh-nasdaq-quotes.mjs';
import {checkedUSListings} from '../lib/core/nasdaq-close-check.ts';
import {shiftUSSession} from '../lib/core/us-sessions.ts';

const now=Date.parse('2026-11-29T00:30:00Z'),last=Date.parse('2026-11-27T00:00:00Z');
const dates=[last];
while(dates.length<1080)dates.push(shiftUSSession(dates.at(-1),-1));
const format=at=>new Date(at).toLocaleDateString('en-US',{timeZone:'UTC',year:'numeric',month:'2-digit',day:'2-digit'});
function fakeSource(url,init){
    assert.equal(init.redirect,'manual');
    const u=new URL(url),symbol=u.pathname.split('/').at(u.hostname==='api.nasdaq.com'?-2:-1);
    if(u.hostname==='api.nasdaq.com')return Response.json({status:{rCode:200},data:{symbol,totalRecords:10,
        tradesTable:{headers:{close:'Close/Last'},rows:dates.slice(0,10).map(at=>({date:format(at),close:'$100.00'}))}}});
    assert.equal(u.hostname,'query1.finance.yahoo.com');
    const repeat=value=>dates.map(()=>value);
    return Response.json({chart:{error:null,result:[{meta:{symbol,exchangeName:checkedUSListings[symbol].exchange,currency:'USD',
        exchangeTimezoneName:'America/New_York',dataGranularity:'1d',instrumentType:symbol==='JPM'?'EQUITY':'ETF'},
        timestamp:dates.map(at=>at/1000+15*3600),indicators:{quote:[{open:repeat(100),high:repeat(101),low:repeat(99),close:repeat(100),volume:repeat(5000)}]}}]}});
}
test('publish raw Nasdaq bytes only for verified closes, retain original time on transport outage, reject conflicting, expired or altered sources',async()=>{
    const current=await refreshNasdaqQuotes(null,{clock:()=>now,request:fakeSource});
    const first=current.publication,quote=first.quotes.JPM;
    assert.equal(current.updated.length,4);
    assert.equal(quote.sha256,createHash('sha256').update(quote.body).digest('hex'));
    assert.equal(quote.sessions,10);
    const request=async(url,init)=>{
        if(url.includes('api.nasdaq.com')){
            if(url.includes('/JPM/'))return new Response(null,{status:503});
            if(url.includes('/XLP/')){
                const invalid=await fakeSource(url,init).json();
                invalid.data.tradesTable.rows[3].close='$101.22';
                return new Response(JSON.stringify(invalid),{status:503,headers:{'content-type':'text/html'}});
            }
            if(url.includes('/IEF/'))return new Response(null,{status:429});
            return new Response('<html>incorrect document</html>',{headers:{'content-type':'text/html'}});
        }
        return fakeSource(url,init);
    };
    const changed=structuredClone(first);changed.quotes.IEF.body+=' ';
    const next=await refreshNasdaqQuotes(changed,{clock:()=>now+60000,request});
    assert.deepEqual(next.retained,['JPM']);
    assert.deepEqual(next.publication.quotes,{JPM:quote});
    const expired=await refreshNasdaqQuotes(first,{clock:()=>now+2*86400000,request});
    assert.equal(expired.publication.quotes.JPM,undefined);
});
