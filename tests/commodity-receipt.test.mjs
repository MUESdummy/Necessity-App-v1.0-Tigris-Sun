import assert from 'node:assert/strict';
import test from 'node:test';
import {context} from '../scripts/qa/isolated-runtime.mjs';
import {commodityTargetPeriod} from '../lib/core/commodity-receipt.ts';

test('UTC target period includes the first and final calendar date, including leap years',()=>{
    assert.deepEqual(commodityTargetPeriod('2024-02'),{from:'2024-02-01',through:'2024-02-29'});
    assert.deepEqual(commodityTargetPeriod('2025-02'),{from:'2025-02-01',through:'2025-02-28'});
    assert.deepEqual(commodityTargetPeriod('2026-12'),{from:'2026-12-01',through:'2026-12-31'});
});

test('new commodity API and saved receipt expose the issued price and historical reliability before legacy fields',async t=>{
    t.mock.method(Date,'now',()=>Date.UTC(2026,10,28,23));
    t.mock.method(globalThis,'fetch',async()=>{throw new Error('Using frozen public releases only.');});
    const {GET}=await import('../app/api/demo/preview/route.ts');
    const {POST}=await import('../app/api/commodities/route.ts');
    const origin='https://simulation.invalid';
    const headers=new Headers({Origin:origin,'Content-Type':'application/json'});
    const history=()=>context.run({headers},()=>GET(new Request(origin+'/api/demo/preview',{headers})));
    const initial=await history();
    headers.set('Cookie',initial.headers.getSetCookie().map(c=>c.split(';')[0]).join('; '));
    const issue=()=>context.run({headers},()=>POST(new Request(origin+'/api/commodities?target=gold',{method:'POST',headers,body:'{}'})));
    const response=await issue();
    assert.equal(response.status,200);
    const report=await response.json(),p=report.publishedForecast;
    assert.equal(Object.keys(report)[0],'publishedForecast');
    assert.equal(report.receiptVersion,2);
    assert.equal(report.publicConsensus.status,'unavailable');
    assert.equal(report.publicConsensus.context.source.name,'London Bullion Market Association');
    assert.equal(report.publicConsensus.differencePoints,undefined);
    assert.equal(p.model,'commodity-ent-threshold-band-v1');
    assert.deepEqual([p.commodity,p.unit,p.measure],['gold','USD/troy oz','calendar-month average']);
    assert.deepEqual(p.period,{from:'2026-12-01',through:'2026-12-31'});
    assert.equal(Math.round(p.estimate*100),381844);
    assert.deepEqual([p.lower,p.upper],[3633,4004]);
    assert.deepEqual(p.historicalCoverage,{lowPercent:65,highPercent:88,hits:57,count:75,recent:{hits:5,count:12}});
    assert.equal(report.precision.cases.filter(c=>c.actual>=c.lower&&c.actual<=c.upper).length,p.historicalCoverage.hits);
    assert.equal(report.compatibility.topLevelPriceFields,'legacy-comparison');
    assert.equal(report.model,'commodity-monthly-analogs-v1');
    assert.notEqual(report.estimate,p.estimate);
    assert.deepEqual((await (await history()).json()).preview.result,report);
    assert.deepEqual(await (await issue()).json(),report);
});


test('commodity menu reports dated coverage separately from the legacy point-tolerance score',async t=>{
    let now=Date.UTC(2026,10,29,12);
    t.mock.method(Date,'now',()=>now);
    t.mock.method(globalThis,'fetch',async()=>{throw new Error('Using frozen public releases only.');});
    const {GET}=await import('../app/api/commodities/route.ts');
    const menu=async()=>{const response=await GET(new Request('https://simulation.invalid/api/commodities'));
        assert.equal(response.status,200);return (await response.json()).options;};
    const options=await menu();
    assert.equal(options.length,8);
    const gold=options.find(option=>option.id==='gold');
    assert.deepEqual(gold.rangeReplay,{model:'commodity-ent-threshold-band-v1',checked:'2026-11-29',
        issueDate:'2026-11-28',through:'2026-10',hits:57,count:75});
    assert.equal(gold.count,36);
    now=Date.UTC(2026,10,28,23);
    assert.ok((await menu()).every(option=>option.rangeReplay===null));
});
