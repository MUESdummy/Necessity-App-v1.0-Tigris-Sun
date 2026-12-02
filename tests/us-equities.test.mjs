import test from 'node:test';
import assert from 'node:assert/strict';
import {isUSSession,lastUSReference,shiftUSSession,usMaturity} from '../lib/core/us-sessions.ts';
import {usPriceTape,usHistoryURL} from '../lib/core/us-equity-tape.ts';
import {outcomeVenue,readClosingPrice} from '../lib/core/forecast-outcome.ts';
import {marketLenses} from '../lib/core/market-sources.ts';
const D=86400000, date=s=>Date.parse(s+'T00:00:00Z');

function chart(dates) {
    const values=k=>dates.map(()=>k);
    return {chart:{error:null,result:[{meta:{symbol:'SPY',currency:'USD',instrumentType:'ETF',dataGranularity:'1d',exchangeTimezoneName:'America/New_York'},
        timestamp:dates.map(d=>d/1000+14*3600+1800),
        indicators:{quote:[{open:values(99),high:values(102),low:values(97),close:values(100),volume:values(450000)}]}}]}};
}

test('US holiday calendar excludes full closures and retains Black Friday; maturity uses 15 real sessions',()=>{
    for(const d of ['2024-03-29','2025-01-09','2026-07-03','2026-11-26','2026-12-25'])assert.equal(isUSSession(date(d)),false,d);
    assert.equal(isUSSession(date('2027-12-31')),true);
    assert.equal(isUSSession(date('2026-11-27')),true);
    assert.equal(lastUSReference(date('2026-11-27')),date('2026-11-26'));
    assert.equal(lastUSReference(date('2026-11-30')),date('2026-11-28'));
    assert.equal(usMaturity(date('2026-11-26')),date('2026-12-18'));
    assert.throws(()=>isUSSession(date('2030-01-07')),/calendar coverage/);
});

test('US history admits only the exact requested series with an observation for each session',async()=>{
    const dates=[];
    for(let t=date('2023-11-01');t<date('2026-11-27');t+=D)if(isUSSession(t))dates.push(t);
    const raw=chart(dates), fetchData=async()=>raw;
    const tape=await usPriceTape('SPY',date('2026-11-27'),fetchData);
    assert.equal(tape.prices.length,720);
    assert.equal(tape.prices.at(-1).at,date('2026-11-25'));
    await assert.rejects(usPriceTape('QQQ',date('2026-11-27'),fetchData));
    await assert.rejects(usPriceTape('SPY',date('2026-11-27'),async()=>chart(dates.filter(d=>d!==date('2026-11-24')))),/lacks a completed session/);
    assert.ok(!marketLenses('SPY').some(l=>l.family.startsWith('crypto')));
});

test('equity maturity price binds the original provider and exact session, and rejects a split across the forecast',async()=>{
    const target=date('2026-11-25'),cutoff=target+D, instrument='SPY', venue='Yahoo Finance';
    const raw=chart([target]), ref={instrument,historyUrl:usHistoryURL('SPY'),historyProvider:venue};
    assert.equal(outcomeVenue(ref),venue);assert.equal(outcomeVenue({...ref,instrument:'AAPL'}),null);
    assert.equal(outcomeVenue({...ref,historyProvider:'Kraken'}),null);
    let price=await readClosingPrice(instrument,venue,cutoff,cutoff,async()=>raw);
    assert.equal(price.close,100);
    assert.equal((await readClosingPrice(instrument,venue,cutoff,cutoff-1,async()=>{throw Error('early');})).status,'pending');
    assert.equal((await readClosingPrice(instrument,venue,cutoff,cutoff,async()=>chart([target-D]))).status,'unavailable');
    // A split 13 sessions before target changes the units of a 15-session quote
    // but precedes a previously issued 12-session quote.
    raw.chart.result[0].events={splits:{event:{date:shiftUSSession(target,-13)/1000+16*3600}}};
    assert.equal((await readClosingPrice(instrument,venue,cutoff,cutoff,async()=>raw,12)).status,'observed');
    assert.equal((await readClosingPrice(instrument,venue,cutoff,cutoff,async()=>raw,15)).status,'unavailable');
    raw.chart.result[0].events={splits:{event:{date:shiftUSSession(target,-4)/1000}}};
    price=await readClosingPrice(instrument,venue,cutoff,cutoff,async()=>raw);
    assert.equal(price.status,'unavailable');
});
