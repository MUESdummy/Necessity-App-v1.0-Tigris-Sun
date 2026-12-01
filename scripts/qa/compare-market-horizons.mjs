// Refit on checksummed public GET recordings, with no outbound requests or wallet.
// node scripts/qa/compare-market-horizons.mjs <dated recording directory> <ISO evaluation clock> [symbol...]
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks,stripTypeScriptTypes} from 'node:module';
import {fileURLToPath} from 'node:url';
import {publicReplay,context} from './isolated-runtime.mjs';
import {LISTED_MARKETS,VERIFIED_MARKETS} from '../../lib/core/forecast-markets.ts';
import {entState,HORIZON} from '../../lib/core/forecast-evidence.ts';
import {withinTwelvePercent} from '../../lib/core/forecast-outcome.ts';

const [folder,evaluationClock,...selected]=process.argv.slice(2);
const now=Date.parse(evaluationClock);
assert.ok(folder&&Number.isFinite(now),'Supply the recorded source directory and evaluation clock.');
const symbols=[...Object.keys(LISTED_MARKETS),...VERIFIED_MARKETS];
assert.ok(selected.every(id=>symbols.includes(id)));
const feeds=publicReplay(folder);
feeds.seal();

// Change only the horizon binding of an isolated copy of the production estimator.
// Its null blocks, training embargo, holdouts and calibration all use that binding.
const modelURL=new URL('../../lib/core/ent-forecast.ts',import.meta.url);
const experimentURL=modelURL.href+'?qa-horizon=15';
registerHooks({load(url,ctx,next){
    if(url!==experimentURL)return next(url,ctx);
    const source=readFileSync(fileURLToPath(modelURL),'utf8');
    assert.equal(source.split('import { HORIZON,').length,2);
    const variant=source.replace('import { HORIZON,','const HORIZON = 15;\nimport {');
    return {format:'module',source:stripTypeScriptTypes(variant,{mode:'transform'}),shortCircuit:true};
}});
const {gatherCopperPanel}=await import('../../lib/server/ent-trial.ts');
const baseline=await import(modelURL.href);
const variant=await import(experimentURL);
assert.equal(HORIZON,12);
function refit(panel,horizon,model){
    const used=panel.receipt.sources,families=used.map(s=>s.family);
    const rows=panel.rows.map(([at,block,close,scale,trend,volume,stress,...scores])=>({
        at,block,close,scale:scale*Math.sqrt(horizon/HORIZON),trend,stress,scores,x:[trend,volume,stress,...scores],
        ...entState(trend,volume,stress,scores,families),
    }));
    return model.modelFromPanel({rows,used,families,excluded:[]}).backtest.cases;
}
const mean=values=>values.reduce((sum,value)=>sum+value,0)/values.length;
const date=time=>new Date(time).toISOString().slice(0,10);
const caseResult=c=>({target:date(c.resolvesAt),actual:c.actual,estimate:c.ent.estimate,lower:c.ent.lower,upper:c.ent.upper});
function metrics(cases){
    return {
        pointErrorPercent:mean(cases.map(c=>100*Math.abs(c.ent.estimate-c.actual)/c.actual)),
        intervalScore:mean(cases.map(({ent,actual,reference})=>(ent.upper-ent.lower+10*Math.max(0,ent.lower-actual,actual-ent.upper))/reference)),
        jointCoveragePercent:mean(cases.map(({ent,actual})=>100*Number(ent.lower<=actual&&actual<=ent.upper&&withinTwelvePercent(ent.estimate,actual)))),
    };
}
const scored=[],withheld={};
for(const symbol of selected.length?selected:symbols){
    const outside=feeds.stats().attemptsOutsideRecording;
    let panel;
    try {panel=await context.run({now},()=>gatherCopperPanel(symbol));}
    catch(err){withheld[symbol]=String(err.message);continue;}
    if(feeds.stats().attemptsOutsideRecording!==outside){
        withheld[symbol]='The frozen recording did not cover all requests for this market.';continue;
    }
    const normal=refit(panel,HORIZON,baseline);
    assert.deepEqual(normal,panel.receipt.backtest.cases,'Baseline did not reproduce the original forecast for '+symbol);
    let longer;
    try{longer=refit(panel,15,variant);}
    catch(err){withheld[symbol]='15-period model: '+err.message;continue;}
    // Twelve- and fifteen-period windows have different outcomes. Compare only
    // forecasts made on the same date, using identical evidence then available.
    const normalByOrigin=new Map(normal.map(c=>[c.at,c]));
    const pairs=longer.filter(c=>normalByOrigin.has(c.at));
    if(!pairs.length){withheld[symbol]='No matched origins.';continue;}
    const original=pairs.map(c=>normalByOrigin.get(c.at));
    assert.ok(pairs.every((c,i)=>c.at===original[i].at&&c.resolvesAt>original[i].resolvesAt));
    scored.push({symbol,pairs:pairs.map((c,i)=>({origin:date(c.at),reference:c.reference,
        twelve:caseResult(original[i]),fifteen:caseResult(c)})),twelve:metrics(original),fifteen:metrics(pairs)});
}
assert.ok(scored.length,'No complete matching public panels could be scored.');
const results={evaluationClock,attempted:(selected.length||symbols.length),scored:scored.length,withheld,
    pairedOrigins:scored.reduce((n,row)=>n+row.pairs.length,0),distinctOriginDates:new Set(scored.flatMap(row=>row.pairs.map(p=>p.origin))).size};
for(const term of ['twelve','fifteen']){
    results[term]=Object.fromEntries(Object.keys(scored[0][term]).map(k=>[k,mean(scored.map(row=>row[term][k]))]));
}
results.markets=scored;
console.log(JSON.stringify(results));
