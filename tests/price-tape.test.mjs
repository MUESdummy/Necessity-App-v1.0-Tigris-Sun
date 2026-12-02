import test from 'node:test';import assert from 'node:assert/strict';
import {EXTENDED_CANDLE_DAYS,verifiedPriceTape} from '../lib/core/price-tape.ts';
import {outcomeVenue,readClosingPrice} from '../lib/core/forecast-outcome.ts';
import {DAY} from '../lib/core/trial.ts';
const anchor=Date.UTC(2026,10,27),m={symbol:'BTC',key:'XXBTZUSD',pair:'XBTUSD'};
const bars=Array.from({length:721},(_,i)=>[(anchor-(720-i)*DAY)/1000,10,12,9,11,10.5,4,3]);
const good={error:[],result:{XXBTZUSD:bars,last:anchor/1000}},fail={error:['EQuery:Unknown asset pair']};
test('exact legacy Kraken ID recovers a rejected first request and locks settlement to that venue',async()=>{
    const wire=async address=>new URL(address).searchParams.get('pair')==='XXBTZUSD'?good:fail;
    const tape=await verifiedPriceTape(m,anchor,wire);assert.equal(tape.provider,'Kraken');assert.equal(tape.prices.length,720);assert.equal(tape.prices.at(-1).at,anchor-DAY);
    assert.equal(outcomeVenue({instrument:'BTC',historyUrl:tape.urls[0],historyProvider:tape.provider}),'Kraken');
    const settled=await readClosingPrice('BTC',tape.provider,anchor,anchor+10,wire);assert.equal(settled.status,'observed');assert.equal(settled.close,11);assert.match(settled.sourceUrl,/XXBTZUSD/);
});
test('a stale Kraken response cannot supply its open bucket; complete Coinbase tape has its own settlement venue',async()=>{
    const stale={error:[],result:{XXBTZUSD:bars.slice(0,-1),last:0}};
    const feed=(missing=false)=>async url=>{
        if(url.startsWith('https://api.kraken.com/'))return stale;
        if(url.endsWith('/BTC-USD'))return {id:'BTC-USD',base_currency:'BTC',quote_currency:'USD',status:'online'};
        const u=new URL(url),lo=Date.parse(u.searchParams.get('start')),hi=Date.parse(u.searchParams.get('end'));
        assert.ok(hi-lo<=240*DAY);return bars.filter(r=>r[0]*1000>=lo&&r[0]*1000<=hi&&(!missing||r[0]*1000!==anchor-DAY)).map(r=>[r[0],20,21,20,21,5]);
    };
    const tape=await verifiedPriceTape(m,anchor,feed());assert.equal(tape.provider,'Coinbase Exchange');assert.equal(tape.urls.length,3);assert.ok(tape.prices.every(r=>r.close===21));assert.equal(tape.prices.length,720);
    assert.equal(outcomeVenue({instrument:'BTC',historyUrl:tape.urls[0],historyProvider:tape.provider}),tape.provider);
    const result=await readClosingPrice('BTC',tape.provider,anchor,anchor+1,feed());assert.equal(result.close,21);assert.match(result.sourceUrl,/coinbase/);
    await assert.rejects(verifiedPriceTape(m,anchor,feed(true)),/No current complete/);
    await assert.rejects(verifiedPriceTape(m,anchor,async u=>u.includes('kraken')?fail:{id:'BTC-USDT',base_currency:'BTC',quote_currency:'USDT',status:'online'}),/online exact USD product/);
});

test('15-day research uses the complete longer venue tape or its verified shorter fallback',async()=>{
    const recent=async url=>{
        if(url.includes('api.kraken.com'))return good;
        if(url.endsWith('/BTC-USD'))return {id:'BTC-USD',base_currency:'BTC',quote_currency:'USD',status:'online'};
        const u=new URL(url),start=Date.parse(u.searchParams.get('start')),end=Date.parse(u.searchParams.get('end'));
        assert.equal(end-start,240*DAY);
        return Array.from({length:240},(_,i)=>[(start+i*DAY)/1000,20,22,21,21,100]);
    };
    const complete=await verifiedPriceTape(m,anchor,recent,EXTENDED_CANDLE_DAYS);
    assert.equal(complete.provider,'Coinbase Exchange');assert.equal(complete.prices.length,960);
    assert.equal(complete.urls.length,4);assert.ok(complete.prices.every(row=>row.close===21));
    const shortened=await verifiedPriceTape(m,anchor,url=>url.includes('coinbase')?Promise.reject(Error('unavailable')):recent(url),EXTENDED_CANDLE_DAYS);
    assert.equal(shortened.provider,'Kraken');assert.equal(shortened.prices.length,720);
});
