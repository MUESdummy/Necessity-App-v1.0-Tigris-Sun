// Refit on checksummed public GET recordings, with no outbound requests or wallet.
// node scripts/qa/compare-market-horizons.mjs <dated recording directory> <ISO evaluation clock> [--pairs=output.csv.gz] [symbol...]
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {publicReplay,context} from './isolated-runtime.mjs';
import {LISTED_MARKETS,VERIFIED_MARKETS} from '../../lib/core/forecast-markets.ts';
import {modelFromPanel} from '../../lib/core/ent-forecast.ts';
import {entState,HORIZON} from '../../lib/core/forecast-evidence.ts';
import {withinTwelvePercent} from '../../lib/core/forecast-outcome.ts';

const [folder,evaluationClock,...args]=process.argv.slice(2);
const pairsPath=args.find(arg=>arg.startsWith('--pairs='))?.slice(8);
const selected=args.filter(arg=>!arg.startsWith('--pairs='));
const csv=['market,origin_utc,reference,disjoint,target12_utc,observed12,ent12,lower12,upper12,matched12,target15_utc,observed15,ent15,lower15,upper15,matched15'];
const now=Date.parse(evaluationClock);
assert.ok(folder&&Number.isFinite(now),'Supply the recorded source directory and evaluation clock.');
const symbols=[...Object.keys(LISTED_MARKETS),...VERIFIED_MARKETS];
assert.ok(selected.every(id=>symbols.includes(id)));
const feeds=publicReplay(folder);
feeds.seal();

// Refit both registered horizons with identical source rows and the same origin.
const {gatherCopperPanel}=await import('../../lib/server/ent-trial.ts');
function refit(panel,horizon){
    const used=panel.receipt.sources,families=used.map(s=>s.family);
    const rows=panel.rows.map(([at,block,close,scale,trend,volume,stress,...scores])=>({
        at,block,close,scale:scale*Math.sqrt(horizon/HORIZON),trend,stress,scores,x:[trend,volume,stress,...scores],
        ...entState(trend,volume,stress,scores,families),
    }));
    const rolling=[];
    const {backtest}=modelFromPanel({rows,used,families,excluded:[]},undefined,horizon,c=>rolling.push(c));
    return {backtest,rolling:rolling.reverse()};
}
const mean=values=>values.reduce((sum,value)=>sum+value,0)/values.length;
const date=time=>new Date(time).toISOString().slice(0,10);
const caseResult=c=>({target:date(c.resolvesAt),actual:c.actual,estimate:c.ent.estimate,matchedEstimate:c.matchedEstimate,unchangedEstimate:c.reference,lower:c.ent.lower,upper:c.ent.upper});
function metrics(cases){
    return {
        pointErrorPercent:mean(cases.map(c=>100*Math.abs(c.ent.estimate-c.actual)/c.actual)),
        matchedPointErrorPercent:mean(cases.map(c=>100*Math.abs(c.matchedEstimate-c.actual)/c.actual)),
        unchangedPointErrorPercent:mean(cases.map(c=>100*Math.abs(c.reference-c.actual)/c.actual)),
        intervalScore:mean(cases.map(({ent,actual,reference})=>(ent.upper-ent.lower+10*Math.max(0,ent.lower-actual,actual-ent.upper))/reference)),
        jointCoveragePercent:mean(cases.map(({ent,actual})=>100*Number(ent.lower<=actual&&actual<=ent.upper&&withinTwelvePercent(ent.estimate,actual)))),
    };
}
const scored=[],withheld={};
const distinct={rolling:new Set(),disjoint:new Set()};
function summary(pairs) {
    return {count:pairs.length,firstOrigin:date(pairs[0].at),lastOrigin:date(pairs.at(-1).at),
        twelve:metrics(pairs.map(p=>p.twelve)),fifteen:metrics(pairs.map(p=>p.fifteen))};
}
for(const symbol of selected.length?selected:symbols){
    const outside=feeds.stats().attemptsOutsideRecording;
    let panel;
    try {panel=await context.run({now},()=>gatherCopperPanel(symbol));}
    catch(err){withheld[symbol]=String(err.message);continue;}
    if(feeds.stats().attemptsOutsideRecording!==outside){
        withheld[symbol]='The frozen recording did not cover all requests for this market.';continue;
    }
    assert.equal(panel.receipt.days,HORIZON);
    const longer=refit(panel,15);
    assert.deepEqual(longer.backtest.cases,panel.receipt.backtest.cases,'Production refit differs for '+symbol);
    assert.deepEqual(longer.backtest.rollingOrigins,panel.receipt.backtest.rollingOrigins);
    const normal=refit(panel,12);
    const byOrigin=new Map(normal.rolling.map(c=>[c.at,c]));
    const pairs=[];
    for(const fifteen of longer.rolling){
        const twelve=byOrigin.get(fifteen.at);
        if(!twelve)continue;
        assert.equal(twelve.reference,fifteen.reference);
        assert.ok(twelve.at<twelve.resolvesAt&&twelve.resolvesAt<fifteen.resolvesAt&&fifteen.resolvesAt<=panel.receipt.referenceAt);
        pairs.push({at:twelve.at,twelve,fifteen});
    }
    if(!pairs.length){withheld[symbol]='No matched origins.';continue;}
    // Deterministic thinning by date alone, starting at the earliest matched origin.
    const disjoint=[];
    for(const p of pairs){
        distinct.rolling.add(p.at);
        if(disjoint.length&&p.at<disjoint.at(-1).fifteen.resolvesAt)continue;
        disjoint.push(p);
        distinct.disjoint.add(p.at);
    }
    if(pairsPath){
        const kept=new Set(disjoint);
        for(const p of pairs){
            const values=[symbol,date(p.at),p.fifteen.reference,Number(kept.has(p))];
            for(const c of [p.twelve,p.fifteen])values.push(date(c.resolvesAt),c.actual,c.ent.estimate,c.ent.lower,c.ent.upper,c.matchedEstimate);
            csv.push(values.join(','));
        }
    }
    scored.push({symbol,venue:panel.receipt.historyProvider,tapeSha256:panel.receipt.marketFingerprint,
        rolling:summary(pairs),disjoint:summary(disjoint),disjointPairs:disjoint.map(p=>({origin:date(p.at),reference:p.fifteen.reference,
            twelve:caseResult(p.twelve),fifteen:caseResult(p.fifteen)}))});
}
assert.ok(scored.length,'No complete matching public panels could be scored.');
const results={evaluationClock,attempted:(selected.length||symbols.length),scored:scored.length,sources:feeds.publicSourceManifest(),withheld};
for(const sample of ['rolling','disjoint']){
    results[sample]={pairedOrigins:scored.reduce((n,row)=>n+row[sample].count,0),distinctOriginDates:distinct[sample].size};
    for(const term of ['twelve','fifteen']){
        const keys=Object.keys(scored[0][sample][term]);
        results[sample][term]=Object.fromEntries(keys.map(k=>[k,mean(scored.map(row=>row[sample][term][k]))]));
    }
}
if(pairsPath){
    const zipped=gzipSync(csv.join('\n')+'\n',{level:9});
    writeFileSync(pairsPath,zipped);
    results.csvSha256=createHash('sha256').update(zipped).digest('hex');
}
results.markets=scored;
console.log(JSON.stringify(results));
