import test from 'node:test';
import assert from 'node:assert/strict';
import {readMarketTrade} from '../lib/core/ticker-market.ts';

const now=Date.parse('2026-12-01T21:24:25Z');
const pair={id:'ETH-USD',base_currency:'ETH',quote_currency:'USD',status:'online',trading_disabled:false};
const tick={trade_id:40,price:'12.75',time:'2026-12-01T21:24:20Z'};
const quote=(identity,trade)=>readMarketTrade('ETH',async url=>{
    if(url.includes('kraken.com'))throw Error('timeout');
    return url.endsWith('/ticker')?trade:identity;
},new AbortController().signal,()=>now);
test('an unavailable primary venue falls back to an identified, dated USD trade',async()=>{
    const result=await quote(pair,tick);
    assert.equal(result.source,'Coinbase Exchange');
    assert.equal(result.url,'https://api.exchange.coinbase.com/products/ETH-USD/ticker');
    assert.equal(result.period,'2026-12-01T21:24:20.000Z');
    assert.equal(result.value,'$12.75');
    for(const identity of [{...pair,id:'BTC-USD'},{...pair,quote_currency:'EUR'},{...pair,trading_disabled:true}])
        await assert.rejects(quote(identity,tick));
    for(const trade of [{...tick,time:'2026-11-01T00:00:00Z'},{...tick,time:'2026-12-02T00:00:00Z'},{...tick,price:'0'}])
        await assert.rejects(quote(pair,trade));
});
test('alternate listing transport validates the same listing and links its actual response',async()=>{
    const meta={symbol:'XLV',currency:'USD',instrumentType:'ETF',exchangeTimezoneName:'America/New_York',regularMarketPrice:180.79,regularMarketTime:now/1000};
    const trade=symbol=>readMarketTrade('XLV',async url=>{
        if(url.includes('query1.'))throw Error('transport unavailable');
        return {chart:{error:null,result:[{meta:{...meta,symbol}}]}};
    },new AbortController().signal,()=>now);
    const result=await trade('XLV');
    assert.equal(result.value,'$180.79');
    assert.match(result.url,/query2\.finance\.yahoo\.com\/v8\/finance\/chart\/XLV/);
    await assert.rejects(trade('QQQ'));
});
