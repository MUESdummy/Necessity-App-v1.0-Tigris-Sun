import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateGpr,gprMonthlyData,gprMonthKey,gprMonthLabel,gprRegions} from '../lib/core/geopolitics.ts';
import scores from '../lib/core/gpr-scores.json' with {type:'json'};
const now=new Date('2026-11-27T12:00:00Z'), current=gprMonthKey(now);
const series=Array.from({length:260},(_,i)=>({month:current-260+i,value:3,acts:42,threats:44}));
test('constant coverage yields zero error, exact ranges and the next full calendar month',()=>{
    const r=estimateGpr(series,'SAU',now);
    assert.equal(r.latest,'2026-10');assert.equal(r.target,'2026-12');assert.equal(r.horizon,2);
    assert.equal(r.cases,36);assert.equal(r.coverage,36);
    assert.deepEqual([r.estimate,r.lower,r.upper,r.mae,r.flatMae,r.localMae],[3,3,3,0,0,0]);
    assert.ok(r.analogs.every(m=>m<='2026-08'));
});
test('future, stale, unsupported and discontinuous source structures are rejected',()=>{
    assert.throws(()=>gprMonthlyData(new Uint8Array(2400),'GLOBAL',current),/Unverified/);
    assert.throws(()=>estimateGpr(series.map(r=>({...r,month:r.month-2})),'USA',now),/unavailable/);
    assert.throws(()=>estimateGpr(series.map(r=>({...r,month:r.month+1})),'USA',now),/unavailable/);
    assert.throws(()=>estimateGpr(series.slice(-80),'USA',now),/unavailable/);
    assert.equal(gprMonthLabel(gprMonthKey(new Date('2027-01-01'))),'2027-01');
});
test('cross-domain benchmarks use the same months and report finite error even for zero country shares',()=>{
    const mixed=series.map((r,i)=>({...r,value:i%10===0?0:(i%7)/3,acts:i%8,threats:i%10}));
    const a=estimateGpr(mixed,'USA',now);
    assert.ok(a.lower>=0 && a.upper<=100 && a.lower<=a.upper);
    assert.equal(a.analogs.length,12);assert.equal(new Set(a.analogs).size,12);assert.ok(a.mae>0);
    assert.ok(a.coverage<=36);assert.ok(Number.isFinite(a.localMae));
});
test('every selectable edition has its own dated held-out range score',()=>{
    assert.deepEqual(Object.keys(scores).sort(),Object.keys(gprRegions).sort());
    for(const s of Object.values(scores)){assert.ok(Number.isInteger(s.hits)&&s.hits>=0&&s.hits<=s.n);assert.equal(s.n,36);assert.match(s.end,/^\d{4}-\d{2}$/);}
});

test('offline report is reproducible from the publisher file and refuses an earlier or stale vintage',async()=>{
    const {geopoliticalPublication}=await import('../lib/server/geopolitical-publication.ts');
    const {default:archive}=await import('../lib/server/gpr-publication.json',{with:{type:'json'}});
    const {gunzipSync}=await import('node:zlib'),{createHash}=await import('node:crypto');
    const bytes=gunzipSync(Buffer.from(archive.data,'base64'));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),archive.sha256);
    const offline=async()=>{throw Error('Provider temporarily unavailable');},signal=new AbortController().signal;
    const issued=new Date(archive.retrievedOn+'T12:00:00Z');
    const r=await geopoliticalPublication('GLOBAL',issued,signal,offline);
    assert.equal(r.publication,'verified archive');assert.equal(r.coverage,scores.GLOBAL.hits);
    await assert.rejects(geopoliticalPublication('GLOBAL',new Date(+issued+86400000*50),signal,offline));
    await assert.rejects(geopoliticalPublication('GLOBAL',new Date(+issued-86400000),signal,offline));
});
