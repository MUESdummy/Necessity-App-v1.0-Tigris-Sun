import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateSocietalSeries, readSocietalSeries, runSocietalForecast, societalProjection, societalSourceUrl } from '../lib/server/societal.ts';
import { societalOptions } from '../lib/server/societal-options.ts';
import { societalCountries } from '../lib/server/societal-countries.ts';

const country = 'USA', metric = 'representation';
function payload(pairs, selected=metric) {
    return [{page:1,pages:1,total:pairs.length,sourceid:'2',lastupdated:'2026-11-11'},
        pairs.map(([year,raw]) => ({countryiso3code:country,indicator:{id:societalOptions[selected].indicator},date:String(year),value:raw,obs_status:''}))];
}
const pairs = Array.from({length:32},(_,i) => [1994+i,23+i*.3+Math.sin(i)]);
const read = (input,option=metric) => readSocietalSeries(input,country,option,2026);
const result = input => evaluateSocietalSeries(country,metric,2026,read(input));

test('parity means distance on either side; missing and forecast-flagged entries are never imputed',() => {
    const source=payload([[2025,70],[2024,30],[2023,0],[2022,null],[2021,100]]);
    source[1][0].obs_status='F';
    const series=read(source).rows;
    assert.deepEqual(series.map(r=>[r.year,r.gap]),[[2021,50],[2023,50],[2024,20]]);
    assert.equal(read(payload([[2023,105]],'labor-parity'),'labor-parity').rows[0].gap,5);
    assert.equal(read(payload([[2023,5]],'bottom-fifth'),'bottom-fifth').rows[0].gap,15);
});
test('unexpected countries, indicators, response counts, dates, units and underlying ranges fail closed',() => {
    for (const mutate of [
        p=>p[1][0].countryiso3code='BRA', p=>p[1][0].indicator.id='SI.POV.GINI', p=>p[0].total++,
        p=>p[0].pages=2, p=>p[0].sourceid='3', p=>p[1][0].date='2027',p=>p[1][0].date='2026',p=>p[1][0].date=p[1][1].date,
        p=>p[1][0].value=-0.1,p=>p[1][0].value=101,p=>p[1][0].value='12',p=>p[0].lastupdated='2026-02-30',
    ]) {
        const p=payload(pairs);mutate(p);assert.throws(()=>read(p));
    }
    assert.throws(()=>read(payload([[2025,21]],'bottom-fifth'),'bottom-fifth'));
});
test('forward target, within-one score, direction and benchmark denominators derive from exact future observations',() => {
    const r=result(payload(pairs));
    assert.equal(r.targetYear,2027);assert.equal(r.horizon,2);assert.equal(r.reason,null);assert.equal(r.validation.cases.length,20);
    const all=read(payload(pairs)).rows;
    let hits=0, direction=0, loss=0, noChange=0;
    for (const c of r.validation.cases) {
        const target=all.find(row=>row.year===c.target),history=all.filter(row=>row.year<=c.origin);
        assert.equal(c.target-c.origin,r.horizon);assert.equal(c.actual,target.gap);
        assert.equal(c.estimate,societalProjection(history,r.horizon,50).estimate);
        const error=Math.abs(c.actual-c.estimate);loss+=error;noChange+=Math.abs(c.actual-c.baseline);
        if(error<=1)hits++;
        if(Math.sign(c.actual-c.baseline)===Math.sign(c.estimate-c.baseline))direction++;
    }
    assert.equal(r.validation.mae,loss/20);assert.equal(r.validation.unchangedMae,noChange/20);
    assert.equal(r.validation.withinOne,hits);assert.equal(r.validation.directionHits,direction);
});
test('later revisions cannot leak into projections before the affected date',() => {
    const revised=pairs.map(([year,raw]) => [year,year>=2019 ? 100-raw/4 : raw]);
    const a=result(payload(pairs)).validation.cases,b=result(payload(revised)).validation.cases;
    for(let i=0;i<a.length;i++) if(a[i].origin<2019) assert.equal(a[i].estimate,b[i].estimate);
    assert.ok(b.some((c,i)=>c.origin>=2019 && c.estimate!==a[i].estimate));
});
test('short irregular stale and empty histories abstain without a numerical score',() => {
    const data=[[],pairs.slice(0,-8),pairs.filter((_,i)=>i%4===0),pairs.slice(-4)];
    for(const sample of data) {
        const r=result(payload(sample));assert.ok(r.reason);assert.equal(r.estimate,null);assert.equal(r.validation,null);
    }
});
test('a sparse series needs observed exact-lead targets and three sufficiently recent changes',() => {
    const sparse=pairs.filter(([year])=>year%2===0); // 2024 to 2027 is three years; the source surveys only even years
    assert.match(result(payload(sparse)).reason,/six earlier/);
    const gaps=[1990,1994,1998,2002,2025].map(year=>({year,gap:1,raw:49}));
    assert.equal(societalProjection(gaps,2,50),null);
});
test('parity projections respect theoretical boundaries and repeated unchanged observations',() => {
    const r=result(payload(pairs.map(([year])=>[year,50])));
    assert.equal(r.estimate,0);assert.equal(r.validation.directionHits,20);
    const nearZero=[3,2,1,0].map((gap,i)=>({year:2000+i,gap,raw:50-gap}));
    assert.equal(societalProjection(nearZero,4,50).estimate,0);
});
test('all listed countries are individually queryable, no aggregate is offered, provider request has a deadline',async() => {
    assert.equal(Object.keys(societalCountries).length,217);assert.ok(!Object.hasOwn(societalCountries,'WLD'));
    const r=await runSocietalForecast(country,metric,async(url,options)=>{
        assert.equal(url,societalSourceUrl(country,metric,2026));assert.ok(options.signal);assert.equal(options.cache,'no-store');
        return Response.json(payload(pairs));
    },Date.parse('2026-11-27T00:00:00Z'),false);
    assert.equal(r.context,null);assert.equal(r.country,country);
});

