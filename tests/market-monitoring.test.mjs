import assert from 'node:assert/strict';
import test from 'node:test';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {buildMarketFeed} from '../scripts/refresh-market-status.mjs';
import {checkedMarketFeed,currentObservation,marketFeedHash,copperScreensFromPublication} from '../lib/core/market-monitoring.ts';
import {currentCopperScreens,copperAlternatives} from '../lib/core/copper-availability.ts';
import {publicFinanceCodeHash} from '../lib/core/option-accuracy.ts';
import {marketFeedReader} from '../lib/server/market-monitoring.ts';
import {nasdaqHistoryUrl} from '../lib/core/nasdaq-close-check.ts';

const hour=3600000,day=24*hour,check=Date.UTC(2026,10,29,3);
const unavailable={metric:'unavailable',reason:'No verified source close.'};
const rawURL='https://raw.githubusercontent.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/weather-data/market-status.json';
const contentsURL='https://api.github.com/repos/MUESdummy/Necessity-App-v1.0-Tigris-Sun/contents/market-status.json?ref=weather-data';
function measured(id,at=check){
    const referenceAt=Date.UTC(2026,10,id==='JPM'?28:29);
    const o={instrument:id,referenceAt,referencePrice:123.5,barDate:new Date(referenceAt-day).toISOString().slice(0,10),
        venue:id==='JPM'?'Yahoo Finance':'Coinbase Exchange',
        sourceUrl:id==='JPM'?'https://query1.finance.yahoo.com/v8/finance/chart/JPM?range=5y&interval=1d':
            'https://api.exchange.coinbase.com/products/'+id+'-USD/candles?granularity=86400',
        checkedAt:at,ratio:.9,threshold:1.25,memory:.4};
    return {metric:'range-coverage',hits:8,cases:10,jointHits:7,copperEligible:true,through:'2026-11-27',receiptHash:'2'.repeat(64),tapeHash:'3'.repeat(64),observation:o};
}
const build=(rows,now=check,prior=null)=>buildMarketFeed({financeCodeHash:publicFinanceCodeHash,checkedOn:new Date(now).toISOString().slice(0,10),options:rows},prior,{now,symbols:Object.keys(rows)});
test('copper picker and alternatives use current closes, newer direct checks and same-field candidates',async()=>{
    const publication=await build({BTC:measured('BTC'),ETH:measured('ETH'),QNT:measured('QNT')});
    const now=check+60000;
    const current=copperScreensFromPublication(publication.feed,now);
    assert.deepEqual(copperAlternatives('ETH',current),['BTC','QNT']);
    const quotes={QNT:{checkedAt:now,validUntil:now+hour,state:'below'}};
    assert.deepEqual(copperAlternatives('ETH',currentCopperScreens(current,quotes,now)),['BTC']);
    assert.equal(currentCopperScreens(current,{BTC:{...quotes.QNT,checkedAt:check-1}},now).BTC.state,'passed');
    const later=await build({QNT:unavailable,BTC:measured('BTC',now),ETH:measured('ETH',now)},now,publication);
    assert.deepEqual(copperAlternatives('ETH',copperScreensFromPublication(later.feed,now)),['BTC']);
    assert.deepEqual(copperAlternatives('ETH',copperScreensFromPublication(later.feed,now+23*hour)),[]);
    assert.deepEqual(copperScreensFromPublication(null,now),{});
    assert.deepEqual(copperAlternatives('SPY',current),[]);
});
test('current liquidity and history gates remain distinguishable from provider failures',async()=>{
    const publication=await build({BTC:measured('BTC'),QNT:{...unavailable,reason:'Below the live liquidity threshold.'},ETH:unavailable,
        SOL:{...unavailable,reason:'Too little verified price history for separate training, range checks and testing.'}});
    const current=copperScreensFromPublication(publication.feed,check);
    assert.equal(current.QNT.state,'low-turnover');
    assert.equal(current.SOL.state,'short-history');
    assert.equal(current.ETH.state,'unavailable');
    const afterNextClose=copperScreensFromPublication(publication.feed,check+22*hour);
    assert.equal(afterNextClose.QNT.state,'unavailable');
    assert.equal(afterNextClose.BTC.state,'awaiting-check');
});
test('an archival replay cannot become a new live publication',async()=>{
    await assert.rejects(buildMarketFeed({replay:{kind:'sealed-public-source-replay'}},null),/archival replay/);
});
test('financial refresh retains older evidence with its original observation time and suppresses it from live monitoring',async()=>{
    const first=await build({ETH:measured('ETH'),BTC:measured('BTC')});
    const later=check+12*hour;
    const second=await build({ETH:unavailable,BTC:measured('BTC',later)},later,first);
    const feed=await checkedMarketFeed(second,later);
    assert.deepEqual(feed.markets.ETH.lastMeasured,first.feed.markets.ETH.lastMeasured);
    assert.equal(feed.markets.ETH.lastMeasured.observation.checkedAt,check);
    assert.equal(currentObservation('ETH',feed,later),undefined);
    assert.equal(currentObservation('BTC',feed,later).checkedAt,later);
    assert.equal(currentObservation('BTC',feed,check+day),undefined);
    await assert.rejects(build({ETH:unavailable,BTC:unavailable},later,second),/No current measurements/);
});
test('changed prices, wrong venue, mislabeled market and non-current calendar bars fail validation',async()=>{
    for(const patch of [{referencePrice:0},{venue:'Kraken'},{instrument:'BTC'},{sourceUrl:'https://example.invalid/fake'}, {checkedAt:check+hour},
        {referenceAt:Date.UTC(2026,10,28),barDate:'2026-11-27'},{ratio:Infinity}]){
        const row=measured('ETH');Object.assign(row.observation,patch);
        await assert.rejects(build({ETH:row}),/Invalid or stale source observation/);
    }
    const envelope=await build({ETH:measured('ETH')});
    envelope.feed.markets.ETH.lastMeasured.observation.referencePrice++;
    await assert.rejects(checkedMarketFeed(envelope,check),/Invalid financial publication/);
    assert.notEqual(await marketFeedHash(envelope.feed),envelope.sha256);
});
test('the new US listings require a dated Nasdaq corroboration and preserve the market verification cutoff across a weekend',async()=>{
    const row=measured('JPM');
    await assert.rejects(build({JPM:row}),/Invalid or stale source observation/);
    const last=row.observation.referenceAt-day;
    row.sourceConfirmation={source:'Nasdaq',url:nasdaqHistoryUrl('JPM',last),from:'2026-11-13',through:'2026-11-27',sessions:10,maxDifferenceUsd:.01};
    const publication=await build({JPM:row});
    assert.deepEqual(publication.feed.markets.JPM.lastMeasured.sourceConfirmation,row.sourceConfirmation);
    assert.equal(currentObservation('JPM',publication.feed,check+12*hour).referenceAt,row.observation.referenceAt);
    const copy={url:'https://raw.githubusercontent.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/weather-data/market-nasdaq.json',
        capturedAt:new Date(check-2*day).toISOString(),sha256:'3'.repeat(64)};
    row.sourceConfirmation={...row.sourceConfirmation,from:'2026-11-12',through:'2026-11-25',publicCopy:copy};
    await assert.rejects(build({JPM:row}),/Invalid or stale source observation/);
    copy.capturedAt=new Date(check-2*day+1).toISOString();
    assert.equal((await build({JPM:row})).feed.markets.JPM.lastMeasured.sourceConfirmation.publicCopy.capturedAt,copy.capturedAt);
    row.sourceConfirmation.maxDifferenceUsd=.02;
    await assert.rejects(build({JPM:row}),/Invalid or stale source observation/);
});
test('all requests share one bounded public fetch, failures never extend the source timestamp, old editions are rejected',async()=>{
    const envelope=await build({ETH:measured('ETH')});
    let now=check,reads=0,offline=false;
    const read=marketFeedReader(async(url,init)=>{
        assert.ok([rawURL,contentsURL].includes(url));assert.equal(init.redirect,'manual');reads++;
        return offline?new Response(null,{status:503}):Response.json(envelope);
    },()=>now);
    const [one,two]=await Promise.all([read(),read()]);
    assert.deepEqual(one,two);assert.equal(reads,1);
    offline=true;now+=7*60000;
    assert.equal((await read()).checkedAt,check);
    assert.equal(reads,3);
    now=check+day+1;assert.equal(await read(),null);
    const older=structuredClone(envelope);older.feed.financeCodeHash='8'.repeat(64);older.feed.markets.ETH.lastMeasured.financeCodeHash=older.feed.financeCodeHash;
    older.sha256=await marketFeedHash(older.feed);
    assert.equal(await marketFeedReader(async()=>Response.json(older),()=>check)(),null);
});
test('a cold market picker recovers the same validated edition through the GitHub contents API',async()=>{
    const envelope=await build({ETH:measured('ETH')});
    const attempts=[];
    const read=marketFeedReader(async(url,init)=>{
        attempts.push(url);
        if(url===rawURL)return new Response(null,{status:503});
        assert.equal(init.headers.accept,'application/vnd.github.raw+json');
        return Response.json(envelope);
    },()=>check);
    assert.equal((await read()).markets.ETH.lastMeasured.jointHits,7);
    assert.deepEqual(attempts,[rawURL,contentsURL]);
});

