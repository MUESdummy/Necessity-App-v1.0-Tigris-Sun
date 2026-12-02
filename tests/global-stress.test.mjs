import test from 'node:test';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {utcDay,dayLabel,stressObservations,estimateGlobalIndicator} from '../lib/core/global-stress.ts';
import {globalStressOutlook} from '../lib/server/global-stress-outlook.ts';
import archive from '../lib/server/global-stress-publication.json' with {type:'json'};

const issue=Date.parse(archive.retrievedAt), day=utcDay(issue);
const noProvider=async()=>{throw Error('offline')};
const original=id=>gunzipSync(Buffer.from(archive.series[id].data,'base64')).toString();

test('dated publisher files produce hundreds of disjoint 15-day tests per series, one common future cutoff, and explicit provenance',async()=>{
    const report=await globalStressOutlook(issue,noProvider);
    assert.equal(report.start,dayLabel(day+1));assert.equal(report.end,dayLabel(day+15));
    assert.equal(report.indicators.length,3);assert.deepEqual(report.unavailable,[]);
    for(const r of report.indicators){
        assert.equal(r.publication,'dated archive');
        assert.equal(r.sourceCheckedAt,archive.retrievedAt);
        assert.ok(r.cases>=200);
        const span=utcDay(Date.parse(r.lastTest))-utcDay(Date.parse(r.firstTest));
        assert.ok(span >=15*(r.cases-1));
        assert.ok(r.hits<=r.cases&&r.hits>=0);
        assert.ok(r.lower<=r.upper && Number.isFinite(r.mae) && r.baselineMae>=0);
        assert.ok(r.lastTest<=r.observedDate);
    }
});

test('live response takes priority, verifies series identity and excludes the issue date and future data',async()=>{
    const source=original('DGS10');
    const normal=estimateGlobalIndicator('DGS10',stressObservations(source,'DGS10',day),day);
    const contaminated=source.trimEnd()+'\n'+dayLabel(day)+',9999\n'+dayLabel(day+1)+',-9999\n';
    assert.deepEqual(estimateGlobalIndicator('DGS10',stressObservations(contaminated,'DGS10',day),day),normal);
    assert.throws(()=>stressObservations(source,'DEXUSEU',day),/identity/);
    const mock=async url=>new Response(original(new URL(url).searchParams.get('id')));
    const r=await globalStressOutlook(issue,mock);
    assert.ok(r.indicators.every(i=>i.publication==='publisher'));
});

test('when the archive expires a single fresh series still works; all stale inputs withhold the whole outlook',async()=>{
    const later=issue+20*86400000, laterDay=utcDay(later);
    const extended=original('DGS10').trimEnd()+'\n'+dayLabel(laterDay-6)+',4.01\n'+dayLabel(laterDay-2)+',4.13\n';
    const fetchOne=async url=>new URL(url).searchParams.get('id')==='DGS10'?new Response(extended):new Response('',{status:500});
    const r=await globalStressOutlook(later,fetchOne);
    assert.deepEqual(r.indicators.map(i=>i.id),['DGS10']);assert.equal(r.unavailable.length,2);
    await assert.rejects(globalStressOutlook(later,noProvider),/No indicator/);
});

test('constant history recovers the benchmark with zero absolute error; short series cannot advertise precision',()=>{
    const rows=Array.from({length:6000},(_,k)=>({day:day-6000+k,value:23.5}));
    const r=estimateGlobalIndicator('DGS10',rows,day);
    assert.equal(r.estimate,23.5);assert.equal(r.lower,23.5);assert.equal(r.upper,23.5);
    assert.equal(r.mae,0);assert.equal(r.baselineMae,0);assert.equal(r.selectedMethod,'persistence');assert.equal(r.hits,r.cases);
    assert.throws(()=>estimateGlobalIndicator('DGS10',rows.slice(-2000),day),/200 resolved/);
});
