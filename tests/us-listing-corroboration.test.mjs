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
