import test from 'node:test';
import assert from 'node:assert/strict';
import {commodityIds,forecastCommodity,monthLabel} from '../lib/core/commodity-model.ts';
import {discoverWorkbook,parsePinkSheet} from '../lib/core/pink-sheet.ts';
const rows=Array.from({length:300},(_,i)=>({month:2001*12+i,values:Object.fromEntries(commodityIds.map((k,j)=>[k,(j+1)*Math.exp(.003*i+.15*Math.sin(i/(2+j))+.02*Math.cos(i/3+j))]))}));
const next=r=>Date.UTC(Math.floor((r.month+1)/12),(r.month+1)%12,10);
test('monthly forecast reproduces an earlier issuance and all scored windows precede the target',()=>{
    const last=rows.at(-1),f=forecastCommodity(rows,'copper',next(last)),prior=f.cases.at(-2);
    const prefix=rows.filter(r=>monthLabel(r.month)<=prior.origin);
    const original=forecastCommodity(prefix,'copper',next(prefix.at(-1)));
    assert.equal(original.targetMonth,prior.target);
    assert.equal(original.estimate,prior.estimate);assert.equal(original.lower,prior.lower);assert.equal(original.upper,prior.upper);
    assert.equal(f.count,36);
    assert.equal(f.hits,f.cases.filter(c=>Math.abs(c.estimate-c.actual)<=c.estimate*.12).length);
    assert.ok(f.cases.every((c,i,a)=>!i||c.origin===a[i-1].target));
});
test('missing and stale monthly data cannot yield a result',()=>{
    assert.throws(()=>forecastCommodity(rows.slice(0,-2),'silver',next(rows.at(-1))),/prior completed/);
    assert.throws(()=>forecastCommodity(rows,'silver',next(rows.at(-2))),/prior completed/);
    assert.throws(()=>forecastCommodity(rows.filter((_,i)=>i!==222),'gold',next(rows.at(-1))),/incomplete/);
    assert.throws(()=>forecastCommodity([...rows.slice(0,-1),{...rows.at(-1),values:{...rows.at(-1).values,gold:0}}],'gold',next(rows.at(-1))),/incomplete/);
    assert.throws(()=>parsePinkSheet(new Uint8Array(500)));
});
test('official index rollover discovery checks publisher, path and uniqueness',()=>{
    const url='https://thedocs.worldbank.org/en/doc/ab12-0050012027/related/CMO-Historical-Data-Monthly.xlsx';
    const a=x=>'<a href="'+x+'">Download</a>';
    assert.equal(discoverWorkbook(a(url)),url);
    assert.throws(()=>discoverWorkbook(a(url.replace('worldbank.org','worldbank.org.evil.example'))));
    assert.throws(()=>discoverWorkbook(a(url)+a(url.replace('2027','2028'))));
    assert.throws(()=>discoverWorkbook(a(url.replace('Monthly','Annual'))));
});

import {resolveCommodityPanel} from '../lib/core/commodity-archive.ts';
import november from '../public/validation/commodity-pink-sheet-2026-11.json' with {type:'json'};
test('October measurements survive one delayed release and expire after a second missing release',async()=>{
    const now=Date.UTC(2026,10,28), source=await resolveCommodityPanel(now,async()=>{throw new Error('Provider timeout');});
    assert.equal(source.sourceMode,'archived-publication');assert.equal(source.rows.length,300);assert.match(source.fingerprint,/^[a-f0-9]{64}$/);
    assert.equal(source.referenceMonth,'2026-10');assert.equal(source.rows.at(-1).values.gold,4105);
    assert.equal((await resolveCommodityPanel(now,async()=>source)).sourceMode,'provider');
    const dec=Date.UTC(2026,11,1);
    assert.equal((await resolveCommodityPanel(dec,async()=>source)).leadMonths,3);
    assert.equal((await resolveCommodityPanel(dec,async()=>null)).sourceMode,'archived-publication');
    const older={...source,rows:source.rows.slice(0,-1)};
    assert.equal((await resolveCommodityPanel(now,async()=>older)).sourceMode,'archived-publication');
    assert.equal((await resolveCommodityPanel(Date.UTC(2027,0,1),async()=>source)).referenceMonth,'2026-11');
    await assert.rejects(resolveCommodityPanel(Date.UTC(2026,10,2),async()=>null),/required reference month/);
});

test('the November edition can only supersede October once captured, for every benchmark',async()=>{
    const cutoff=Date.parse(november.retrievedAt);
    const before=await resolveCommodityPanel(cutoff-1,async()=>november);
    assert.equal(before.referenceMonth,'2026-10');
    const current=await resolveCommodityPanel(cutoff,async()=>before);
    assert.equal(current.sourceMode,'archived-publication');
    assert.equal(current.archiveUrl,'/validation/commodity-pink-sheet-2026-11.json');
    assert.equal(current.fingerprint,'d7a0549513bec7dc4e3d86973f9ff723082cfd045b2c4a3283b6a4088ecc4e14');
    assert.equal(current.leadMonths,2);
    // The new workbook revised October maize. An earlier replay must retain its own vintage.
    assert.equal(before.rows.at(-1).month,current.rows.at(-2).month);
    assert.equal(before.rows.at(-1).values.maize,226.5);
    assert.equal(current.rows.at(-2).values.maize,220.3);
    assert.equal((await resolveCommodityPanel(cutoff,async()=>november)).sourceMode,'provider');
    for(const id of commodityIds){
        const result=forecastCommodity(current.rows,id,cutoff);
        assert.equal(result.referenceMonth,'2026-11');
        assert.equal(result.reference,november.rows.at(-1).values[id]);
        assert.equal(result.targetMonth,'2027-01');
    }
    assert.equal((await resolveCommodityPanel(Date.UTC(2027,0,1),async()=>null)).leadMonths,3);
    await assert.rejects(resolveCommodityPanel(Date.UTC(2027,1,1),async()=>null),/required reference month/);
});
