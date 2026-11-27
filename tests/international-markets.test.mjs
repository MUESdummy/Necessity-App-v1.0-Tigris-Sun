import test from 'node:test';
import assert from 'node:assert/strict';
import {ETF_LISTINGS,marketField,listingCurrency,marketPrice} from '../lib/core/forecast-markets.ts';
import {dailyFX,measuredTurnover} from '../lib/core/etf-turnover.ts';
import {listingReference,listingMaturity} from '../lib/core/listing-sessions.ts';
import {usHistoryURL} from '../lib/core/us-equity-tape.ts';
import {outcomeVenue,readClosingPrice} from '../lib/core/forecast-outcome.ts';

const day=86400000,at=s=>Date.parse(s+'T00:00:00Z');
test('local listings keep their trading currency, holiday calendar and original settlement series',async()=>{
    assert.ok(Object.keys(ETF_LISTINGS).length>=13);
    for (const [id,currency] of [['XIU.TO','CAD'],['IOZ.AX','AUD'],['2800.HK','HKD'],['1306.T','JPY'],['CSPX.L','USD']]){
        assert.equal(marketField(id),'etfs');
        assert.equal(listingCurrency(id),currency);
    }
    assert.match(marketPrice('XIU.TO',72.15),/CAD.*72\.15/);
    assert.equal(listingReference('XIU.TO',at('2026-07-02')),at('2026-07-01')); // Canada Day closed.
    assert.equal(listingMaturity('CSPX.L',at('2026-12-19')),at('2027-01-09')); // Dec 25/28 and Jan 1 closed.
    const timestamp=Date.parse('2026-11-25T23:00:00Z')/1000; // 10:00 Sydney on Nov 26.
    const raw={chart:{error:null,result:[{meta:{symbol:'IOZ.AX',currency:'AUD',instrumentType:'ETF',exchangeTimezoneName:'Australia/Sydney',dataGranularity:'1d'},
        timestamp:[timestamp],indicators:{quote:[{open:[40],high:[42],low:[39],close:[41],volume:[100]}]}}]}};
    const receipt={instrument:'IOZ.AX',historyProvider:'Yahoo Finance',historyUrl:usHistoryURL('IOZ.AX')},target=at('2026-11-27');
    assert.equal(outcomeVenue(receipt),'Yahoo Finance');
    const closed=await readClosingPrice('IOZ.AX','Yahoo Finance',target,target,async()=>raw);
    assert.equal(closed.close,41);
    raw.chart.result[0].meta.currency='USD';
    assert.equal((await readClosingPrice('IOZ.AX','Yahoo Finance',target,target,async()=>raw)).status,'unavailable');
});

test('ETF comparisons convert each trading day separately and exclude future or stale FX rates',()=>{
    const start=at('2026-09-01'),iso=t=>new Date(t).toISOString().slice(0,10);
    const xml=Array.from({length:31},(_,i)=>`<Cube time="${iso(start+i*day)}"><Cube currency="USD" rate="1.5"/><Cube currency="CAD" rate="${i===30?300:i%2?3:1.5}"/></Cube>`).join('');
    const prices=Array.from({length:30},(_,i)=>({at:start+i*day,close:2,volume:100}));
    const rates=dailyFX(xml);
    assert.equal(measuredTurnover('XIU.TO',prices,rates).medianDailyTurnoverUsd,150);
    assert.equal(measuredTurnover('SPY',prices,[]).medianDailyTurnoverUsd,200);
    assert.throws(()=>measuredTurnover('XIU.TO',prices,rates.slice(0,4)),/exchange rate/);
    assert.throws(()=>measuredTurnover('XIU.TO',prices,[{at:start-7*day,rates:rates[0].rates}]),/exchange rate/);
    assert.throws(()=>measuredTurnover('SPY',prices.slice(1),[]),/30 completed/);
});