test('companion observation is dated and kept out of all forecasts and historical scores',async()=>{
    const now=Date.parse('2026-11-27T00:00:00Z');
    const request=async url=>{
        if(url.includes('SL.TLF.CACT.FM.ZS')) return Response.json(payload([[2025,84.02]],'labor-parity'));
        return Response.json(payload(pairs));
    };
    const complete=await runSocietalForecast(country,metric,request,now,true);
    const missing=await runSocietalForecast(country,metric,async url=>url.includes('SL.TLF.CACT.FM.ZS')
        ? new Response(null,{status:503}) : request(url),now,true);
    assert.equal(complete.context.year,2025);assert.equal(complete.context.value,84.02);
    assert.ok(missing.context.fallback);assert.equal(missing.context.year,2025);assert.ok(missing.context.value>84);
    assert.deepEqual(missing.validation,complete.validation);assert.equal(missing.estimate,complete.estimate);
});

test('the public release covers every offered country, preserves blanks and reproduces four checked US forecasts',async()=>{
    const {default:release}=await import('../public/validation/wdi-release.json',{with:{type:'json'}});
    const now=Date.parse(release.downloaded+'T12:00:00Z');
    const unavailable=async()=>new Response(null,{status:503});
    const checked2026={
        'labor-parity':[84.0212949983596,15.494918877796403,16],
        representation:[28.9351851851852,20.796141149608218,7],
        'income-gini':[41.8,41.95492575718916,14],
        'bottom-fifth':[5.1,14.9286415418689,19],
    };
    for(const [metric,definition] of Object.entries(societalOptions)) {
        const series=release.indicators[definition.indicator];
        assert.deepEqual(Object.keys(series.countries).sort(),Object.keys(societalCountries).sort());
        const result=await runSocietalForecast('USA',metric,unavailable,now);
        assert.equal(result.fallback.downloaded,release.downloaded);
        assert.equal(result.updated,series.released);assert.equal(result.fallback.bulkUrl,series.bulkUrl);
        assert.match(series.csvArchiveSha256,/^[a-f0-9]{64}$/);assert.match(series.apiSha256,/^[a-f0-9]{64}$/);
        assert.equal(result.observations,series.countries.USA.filter(value=>value!==null).length);
        assert.ok(result.context.fallback);
        if (series.released==='2026-11-11' && release.lastYear===2025) {
            const [raw,estimate,hits]=checked2026[metric];
            assert.equal(result.latest.raw,raw);assert.ok(Math.abs(result.estimate-estimate)<1e-10);
            assert.equal(result.validation.withinOne,hits);assert.equal(result.validation.cases.length,20);
        }
    }
});
test('fallback expires by release date and cannot be used before the recorded download',async()=>{
    const {default:release}=await import('../public/validation/wdi-release.json',{with:{type:'json'}});
    const unavailable=async()=>new Response(null,{status:503});
    const downloaded=Date.parse(release.downloaded+'T00:00:00Z');
    const r=await runSocietalForecast('USA','income-gini',unavailable,downloaded,false);
    const expires=Date.parse(r.fallback.validUntil+'T00:00:00Z');
    assert.ok(expires<=downloaded+45*86400_000);assert.ok(expires>downloaded);
    await assert.rejects(runSocietalForecast('USA','income-gini',unavailable,downloaded-1,false));
    await assert.rejects(runSocietalForecast('USA','income-gini',unavailable,expires,false));
});
test('a verified empty live series takes precedence over saved values, and sparse snapshot histories still abstain',async()=>{
    const {default:release}=await import('../public/validation/wdi-release.json',{with:{type:'json'}});
    const now=Date.parse(release.downloaded+'T12:00:00Z');
    const empty=await runSocietalForecast('USA',metric,async()=>Response.json(payload([])),now,false);
    assert.equal(empty.estimate,null);assert.equal(empty.fallback,null);assert.equal(empty.observations,0);
    if (release.indicators['SI.POV.GINI'].released==='2026-11-11' && release.lastYear===2025) {
        const unavailable=async()=>new Response(null,{status:503});
        for(const [country,reason] of [['ZAF',/too old/],['COM',/fewer than three/],['AFG',/no usable/]]) {
            const r=await runSocietalForecast(country,'income-gini',unavailable,now,false);
            assert.equal(r.estimate,null);assert.equal(r.validation,null);assert.match(r.reason,reason);
        }
    }
});
