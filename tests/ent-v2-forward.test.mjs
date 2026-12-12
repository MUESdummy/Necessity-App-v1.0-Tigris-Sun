// Synthetic outcomes only. No future market observations are supplied or inferred.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {scoreForward} from '../scripts/ent-v2/score-forward.mjs';

const hash = b => createHash('sha256').update(b).digest('hex');
const now = Date.parse('2027-01-10T00:00:00Z');
const prices = {noChange:100, standard:110, ratio:120, hinge:130, ent:140, placebo:150, dynamics:160, analog:170};
const btc = {symbol:'BTC', venue:'Coinbase Exchange', currency:'USD', asOf:'2026-12-12', target:'2026-12-27',
    unit:'calendar days', prices, panelHash:hash('btc')};
const xlm = {...btc,symbol:'XLM', venue:'Kraken',panelHash:hash('xlm')};
const aapl = {...btc,symbol:'AAPL',venue:'Yahoo Finance',target:'2027-01-06',unit:'trading sessions',panelHash:hash('aapl')};
const ax = {...aapl,symbol:'IOZ.AX',currency:'AUD',target:'2027-01-07',panelHash:hash('ax')};
const frozen = forecasts => Buffer.from(JSON.stringify({protocol:'ent-v2-shadow-1', forecasts}));
function score(forecasts, observations=[], at=now) {
    const bytes=frozen(forecasts);
    return scoreForward(bytes,hash(bytes),{observations},at);
}
const record = (f, close, sourceUrl, response) => {
    const raw = JSON.stringify(response);
    return {symbol:f.symbol,venue:f.venue,currency:f.currency,target:f.target,
        close,sourceUrl,retrievedAt:new Date(now).toISOString(),raw,sourceSha256:hash(raw)};
};
const end = Date.parse(btc.target)/1000, t = end-86400;
const coinbase = 'https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=86400&start=2026-12-26T00:00:00Z&end=2026-12-27T00:00:00Z';
const cb = [t,98,130,110,100,800];
const first = record(btc,100,coinbase,[cb]);
const kraken = 'https://api.kraken.com/0/public/OHLC?pair=XLMUSD&interval=1440';
const k = at => [at,'200','205','184','200','196','115',25];
const payload = (bars,key='XXLMZUSD') => ({error:[],result:{[key]:bars,last:end}});
const second = record(xlm,200,kraken,payload([k(t),k(end)]));
test('external pin and all frozen forecasts must validate, including unobserved products', async()=>{
    await assert.rejects(scoreForward(frozen([xlm]),hash(frozen([btc])),{observations:[]},now),/digest/);
    await assert.rejects(score([btc,btc]),/Duplicate/);
    for (const patch of [{target:'2026-12-28'},{unit:'trading sessions'},{venue:'Yahoo Finance'},
        {currency:'USDT'},{asOf:'2026-02-30'},{panelHash:'short'},{prices:{...prices,analog:0}}])
        await assert.rejects(score([{...btc,...patch}]));
    await assert.rejects(score([{...aapl,target:'2027-01-05'}]));
});
test('strict maturity and complete-batch MAPE use observed closes and equal market weights', async()=>{
    const before = Date.parse(btc.target)-1;
    await assert.rejects(score([btc],[first],before),/before maturity/);
    assert.deepEqual((await score([btc],[],before)).pending[0].sourceUrls,[]);
    const incomplete = await score([btc,xlm],[second]);
    assert.equal(incomplete.complete,false);
    assert.equal('mapePercent' in incomplete,false);
    assert.deepEqual(incomplete.pending[0].sourceUrls,[coinbase]);
    const full = await score([btc,xlm],[second,first]);
    assert.equal(full.complete,true);
    assert.equal(full.results[0].errorPercent.ent,40);
    assert.equal(full.results[1].errorPercent.ent,30);
    assert.equal(full.mapePercent.ent,35);
    assert.equal(full.mapePercent.noChange,25);
});
test('reject unauthenticated correspondence, missing original candle, and wrong venue', async()=>{
    for (const patch of [{currency:'EUR'},{symbol:'AAVE'},{target:'2026-12-28'},{venue:'Kraken'},
        {sourceUrl:coinbase.replace('BTC','ETH')},{sourceUrl:coinbase+'&override=true'}, {sourceSha256:hash('other')},
        {close:100.01},{close:0},{close:'100'},{retrievedAt:'2026-12-26T23:59:59Z'},{retrievedAt:'2027-02-01T00:00:00Z'}])
        await assert.rejects(score([btc],[{...first,...patch}]));
    for (const raw of [[cb,cb],[[end,...cb.slice(1)]],[[t,110,130,115,100,50]]])
        await assert.rejects(score([btc],[record(btc,100,coinbase,raw)]));
    for (const raw of [payload([k(t-86400),k(t)]),payload([k(t),k(end)],'XETHZUSD'),payload([k(t),k(t),k(end)])])
        await assert.rejects(score([xlm],[record(xlm,200,kraken,raw)]));
    await assert.rejects(score([btc],[first,first]),/duplicate/);
});
test('US and Australian holiday calendars, local trading dates and split checks', async()=>{
    for (const f of [ax,aapl]) {
        const sourceUrl = (await score([f])).pending[0].sourceUrls[0];
        const ts = Date.parse(f===ax?'2027-01-05T23:00:00Z':'2027-01-05T14:30:00Z')/1000;
        const series = {meta:{symbol:f.symbol, currency:f.currency, exchangeTimezoneName:f===ax?'Australia/Sydney':'America/New_York',
            instrumentType:f===ax?'ETF':'EQUITY',dataGranularity:'1d'},timestamp:[ts],
            indicators:{quote:[{open:[110],low:[98],high:[130],close:[100],volume:[800]}]}};
        const observation = series => record(f,100,sourceUrl,{chart:{error:null,result:[series]}});
        assert.equal((await score([f],[observation(series)])).complete,true);
        for (const change of [{meta:{...series.meta,currency:'NZD'}},{events:{splits:{key:{date:ts}}}},
            {timestamp:[ts-86400]},{timestamp:[ts,ts]}])
            await assert.rejects(score([f],[observation({...series,...change})]));
    }
});