test('the Worker reads the verified feed and never follows an upstream redirect',async t=>{
    const require=createRequire(import.meta.url);
    const {build:bundle}=createRequire(require.resolve('vite'))('esbuild');
    const {Miniflare}=createRequire(require.resolve('wrangler'))('miniflare');
    const publication=await build({ETH:measured('ETH')});
    const root=fileURLToPath(new URL('../',import.meta.url));
    const {outputFiles}=await bundle({stdin:{contents:`
        import {marketFeedReader} from './lib/server/market-monitoring.ts';
        export default {async fetch(){
            const feed=await marketFeedReader(fetch,()=>${check})();
            return Response.json(feed?.markets.ETH?.lastMeasured?.observation??null);
        }};
    `,resolveDir:root},bundle:true,format:'esm',write:false});
    let redirect=false;
    const requests=[];
    const worker=new Miniflare({modules:true,script:outputFiles[0].text,compatibilityDate:'2026-05-15',
        outboundService:async request=>{
            requests.push(request.url);
            if(redirect)return Response.redirect('https://elsewhere.invalid/receipt',307);
            return Response.json(publication);
        }});
    t.after(()=>worker.dispose());
    const checked=await worker.dispatchFetch('https://fixture.invalid/monitor');
    assert.deepEqual(await checked.json(),publication.feed.markets.ETH.lastMeasured.observation);
    redirect=true;
    const refused=await worker.dispatchFetch('https://fixture.invalid/monitor');
    assert.equal(await refused.json(),null);
    assert.deepEqual(requests,[rawURL,rawURL,contentsURL]);
});
