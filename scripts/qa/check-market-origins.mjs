// Verify the public closing-price evidence offline, or rebuild it from a complete dated GET recording.
// node scripts/qa/check-market-origins.mjs verify <market-report.json>
// node scripts/qa/check-market-origins.mjs replay <market-report.json> <recording-directory>
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {basename,dirname,join} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';
import {copperConfidence} from '../../lib/core/copper-confidence.ts';
import {withinTwelvePercent} from '../../lib/core/forecast-outcome.ts';

const [mode,source,recording]=process.argv.slice(2);
assert.ok(['verify','replay'].includes(mode)&&source);
const report=JSON.parse(readFileSync(source));
const markets=Object.keys(report.options).filter(id=>report.options[id].metric==='range-coverage').sort();
const path=join(dirname(source),'market-origins-'+report.checkedOn+'.csv.gz');
const header='market,origin_utc,cutoff_utc,reference,observed,ent_estimate,ent_lower,ent_upper,matched_estimate,rolling,disjoint';
const day=at=>new Date(at).toISOString().slice(0,10);
const near=(a,b)=>Math.abs(a-b)<1e-8;
function validate(archive){
    const lines=gunzipSync(archive).toString().trim().split('\n');
    assert.equal(lines.shift(),header);
    const rows=Map.groupBy(lines.map(line=>line.split(',')),r=>r[0]);
    assert.deepEqual([...rows.keys()].sort(),markets);
    let rollingCount=0,disjointCount=0;
    const dates=new Set();
    for(const [id,cases] of rows){
        const f=report.options[id],expected=f.rollingOrigins;
        const rolling=[],disjoint=[];
        let previous=0;
        for(const row of cases){
            assert.equal(row.length,11);
            const [,start,end,...cols]=row;
            const [reference,actual,estimate,lower,upper,matched,inRolling,inDisjoint]=cols.map(Number);
            assert.ok(Date.parse(start)>previous&&Date.parse(start)<Date.parse(end)&&Date.parse(end)<=f.observation.referenceAt);
            previous=Date.parse(start);
            assert.ok([reference,actual,estimate,lower,upper,matched].every(v=>Number.isFinite(v)&&v>0));
            assert.ok(lower<=estimate&&estimate<=upper&&lower<upper);
            assert.ok([inRolling,inDisjoint].every(v=>v===0||v===1)&&(inRolling||inDisjoint));
            const observation={start,end,reference,actual,estimate,lower,upper,matched};
            if(inRolling){rolling.push(observation);dates.add(start);}
            if(inDisjoint){assert.ok(!disjoint.length||disjoint.at(-1).end<=start);disjoint.push(observation);}
        }
        const hit=r=>r.lower<=r.actual&&r.actual<=r.upper;
        const joint=r=>hit(r)&&withinTwelvePercent(r.estimate,r.actual);
        assert.equal(rolling.length,expected.count);
        assert.equal(rolling.filter(joint).length,expected.jointHits);
        assert.equal(rolling[0].start,day(expected.firstOrigin));
        assert.equal(rolling.at(-1).start,day(expected.lastOrigin));
        assert.equal(disjoint.length,f.cases);
        assert.equal(disjoint.filter(hit).length,f.hits);
        assert.equal(disjoint.filter(joint).length,f.jointHits);
        const confidence=copperConfidence(f.jointHits,f.cases,expected);
        assert.equal(f.confidenceScore,confidence.confidenceScore);
        assert.equal(f.copperEligible,confidence.eligible);
        for(const [key,rollingMetric,disjointMetric] of [['estimate','pointErrorPercent','pointMapePercent'],['matched','matchedPointErrorPercent','matchedMapePercent'],['reference','noChangePointErrorPercent','noChangeMapePercent']]){
            const error=sample=>100*sample.reduce((sum,r)=>sum+Math.abs(r[key]-r.actual)/r.actual,0)/sample.length;
            assert.ok(near(error(rolling),expected[rollingMetric])&&near(error(disjoint),f[disjointMetric]),id+' '+key);
        }
        rollingCount+=rolling.length;disjointCount+=disjoint.length;
    }
    return {markets:markets.length,rollingCount,distinctOriginDates:dates.size,disjointCount,archive:basename(path),sha256:createHash('sha256').update(archive).digest('hex')};
}
if(mode==='verify'){
    console.log(validate(readFileSync(path)));
}else{
    assert.ok(recording);
    const codeHash=createHash('sha256');
    for(const path of report.financeFiles)codeHash.update(path+'\0').update(readFileSync(new URL('../../'+path,import.meta.url))).update('\0');
    assert.equal(codeHash.digest('hex'),report.financeCodeHash,'Use the exact implementation for the frozen report.');
    const {publicReplay,context}=await import('./isolated-runtime.mjs');
    const feeds=publicReplay(recording);feeds.seal();
    const {gatherCopperPanel}=await import('../../lib/server/ent-trial.ts');
    const {modelFromPanel}=await import('../../lib/core/ent-forecast.ts');
    const {entState}=await import('../../lib/core/forecast-evidence.ts');
    const lines=[header];
    for(const id of markets){
        const f=report.options[id],panel=await context.run({now:f.observation.checkedAt},()=>gatherCopperPanel(id));
        assert.equal(panel.receipt.marketFingerprint,f.tapeHash,id);
        const used=panel.receipt.sources,families=used.map(s=>s.family);
        const rows=panel.rows.map(([at,block,close,scale,trend,volume,stress,...scores])=>({
            at,block,close,scale,trend,stress,scores,x:[trend,volume,stress,...scores],...entState(trend,volume,stress,scores,families),
        }));
        const all=new Map();
        const add=(c,rolling,disjoint,matched)=>{
            let row=all.get(c.at);
            const values=[id,day(c.at),day(c.resolvesAt),c.reference,c.actual,c.ent.estimate,c.ent.lower,c.ent.upper,matched];
            if(row)assert.deepEqual(row.values,values);
            else{row={values,rolling:false,disjoint:false};all.set(c.at,row);}
            row.rolling||=rolling;row.disjoint||=disjoint;
        };
        const {backtest}=modelFromPanel({rows,families,used,excluded:[]},undefined,15,c=>add(c,true,false,c.matchedEstimate));
        assert.deepEqual(backtest.rollingOrigins,f.rollingOrigins,id+' rolling evidence');
        for(const c of backtest.cases)add(c,false,true,c.standard.estimate);
        for(const [,c] of [...all].sort(([a],[b])=>a-b))lines.push([...c.values,Number(c.rolling),Number(c.disjoint)].join(','));
        console.log(id,backtest.rollingOrigins.count,'rolling forecasts reproduced');
    }
    assert.equal(feeds.stats().attemptsOutsideRecording,0);
    const zipped=gzipSync(lines.join('\n')+'\n',{level:9});
    const verified=validate(zipped);
    writeFileSync(path,zipped);console.log(verified);
}
