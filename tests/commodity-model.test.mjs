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
    await assert.rejects(resolveCommodityPanel(Date.UTC(2027,0,1),async()=>source),/required reference month/);
    await assert.rejects(resolveCommodityPanel(Date.UTC(2026,10,2),async()=>null),/required reference month/);
});
