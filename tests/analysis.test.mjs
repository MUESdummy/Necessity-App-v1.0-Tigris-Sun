import test from 'node:test';
import assert from 'node:assert/strict';
import {entRatio,validateCandles,scenarios,canonical,sha256,reviews} from '../lib/core/analysis.ts';
const day=86400000,now=Date.UTC(2026,8,29);
const rows=Array.from({length:180},(_,i)=>({at:now-(180-i)*day,close:100*Math.exp(.001*i+.015*Math.sin(i))}));
test('ENT invariance rescales regularization and critical threshold, not probability',()=>{
 const first=entRatio(6,2,.5,1.6),second=entRatio(6*3,2*7,.5*7,1.6*3/7);
 assert.ok(Math.abs(first.kappa-second.kappa)<1e-12);
 assert.notEqual(entRatio(1,1,1,null).tau,entRatio(2,2,1,null).tau);
 assert.equal(entRatio(6,2,.5,null).aboveThreshold,null);
 for(const bad of [[-1,1,1,1],[1,-1,1,1],[1,1,0,1],[1,1,1,0],[NaN,1,1,1]])assert.throws(()=>entRatio(...bad));
});
test('history forbids incomplete, missing, duplicate, stale and nonpositive daily buckets',()=>{
 assert.equal(validateCandles(rows,now).length,180);
 assert.throws(()=>validateCandles(rows.slice(0,30),now));
 assert.throws(()=>validateCandles([...rows.slice(0,90),...rows.slice(91)],now));
 assert.throws(()=>validateCandles([...rows,rows.at(-1)],now));
 assert.throws(()=>validateCandles(rows.map((r,i)=>i===179?{...r,at:now}:r),now));
 assert.throws(()=>validateCandles(rows.map(r=>({...r,at:r.at-3*day})),now));
 assert.throws(()=>validateCandles(rows.map((r,i)=>i? r:{...r,close:0}),now));
});
test('4–8 bounded reproducible conditional scenarios retain genuine ranges, not a clipped ±12%',()=>{
 const runs=scenarios(rows,120,84,8,123,now,256);
 assert.deepEqual(runs,scenarios(rows,120,84,8,123,now,256));
 assert.equal(runs.length,8);assert.ok(runs.every(r=>r.lower<=r.median&&r.median<=r.upper&&r.withinTwelve>=0&&r.withinTwelve<=1));
 assert.ok(Math.abs(runs[3].median/runs[0].median-.85)<1e-12);
 for(const bad of [3,9,4.5])assert.throws(()=>scenarios(rows,120,84,bad,123,now));
 assert.throws(()=>scenarios(rows,120,14,4,123,now));
 const extreme=rows.map((r,i)=>({...r,close:100*Math.exp(.3*Math.sin(i))}));
 const result=scenarios(extreme,100,84,4,3,now,256)[2];
 assert.ok(result.upper>result.median*1.12);
});
test('completed simulations do not waive independent data or calibration gates',()=>{
 const r=reviews([],scenarios(rows,120,12,4,2,now,256),null);
 assert.equal(r.length,4);assert.ok(r.every(g=>g.status==='blocked'));
});
test('canonical receipts reproduce and detect evidence tampering',async()=>{
 assert.equal(canonical({b:2,a:1}),canonical({a:1,b:2}));
 assert.equal(await sha256({a:1,b:2}),await sha256({b:2,a:1}));
 assert.notEqual(await sha256({a:1}),await sha256({a:2}));
 assert.throws(()=>canonical({a:NaN}));assert.throws(()=>canonical({a:undefined}));
});
