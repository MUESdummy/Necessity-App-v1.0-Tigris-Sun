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

test('a WDI edition must have a real calendar release date',async t=>{
    t.mock.method(globalThis,'fetch',async()=>Response.json([{sourceid:'2',page:1,pages:1,total:0,lastupdated:'2026-02-31'},[]]));
    await assert.rejects(readEconomicColumn('SAU','FP.CPI.TOTL.ZG',2026,new AbortController().signal),/publication date/);
});

test('the full WDI series keeps only completed years and retries a temporarily unavailable series on its dated URL',async t=>{
    const calls=[];
    const data=()=>Response.json([{sourceid:'2',page:1,pages:1,total:2,lastupdated:'2026-11-11'},
        [2026,2025].map(year=>({countryiso3code:'SAU',indicator:{id:'FP.CPI.TOTL.ZG'},date:String(year),value:year===2025?2:99,obs_status:''}))]);
    let outage=false;
    t.mock.method(globalThis,'fetch',async url=>{
        calls.push(url);
        return outage&&!url.includes('date=')?new Response(null,{status:503}):data();
    });
    const read=()=>readEconomicColumn('SAU','FP.CPI.TOTL.ZG',2026,new AbortController().signal);
    const live=await read();
    assert.equal(calls.length,1);
    assert.ok(live.url.endsWith('?format=json&per_page=100'));
    assert.deepEqual([...live.observations],[[2025,2]]);
    outage=true;
    const retried=await read();
    assert.equal(calls.length,3);
    assert.ok(retried.url.endsWith('date=1960:2025'));
    assert.deepEqual([...retried.observations],[...live.observations]);
});

test('matched ablations and adaptation use only earlier available outcomes and stable optional inputs',()=>{
    const withExtras=through=>synthetic(through).map((r,i)=>({...r,
        oil:70+10*Math.sin(i*.28),wheat:202+18*Math.cos(i*.37),rates:2+Math.sin(i*.7),
        gpr:.25+Math.abs(Math.sin(i*.63))}));
    const old=economicOutlook(withExtras(2005),2006);
    const later=withExtras(2025).map(r=>r.year<=2005?r:{...r,oil:r.oil*20,wheat:null,gpr:null,rates:-3,prices:r.prices+13});
    const fold=economicOutlook(later,2026).replay.find(c=>c.target===2007);
    assert.deepEqual(fold.calls,old.calls);assert.deepEqual(fold.inputs,old.inputs);
    assert.equal(fold.origin,2005);assert.ok(old.threshold>1);
    assert.ok(old.matches.every(y=>y+old.horizon<=old.referenceYear));
    assert.ok(Math.abs(old.last.memory)<=1&&old.last.ratio>0);
    const same=old.replay.filter(c=>c.inputs.join()===old.inputs.join());
    assert.equal(old.paired.count,same.length);
    for(const method of ['unchanged','core','local','signals','structural']){
        const error=same.reduce((s,c)=>s+Math.abs(c.calls[method]-c.actual),0)/same.length;
        assert.ok(Math.abs(error-old.paired.errors[method])<1e-10);
    }
    // A constant newspaper series carries no directional inflation information in the ratio.
    const muted=withExtras(2005).map(r=>({...r,gpr:7}));
    assert.equal(economicOutlook(muted,2006).last.ratio,old.last.ratio);
});

test('matched monthly windows exclude later months, and a missing constituent month excludes the year',async()=>{
    const {completedAnnualMeans}=await import('../lib/core/economic-evidence.ts');
    const months=Array.from({length:24},(_,m)=>({month:2024*12+m,value:1+m%12}));
    const test=completedAnnualMeans(months,2025*12+9);
    assert.deepEqual([...test],[[2024,5.5],[2025,5.5]]);
    assert.equal(completedAnnualMeans(months.filter(m=>m.month!==2024*12+3),2025*12+9).has(2024),false);
    const shocks=months.map(m=>m.month%12>9?{...m,value:10_000}:m);
    assert.deepEqual([...completedAnnualMeans(shocks,2025*12+9)],[...test]);
    assert.throws(()=>completedAnnualMeans([...months,months.at(-1)],2026*12),/duplicated/);
});

test('Saudi evidence discloses distinct origins, recent context, frozen readings and wider-input comparisons',async t=>{
    const {archivedExternal}=await import('../lib/server/economic-external.ts');
    assert.deepEqual(archivedExternal(new Date('2026-11-26'),'SAU'),[]);
    t.mock.method(globalThis,'fetch',async()=>new Response('offline',{status:503}));
    const issue=new Date('2026-11-29T12:00:00Z');
    const report=await economicReport('SAU',issue,new AbortController().signal);
    const r=report.outlook;
    assert.deepEqual(new Set(r.inputs),new Set(['currency','rates','oil','wheat','gpr']));
    assert.equal(report.saudiContext.annualChange,1.7);assert.equal(report.saudiContext.housing,3.5);
    assert.deepEqual(report.externalSources.map(s=>s.through),Array(4).fill('2026-10'));
    const news=report.externalSources.find(s=>s.channel==='gpr');assert.match(news.provider,/Saudi Arabia/);
    assert.equal(news.unit,'% of articles');assert.equal(news.monthsInWindow,10);
    const nongprCountry=archivedExternal(issue,'KEN').find(s=>s.source.channel==='gpr');
    assert.match(nongprCountry.source.provider,/Worldwide/);assert.equal(nongprCountry.source.unit,'global index points');
    assert.ok(report.externalSources.every(s=>s.retrievedAt<=issue.toISOString()&&/^[0-9a-f]{64}$/.test(s.fingerprint)));
    assert.ok(report.sources.every(s=>/^[0-9a-f]{64}$/.test(s.fingerprint)));
    assert.equal(r.selected,'local');assert.ok(r.lower<0&&r.upper>0);
    assert.equal(r.hits,9);assert.equal(r.cases,11);assert.equal(r.paired.count,11);
    assert.ok(r.paired.errors.signals<r.paired.errors.core&&r.paired.errors.structural>r.paired.errors.signals);
    assert.equal(r.baselineError,r.selectedError);
    assert.equal(report.externalSources.find(s=>s.channel==='oil').from,'1987-05');
    assert.equal(report.externalSources.find(s=>s.channel==='wheat').from,'1960-01');
    const older=await economicReport('SAU',new Date('2026-11-27T12:00:00Z'),new AbortController().signal);
    assert.equal(older.saudiContext,null);assert.ok(older.externalSources.every(s=>s.retrievedAt<='2026-11-27T12:00:00Z'));
});

test('the economic series reader rejects an unfollowed redirect before opening its body',async t=>{
    const redirect=new Response('another publication',{status:308,headers:{Location:'https://other.example.invalid/annual'}});
    const calls=[];
    t.mock.method(globalThis,'fetch',async(url,options)=>{
        calls.push(url);assert.equal(options.redirect,'manual');
        return redirect;
    });
    await assert.rejects(readEconomicColumn('USA','FP.CPI.TOTL.ZG',2026,new AbortController().signal),/annual series could not be read/);
    assert.equal(calls.length,1);
    assert.equal(redirect.bodyUsed,false);
});
