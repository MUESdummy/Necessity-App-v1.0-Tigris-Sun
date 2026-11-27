import test from 'node:test';
import assert from 'node:assert/strict';
import {economicOutlook} from '../lib/core/economic-outlook.ts';
import {archiveColumns,archivedEconomy,economicReport,readEconomicColumn} from '../lib/server/economic-source.ts';
import menu from '../lib/core/economic-menu.json' with {type:'json'};
import publication from '../lib/server/economic-publication.json' with {type:'json'};

const editionYear=Number(publication.downloaded.slice(0,4));
function synthetic(through) {
    return Array.from({length:through-1960+1},(_,i)=>({year:1960+i,
        prices:2+.04*i+2*Math.sin(i*.7),production:2+Math.sin(i*.35),worldwide:2+Math.cos(i*.55),
        currency:2+i*.017+Math.sin(i*.6)*.3}));
}
test('a constant economy produces an unchanged call, exactly zero misses and disjoint checks',()=>{
    const data=synthetic(2025).map(r=>({...r,prices:3,worldwide:2,production:4,currency:1.3}));
    const r=economicOutlook(data,2026);
    assert.deepEqual([r.referenceYear,r.targetYear,r.estimate,r.lower,r.upper,r.selected],[2025,2027,3,3,3,'unchanged']);
    assert.ok(r.cases>=6);assert.equal(r.hits,r.cases);
    assert.ok(r.replay.every((c,i)=>c.inside&&(!i||c.target-r.replay[i-1].target>=r.horizon)));
});
test('an earlier issued estimate is identical in replay after a later shock and outcome become known',()=>{
    const old=economicOutlook(synthetic(2005),2006);
    const shocked=synthetic(2025).map(r=>r.year>2005?{...r,prices:r.prices+14,production:r.production*.2}:r);
    const replay=economicOutlook(shocked,2026).replay.find(row=>row.target===2007);
    assert.ok(replay);assert.equal(replay.estimate,old.estimate);
    assert.equal(replay.inside,(replay.actual>=old.lower&&replay.actual<=old.upper));
});
test('gaps in FX exclude that channel without concealing an absent latest required price driver',()=>{
    const rows=synthetic(2025).map(r=>({...r,currency:null}));
    assert.equal(economicOutlook(rows,2026).usesCurrency,false);
    rows.at(-1).production=null;
    assert.throws(()=>economicOutlook(rows,2026),/same year/);
    assert.throws(()=>economicOutlook(rows,2030),/too old/);
    assert.throws(()=>economicOutlook(synthetic(2026),2026),/dated/);
});
test('each offered economy reproduces its own score on the documented annual publication',()=>{
    assert.ok(menu.options.length>60);
    for(const entry of menu.options){
        const r=archivedEconomy(entry.code,editionYear);
        assert.equal(r.hits,entry.hits);assert.equal(r.cases,entry.cases);
        assert.equal(r.hits,r.replay.filter(c=>c.inside).length);
        assert.ok(r.replay.every((c,i)=>!i||c.target-r.replay[i-1].target>=r.horizon));
        assert.ok(r.lower>=-100&&r.lower<=r.estimate&&r.estimate<=r.upper);
        assert.equal(r.targetYear,editionYear+1);
    }
});
test('rejected network sources fall back only to a dated, sufficiently recent real release',async t=>{
    t.mock.method(globalThis,'fetch',async()=>new Response('offline',{status:503}));
    const date=new Date(publication.downloaded+'T12:00:00Z');
    const report=await economicReport('SAU',date,new AbortController().signal);
    assert.equal(report.code,'SAU');assert.equal(report.mode,'archive');assert.equal(report.checked,publication.downloaded);
    assert.equal(report.outlook.last.prices,archiveColumns('SAU')[0].observations.get(report.outlook.referenceYear));
    await assert.rejects(economicReport('SAU',new Date(+date+100*86400000),new AbortController().signal),/unavailable/);
});
test('a fetched series with a mismatched indicator is never used',async t=>{
    t.mock.method(globalThis,'fetch',async()=>Response.json([{sourceid:'2',page:1,pages:1,total:1,lastupdated:'2026-11-10'},
        [{countryiso3code:'SAU',indicator:{id:'PA.NUS.FCRF'},date:'2025',value:2,obs_status:''}]]));
    await assert.rejects(readEconomicColumn('SAU','FP.CPI.TOTL.ZG',2026,new AbortController().signal),/Unexpected/);
});
