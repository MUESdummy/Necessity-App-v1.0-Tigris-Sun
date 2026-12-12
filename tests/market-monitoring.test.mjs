import assert from 'node:assert/strict';
import test from 'node:test';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {copperConfidence} from '../lib/core/copper-confidence.ts';
import {buildMarketFeed} from '../scripts/refresh-market-status.mjs';
import {checkedMarketFeed,currentObservation,marketFeedHash,copperScreensFromPublication} from '../lib/core/market-monitoring.ts';
import {currentCopperScreens,copperAlternatives} from '../lib/core/copper-availability.ts';
import {publicFinanceCodeHash} from '../lib/core/option-accuracy.ts';
import archivedEdition from '../public/validation/market-accuracy-2026-12-02.json' with {type:'json'};
import {catalogCopperScreens,marketFeedReader} from '../lib/server/market-monitoring.ts';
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
    const rollingOrigins={count:256,jointHits:230,firstOrigin:referenceAt-400*day,lastOrigin:referenceAt-15*day,pointErrorPercent:4,matchedPointErrorPercent:5,noChangePointErrorPercent:6};
    return {metric:'range-coverage',horizon:15,rollingOrigins,confidenceScore:copperConfidence(23,25,rollingOrigins).confidenceScore,hits:24,cases:25,jointHits:23,copperEligible:true,through:new Date(referenceAt).toISOString().slice(0,10),receiptHash:'2'.repeat(64),tapeHash:'3'.repeat(64),observation:o};
}
const build=(rows,now=check,prior=null)=>buildMarketFeed({financeCodeHash:publicFinanceCodeHash,checkedOn:new Date(now).toISOString().slice(0,10),options:rows},prior,{now,symbols:Object.keys(rows)});
test('copper picker and alternatives use current closes, newer direct checks and same-field priority across market types',async()=>{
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
    assert.deepEqual(copperAlternatives('SPY',current),['BTC','ETH','QNT']);
    assert.deepEqual(copperAlternatives('ETH',{...current,AAPL:current.BTC}),['BTC','QNT','AAPL']);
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
test('a valid reading with too few dated studies is distinguished from a failing score',async()=>{
    const short=measured('ETH');
    short.rollingOrigins.count=199;
    short.rollingOrigins.jointHits=195;
    short.copperEligible=false;
    short.confidenceScore=null;
    const below=measured('BTC');
    below.jointHits=12;
    below.copperEligible=false;
    below.confidenceScore=copperConfidence(12,below.cases,below.rollingOrigins).confidenceScore;
    const publication=await build({ETH:short,BTC:below});
    const screens=copperScreensFromPublication(publication.feed,check);
    assert.equal(screens.ETH.state,'short-history');
    assert.equal(screens.BTC.state,'below');
    assert.deepEqual(copperAlternatives('QNT',screens),[]);
});
test('a reference-close link covers the quoted Coinbase day and preserves the original receipt',async()=>{
    let count=0;
    for(const [id,row] of Object.entries(archivedEdition.options)){
        if(row.observation?.venue!=='Coinbase Exchange')continue;
        const o=row.observation,original=o.sourceUrl;
        const publication=await build({[id]:row},o.checkedAt);
        const link=new URL(currentObservation(id,publication.feed,o.checkedAt).sourceUrl);
        assert.equal(link.origin,'https://api.exchange.coinbase.com');
        assert.equal(link.pathname,'/products/'+id+'-USD/candles');
        assert.equal(link.searchParams.get('granularity'),'86400');
        assert.equal(Date.parse(link.searchParams.get('start')),Date.parse(o.barDate));
        assert.equal(Date.parse(link.searchParams.get('end')),o.referenceAt);
        assert.equal(publication.feed.markets[id].lastMeasured.observation.sourceUrl,original);
        await checkedMarketFeed(publication,o.checkedAt);
        count++;
    }
    assert.equal(count,20);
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
        {referenceAt:Date.UTC(2026,10,28),barDate:'2026-11-27'},{ratio:Infinity},{ratio:-1},{ratio:0},{ratio:undefined},
        {threshold:1},{threshold:.6},{threshold:undefined},{memory:-1.01},{memory:9},{memory:undefined}]){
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
    assert.equal((await read()).markets.ETH.lastMeasured.jointHits,23);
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

test('a public 15-period edition cannot authorize copper with inflated or incomplete origin evidence',async()=>{
    for(const cases of [7,37]){
        const row=measured('ETH');
        const score=copperConfidence(cases,cases,row.rollingOrigins);
        assert.equal(score.eligible,true);
        Object.assign(row,{cases,hits:cases,jointHits:cases,confidenceScore:score.confidenceScore});
        await assert.rejects(build({ETH:row}),/Invalid or stale/);
    }
    for(const mutate of [
        row=>{row.copperEligible=false;},row=>{row.horizon=12;},row=>{row.confidenceScore=99;},
        row=>{row.rollingOrigins.count=199;},row=>{row.rollingOrigins.firstOrigin=row.rollingOrigins.lastOrigin;},
        row=>{row.rollingOrigins.lastOrigin=row.observation.referenceAt-14*day;},
        row=>{row.rollingOrigins.lastOrigin=Date.parse(row.through);},row=>{row.rollingOrigins.pointErrorPercent=-.1;},
    ]){
        const row=measured('ETH');mutate(row);
        await assert.rejects(build({ETH:row}),/Invalid or stale/);
    }
});


test('the launch-day catalog advertises fresh verified observations and obeys newer negative decisions',()=>{
    const now=Date.parse(archivedEdition.replay.lastRetrievedAt)+60000;
    const verified=catalogCopperScreens(null,now);
    const [id,checked]=Object.entries(archivedEdition.options).find(([,row])=>row.copperEligible===true);
    assert.equal(verified[id].state,'passed');
    assert.equal(verified[id].checkedAt,checked.observation.checkedAt);
    const expires=Math.floor(now/day)*day+day;
    assert.equal(verified[id].validUntil,expires);
    assert.deepEqual(catalogCopperScreens(null,expires),{});
    assert.deepEqual(catalogCopperScreens(null,Date.parse(archivedEdition.replay.lastRetrievedAt)-1),{});
    assert.deepEqual(catalogCopperScreens(null,now,{...archivedEdition,financeCodeHash:'a'.repeat(64)}),{});
    const wrongClose=structuredClone(checked);
    wrongClose.observation.referenceAt-=day;
    wrongClose.observation.barDate=new Date(wrongClose.observation.referenceAt-day).toISOString().slice(0,10);
    assert.notEqual(catalogCopperScreens(null,now,{...archivedEdition,options:{[id]:wrongClose}})[id]?.state,'passed');
    const withheld={schema:2,financeCodeHash:publicFinanceCodeHash,checkedAt:now,markets:{[id]:{status:'unavailable',reason:'Publisher unavailable.'}}};
    assert.equal(catalogCopperScreens(withheld,now)[id].state,'unavailable');
    assert.equal(catalogCopperScreens({...withheld,financeCodeHash:'a'.repeat(64)},now)[id].state,'passed');
});
