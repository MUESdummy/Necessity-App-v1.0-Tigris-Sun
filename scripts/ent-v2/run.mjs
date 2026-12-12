// Run only after replay.mjs and the independent transaction manifest pass.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { H, createLanes, date, expand, forecast, hash, maturity } from './engine.mjs';
import { evidenceAudit } from './evidence.mjs';
import { directManifest, directScore, loadDirect } from './direct.mjs';
import { listingCurrency } from '../../lib/core/forecast-markets.ts';
import { copperConfidence } from '../../lib/core/copper-confidence.ts';

const [panels,folder,dest]=process.argv.slice(2);
assert(panels && folder && dest, 'Supply panel directory, transaction capture and new output directory');
const read = f=>JSON.parse(readFileSync(join(panels,f+'.json')));
const baseline=JSON.parse(readFileSync('public/validation/threshold-comparisons-2026-12-12.json'));
const decisions=read('decisions');
assert.deepEqual(decisions.map(d=>[d.symbol,d.status]),baseline.rows.map(d=>[d.symbol,d.status]));
const direct=directManifest(folder);
assert.equal(direct.fingerprint,'d6e15a425b8a895e726d7c1c581c484fccee37e47b61d66255c36f194f402358');
const near=(x,y)=>assert(Math.abs(x/y-1)<1e-9, 'Failed to replicate baseline '+x+' vs '+y);
const models=['noChange','standard','ratio','hinge','ent','placebo','dynamics','analog'];
const cases=[],forecasts=[],inventory=[];
const count=(a,key)=>a.filter(c=>c[key]).length;
const avg=(a,fn)=>a.reduce((sum,r)=>sum+fn(r),0)/a.length;
const equalMarkets=(a,fn)=>avg([...new Set(a.map(c=>c.symbol))],s=>avg(a.filter(r=>r.symbol===s),fn));
const error=(a,key)=>100*equalMarkets(a,c=>Math.abs(c[key]-c.actual)/c.actual);
const lanes=createLanes();

async function analyze({symbol,panelHash}) {
    const {receipt:r,rows:tape}=read(symbol);
    const audit=evidenceAudit(r, Date.parse(baseline.date));
    assert.equal(hash(JSON.stringify(tape)),panelHash);
    assert.equal(symbol,r.instrument);
    const families=r.sources.map(s=>s.family);
    const rows=expand(tape,families,symbol);
    const last=rows.at(-1);
    assert.equal(last.at,r.referenceAt);
    assert.equal(r.datasetDays,rows.length);
    assert.equal(last.close,r.referencePrice);
    near(last.tau,r.state.tau);
    assert.deepEqual(last.scores,r.sources.map(s=>s.score));
    const index=r.sources.findIndex(s=>s.id==='btc-market-transactions');
    const series=index>=0?loadDirect(folder,symbol):null;
    const scores=series?rows.map(row=>directScore(series,row.at)):[];
    // Compare predictions with and without the direct source. Never let missing
    // direct scores backfill history, alter v6, or silently change the test panel.
    const comparison=r.backtest.cases;
    const gate=copperConfidence(comparison.filter(c=>c.actual>=c.ent.lower && c.actual<=c.ent.upper &&
        Math.abs(c.actual-c.ent.estimate)<=.12*c.ent.estimate).length,comparison.length,r.backtest.rollingOrigins);
    assert.equal(gate.eligible,false);
    const rowsHere=[];
    for(const [k,check] of [...comparison,null].entries()){
        const at=check?.at??r.referenceAt;
        const ix=rows.findIndex(row=>row.at===at);
        assert(ix>=0);
        const prefix=rows.slice(0,ix+1);
        const f=await forecast(lanes,prefix,families,at,index,scores.slice(0,ix+1));
        const {paths:p,game,prices,challenge,threshold,inputs,disagreements}=f;
        const target=maturity(symbol,at);
        near(threshold,check?.threshold??r.state.threshold);
        near(prices.ent,check?.ent.estimate??r.estimate);
        near(prices.standard,check?.standard.estimate??r.comparison.standard.estimate);
        near(prices.noChange,check?.reference??last.close);
        if(!check){
            assert.equal(target,r.maturesAt);
            assert(Math.abs(p.memory-r.state.persistence)<1e-10);
            const inputsHash=hash(JSON.stringify(audit.sources));
            inventory.push({...audit,inputsHash,substitute:series?{asset:series.asset,reason:series.reason,
                fingerprint:series.sha256,matchedCases:count(rowsHere,'direct')}:null});
            forecasts.push({symbol,venue:r.historyProvider,currency:listingCurrency(symbol),unit:r.horizonUnit,
                asOf:date(at),target:date(target),panelHash,inputsHash,prices,threshold,tau:last.tau,
                event:{probability:p.probability,baseProbability:p.baseProbability,distinct:p.distinctPaths,
                    disjoint:p.nonOverlappingPaths,crossing:p.crossingProbability,reversal:p.reversalProbability,
                    expectedFirstStepIfAttained:p.expectedStepGivenHit,lowerBoundary:p.sensitivity.lower5,
                    higherBoundary:p.sensitivity.higher5,memory:p.memory,residence:p.residence,
                    velocity:p.velocity,acceleration:p.acceleration},
                spot:inputs.spot,game:game.regime,challenge,direct:inputs.substitute,
                flags:[...audit.conflicts,...disagreements],priorResolved:rowsHere.length,
                pastErrors:Object.fromEntries(models.map(m=>[m,error(rowsHere,m)])),
                eligibility:'withheld'});
            break;
        }
        // No outcome from this window entered the call above. Endpoints refer
        // to exact closes, including the original listing's holiday calendar.
        const current=rows[ix], future=rows.slice(ix+1,ix+H+1);
        assert(future.length===H && future.every(x=>x.block===current.block));
        assert.equal(future.at(-1).at,target);
        assert.equal(check.resolvesAt,target);
        assert.equal(future.at(-1).close,check.actual);
        assert(check.trainingThrough<=at && (!k||comparison[k-1].resolvesAt<=at));
        const attain=Number(future.some(x=>x.tau>=threshold));
        const cross=Number(future.some((x,j)=>x.tau>=threshold && (future[j-1]??current).tau<threshold));
        rowsHere.push({symbol,origin:date(at),target:date(target),reference:current.close,actual:check.actual,
            ...prices,direct:inputs.substitute?.price??'',threshold,tau:current.tau,probability:p.probability,
            baseProbability:p.baseProbability,attain,cross,above:Number(p.above),
            maxLoss:Math.max(0,...future.map(x=>1-x.close/current.close)),regime:game.regime,
            resampled:p.resampledProbability,paths:p.scenarios,distinct:p.distinctPaths,
            disjoint:p.nonOverlappingPaths,rangeLow:check.ent.lower,rangeHigh:check.ent.upper,
            memory:p.memory,velocity:p.velocity,acceleration:p.acceleration,residence:p.residence});
    }
    cases.push(...rowsHere);
    console.log(symbol,rowsHere.length,'historical, one frozen shadow forecast');
}
try {
    for(const d of decisions) if(d.status===200) await analyze(d);
} finally {await lanes.close();}
assert.equal(cases.length,696);
assert.equal(forecasts.length,35);
const directCases=cases.filter(c=>c.direct!=='');
const byMarket=Object.fromEntries(models.map(k=>[k,error(cases,k)]));
for(const k of ['ent','noChange','standard'])
    assert(Math.abs(byMarket[k]-baseline.summary.meanPerMarketMapePercent[k])<1e-6);
const summary={
    markets:forecasts.length,origins:cases.length,dates:new Set(cases.map(c=>c.origin)).size,
    above:count(cases,'above'),attain:count(cases,'attain'),cross:count(cases,'cross'),
    resamples:cases.reduce((n,c)=>n+c.paths,0),
    maxResamplingDeviation:Math.max(...cases.map(c=>Math.abs(c.resampled-c.probability))),
    meanMarketMape:byMarket,
    brier:{conditional:equalMarkets(cases,c=>(c.probability-c.attain)**2),
        historical:equalMarkets(cases,c=>(c.baseProbability-c.attain)**2),
        never:equalMarkets(cases,c=>c.attain)},
    game:Object.fromEntries(['unwind','wait','ambiguous'].map(regime=>{
        const sample=cases.filter(c=>c.regime===regime);
        return [regime,{count:sample.length,meanLossFromStart:sample.length?avg(sample,r=>r.maxLoss):null}];
    })),
    direct:{markets:[...new Set(directCases.map(c=>c.symbol))],windows:directCases.length,
        matchedErrors:directCases.length?Object.fromEntries(['direct','dynamics','noChange'].map(m=>[m,error(directCases,m)])):null},
    productionEligible:0,
};
const keys=Object.keys(cases[0]);
const csv=[keys,...cases.map(c=>keys.map(k=>c[k]))].map(row=>{
    for(const v of row)assert(typeof v==='string'?/^[.a-zA-Z0-9-]*$/.test(v):Number.isFinite(v));
    return row.join(',');
}).join('\n')+'\n';
const content={
    'cases.csv':csv,
    'forecasts.json':JSON.stringify({protocol:'ent-v2-shadow-1',design:'ca6cb52a618589ea101ff929a4d1baa19c93d067',
        sourceCapture:baseline.sources.combinedCapture.sha256,transactionCapture:direct.fingerprint,
        timing:'Reference cutoffs in UTC. Use the first published Git commit as the freeze time.',
        status:'unvalidated research only',forecasts},null,1)+'\n',
    'sources.json':JSON.stringify({decisions,direct,inventory})+'\n',
};
summary.hashes=Object.fromEntries(Object.entries(content).map(([k,v])=>[k,hash(v)]));
mkdirSync(dest);
for(const [name,body] of Object.entries(content))writeFileSync(join(dest,name),body,{flag:'wx'});
writeFileSync(join(dest,'summary.json'),JSON.stringify(summary,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(summary,null,2));
