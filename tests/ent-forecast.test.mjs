import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY } from '../lib/core/trial.ts';
import { compactPanel, runCopperCheck, recordCopperCheck } from '../lib/core/copper-research.ts';
import { LENSES, HORIZON, prepareFeatures, alignLens, entState, contiguousTail, exchangeCandles, orderedSeries } from '../lib/core/forecast-evidence.ts';
import { modelFromEvidence, persistenceStep } from '../lib/core/ent-forecast.ts';
import { isForecast, isEnt } from '../lib/core/forecast-result.ts';
import {VERIFIED_MARKETS,isMarket} from '../lib/core/forecast-markets.ts';
import {listingMaturity,listingSession} from '../lib/core/listing-sessions.ts';
const t=Date.UTC(2023,0,1);
// Deterministic mathematical test data. Production fetches never use this fixture.
const prices=Array.from({length:1060},(_,i)=>{
    const close=50*Math.exp(.0012*i+.10*Math.sin(i/23)+.05*Math.sin(i/7)+.02*Math.sin(i));
    return {at:t+i*DAY,close,high:close*(1.04+.01*Math.sin(i/19)),low:close*.97,volume:60000*Math.exp(.5*Math.sin(i/19))};
});
const evidence=LENSES.map((lens,j)=>({lens,points:Array.from({length:1100},(_,i)=>({at:t+(i-35)*DAY,value:40+j+i*.002+Math.sin(i/(12+j)+j)*4+Math.sin(i/30)*2})),retrievedAt:t,requestUrl:lens.sourceUrl,fingerprint:'test-only'}));

test('listed holdouts cover exactly 15 exchange sessions and never bridge missing prices or unit breaks',()=>{
    const dates=Array.from({length:1600},(_,i)=>t+i*DAY).filter(at=>listingSession('US',at)).slice(0,1060);
    const panel=evidence.map((d,j)=>({...d,points:Array.from({length:1800},(_,i)=>({at:t+(i-35)*DAY,value:40+j+i*.002+Math.sin(i/(12+j)+j)*4}))}));
    const listed=prices.map((p,i)=>({...p,at:dates[i]}));
    const damaged=listed.map((p,i)=>i===625?{...p,close:p.close*10,high:p.high*10,low:p.low*10}:p).filter((_,i)=>i!==850);
    const result=modelFromEvidence(damaged,panel,'US');
    assert.ok(result.backtest.cases.length>=12);
    for(const c of result.backtest.cases){
        assert.equal(c.resolvesAt,listingMaturity('SPY',c.at));
        assert.ok([625,626,850].every(i=>!(c.at<dates[i]+DAY&&c.resolvesAt>=dates[i]+DAY)));
    }
    assert.equal(result.referenceAt,dates.at(-1)+DAY);
    assert.throws(()=>modelFromEvidence(damaged.slice(0,-2).concat(damaged.at(-1)),panel,'US'),/latest uninterrupted history/);
});

test('closed market IDs, candle gaps and price breaks do not pass as usable data',()=>{
    assert.ok(VERIFIED_MARKETS.size>=40 && [...VERIFIED_MARKETS].every(isMarket));
    assert.equal(isMarket('SOL'),true);
    for(const s of ['__proto__','BTC-USD','https://example.com','NEVER-A-MARKET'])assert.equal(isMarket(s),false);
    assert.equal(contiguousTail(prices.filter((_,i)=>i!==1053),t+1060*DAY).length,6);
    assert.throws(()=>exchangeCandles([[t/1000,4,3,4,3,12]],t,t+DAY),/Invalid completed/);
    for(const invalid of [true,[1],'0x1',null,'','Infinity']) {
        assert.throws(()=>exchangeCandles([[t/1000,.5,2,1,invalid,12]],t,t+DAY),/Invalid completed/);
    }
    assert.equal(exchangeCandles([[String(t/1000),'.5','2.0','1','1e0',12]],t,t+DAY)[0].close,1);
    assert.throws(()=>orderedSeries([{at:t,value:1},{at:t,value:2}]),/Conflicting/);
});

test('future evidence cannot change a historical input and duplicate/correlated rows do not add budgets',()=>{
    const fixture=evidence[0], times=prices.map(p=>p.at+DAY);
    const clean=alignLens(fixture,times);
    const injected={...fixture,points:fixture.points.map(p=>p.at>times[650]?{...p,value:p.value*3}:p)};
    assert.deepEqual(alignLens(injected,times).scores.slice(0,651),clean.scores.slice(0,651));
    assert.deepEqual(entState(.1,.2,.3,[.4],['risk']),entState(.1,.2,.3,[.4,.4],['risk','risk']));
    assert.throws(()=>modelFromEvidence(prices,evidence.slice(0,8)),/required evidence domains/);
    assert.throws(()=>modelFromEvidence(prices,[...evidence,evidence[0]]),/Duplicate/);
    assert.throws(()=>modelFromEvidence(prices,evidence.filter(d=>d.lens.id!=='GPRD')),/Joint forecast paused/);
    const last=prices.at(-1).at+DAY;
    const notCurrent=evidence.slice(0,9).map((d,i)=>i?d:{...d,points:d.points.filter(x=>x.at<last-40*DAY)});
    assert.throws(()=>modelFromEvidence(prices,notCurrent),/required evidence domains/);
});

test('ENT is numerical, causally aligned, and compared without changing shared inputs',()=>{
    const f=modelFromEvidence(prices,evidence);
    assert.equal(f.sources.length,17);
    assert.ok(f.lower<=f.estimate&&f.upper>=f.estimate);
    assert.equal(f.state.tau, f.state.support/(f.state.disruption+.05));
    assert.equal(f.state.resilience,f.state.tau/f.state.threshold);
    let k=0;for(let i=0;i<7;i++)k=persistenceStep(k,2,1);
    assert.ok(Math.abs(k-Math.tanh(1)/2)<1e-12);
    assert.equal(f.backtest.cases.length,35);
    assert.equal(f.fit.calibrationCount,20);
    assert.equal(f.fit.protocol,'rolling-origin');
    assert.equal(f.fit.thresholdMethod,'family-block-null-maxima');
    assert.ok(f.state.threshold>1 && f.backtest.cases.every(c=>c.threshold>1));
    assert.equal(f.fit.evidenceVintage,'retrieval-time');
    assert.equal(f.fit.evidencePanel,'eligible-at-issuance');
    assert.equal(f.fit.trainingThrough,f.referenceAt);
    assert.equal(f.fit.count,f.datasetDays-HORIZON);
    assert.equal(f.fit.firstEvaluationTrainingThrough,f.backtest.cases[0].at);
    assert.equal(f.fit.firstEvaluationTrainingCount,f.fit.count-HORIZON*f.backtest.cases.length);
    assert.equal(f.fit.calibrationFrom,f.referenceAt-HORIZON*DAY*f.fit.calibrationCount);
    assert.ok(f.backtest.cases.every(c=>c.trainingThrough===c.at&&c.calibrationFrom===c.at-f.fit.calibrationCount*HORIZON*DAY));
    assert.ok(f.backtest.cases.every((c,i,a)=>c.resolvesAt-c.at===HORIZON*DAY&&c.noChange.estimate===c.reference&&(!i||c.at>=a[i-1].resolvesAt)));
    assert.notEqual(f.comparison.standard.estimate,f.estimate);
    assert.ok(new Set(f.scenarios.map(s=>s.estimate)).size>1);
    // A historical case must reproduce an issuance from a tape stopped at that exact close.
    const past=f.backtest.cases.at(-3);
    const prefix=modelFromEvidence(prices.filter(q=>q.at+DAY<=past.at),evidence);
    assert.equal(prefix.referenceAt,past.at);
    assert.equal(prefix.state.threshold,past.threshold);
    for(const key of ['estimate','lower','upper'])assert.equal(prefix[key],past.ent[key]);
    assert.deepEqual(prefix.comparison.standard,past.standard);
    assert.deepEqual(prefix.comparison.noChange,past.noChange);
    const hits=f.backtest.cases.filter(c=>c.ent.lower<=c.actual&&c.actual<=c.ent.upper).length;
    assert.equal(f.confidence.coverageScore,Math.round(100*hits/f.backtest.cases.length));
    assert.equal(f.backtest.ent.rangeHits,hits);
    const split=f.fit.holdoutFrom+HORIZON*DAY;
    const future=prices.map(p=>p.at>=split?{...p,close:p.close*1.3,low:p.low*1.3,high:p.high*1.3}:p);
    const z=modelFromEvidence(future,evidence);
    // Later observations may change subsequent fits, never this earlier forecast or its range.
    assert.deepEqual(z.backtest.cases[0],f.backtest.cases[0]);
    assert.deepEqual(z.backtest.cases[1].ent,f.backtest.cases[1].ent);
    assert.deepEqual(z.backtest.cases[1].standard,f.backtest.cases[1].standard);
    assert.deepEqual(z.backtest.cases[1].noChange,f.backtest.cases[1].noChange);
    assert.notDeepEqual(z.fit.entResiduals,f.fit.entResiduals);
    for(const [key,residuals] of [['ent','entResiduals'],['standard','standardResiduals'],['noChange','baselineResiduals']]){
        for(const [j,c] of f.backtest.cases.slice(-f.fit.calibrationCount).entries()){
            const spot=prices.findIndex(q=>q.at+DAY===c.at);
            const squaredReturns=prices.slice(spot-29,spot+1).map((p,k)=>Math.min(1,Math.abs(Math.log(p.close/prices[spot-30+k].close)))**2);
            const scale=Math.max(.005,Math.sqrt(squaredReturns.reduce((a,b)=>a+b,0)/30))*Math.sqrt(HORIZON);
            assert.ok(Math.abs(f.fit[residuals][j]-Math.log(c.actual/c[key].estimate)/scale)<1e-8);
        }
    }
    assert.notEqual(z.estimate,f.estimate);
});

test('a frozen v5 panel retains the original twelve-period threshold, prices and held-out dates',()=>{
    // Values recorded from v5 with this deterministic price/evidence fixture.
    const fit=modelFromEvidence(prices,evidence,'daily',12);
    assert.equal(fit.backtest.rollingOrigins,undefined);
    assert.equal(fit.backtest.ent.count,36);
    assert.deepEqual([fit.backtest.cases[0].at,fit.backtest.cases[0].resolvesAt],[1726790400000,1727827200000]);
    for(const [actual,expected] of [[fit.estimate,192.3124638341451],[fit.lower,176.1995387688219],
        [fit.upper,209.229628707407],[fit.state.threshold,1.0304724993456784],[fit.state.persistence,-0.09288985516433182],
        [fit.backtest.ent.mape,5.631595166843225]])assert.ok(Math.abs(actual-expected)<1e-9);
});

test('old forecast records keep their original model identity',()=>{
    for(const model of ['ent-market-regimes-v1','ent-market-regimes-v2','ent-market-regimes-v3','ent-market-regimes-v4','ent-market-regimes-v5']){
        const record={id:'issued',model,estimate:100};
        assert.ok(isForecast(record));
        assert.ok(isEnt(record));
    }
});


test('paid sensitivity replays use the same frozen history, neutralize an entire family, and retain actual case counts',()=>{
    const prepared=prepareFeatures(prices,evidence,'daily');
    const receipt=modelFromEvidence(prices,evidence);
    const panel={receipt:{...receipt,days:HORIZON},rows:compactPanel(prepared.rows)};
    const full=runCopperCheck(panel,0),neutral=runCopperCheck(panel,1);
    assert.equal(full.family,null);
    assert.equal(neutral.family,receipt.sources[0].family);
    assert.equal(full.cases,receipt.backtest.ent.count);
    assert.equal(neutral.cases,full.cases);
    assert.ok(full.jointHits<=Math.min(full.rangeHits,full.toleranceHits));
    assert.notEqual(neutral.center,full.center);
    assert.deepEqual(runCopperCheck(JSON.parse(JSON.stringify(panel)),1),neutral);
    const again=runCopperCheck(panel,new Set(receipt.sources.map(s=>s.family)).size+1);
    assert.notEqual(again.threshold,full.threshold);
    assert.deepEqual(recordCopperCheck(recordCopperCheck([],full),again).map(g=>[g.family,g.runs,g.cases]),[[null,2,full.cases]]);
});

test('paid four-stage audit checks actual frozen rows, memory, perturbations and historical controls, and identifies the failed stage',async()=>{
    const {sha256}=await import('../lib/core/analysis.ts');
    const {auditCopperReading,auditCopperSources,lockCopperPanel}=await import('../lib/core/copper-audit.ts');
    const {modelFromPanel}=await import('../lib/core/ent-forecast.ts');
    const stamped=await Promise.all(evidence.map(async item=>({...item,fingerprint:await sha256(item.points)})));
    const prepared=prepareFeatures(prices,stamped);
    const fit=modelFromPanel(prepared),rows=compactPanel(prepared.rows);
    const base={...fit,id:'test',instrument:'BTC',days:HORIZON,issuedAt:fit.referenceAt+1000,maturesAt:fit.referenceAt+HORIZON*DAY,priceDays:prices.length,
        historyProvider:'Coinbase Exchange',historyUrl:'https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=86400',
        marketFingerprint:await sha256(prices),sourceChecks:fit.sources.map(s=>({id:s.id,used:true}))};
    const panel=async fields=>{const snapshot={...base,...fields};return {rows,receipt:{...snapshot,evidenceHash:await sha256(snapshot)}};};
    const original=await panel({}),lock=await lockCopperPanel(original);
    const windowFor=p=>({instrument:'BTC',referenceAt:base.referenceAt,maturesAt:base.maturesAt,startedAt:base.issuedAt+1000,sourceHash:p.receipt.evidenceHash});
    const w=windowFor(original);
    let groups=[];
    for(let i=0;i<=new Set(fit.sources.map(s=>s.family)).size;i++)groups=recordCopperCheck(groups,runCopperCheck(original,i));
    const audit=await auditCopperReading(original,lock,w,groups);
    assert.deepEqual(audit.stages.slice(0,3).map(s=>s.status),['pass','pass','pass']);
    assert.equal(audit.stages[3].metrics.heldOutCloses,fit.backtest.cases.length);
    assert.equal(audit.stages[3].metrics.matchedPriceErrorPct,fit.backtest.standard.mape);
    assert.equal(audit.stages[3].metrics.unchangedPriceErrorPct,fit.backtest.noChange.mape);
    assert.equal(audit.stages[3].metrics.lowestFullReplayJointHits,groups[0].lowJointHits);
    assert.equal(audit.lock.panelHash,await sha256(rows));
    const changed=structuredClone(original);changed.rows.at(-1)[4]+=.1;
    assert.equal((await auditCopperSources(changed,lock,w)).status,'abstain');
    const future=await panel({sources:fit.sources.map((s,i)=>i?s:{...s,latest:base.referenceAt+DAY})});
    assert.match((await auditCopperSources(future,await lockCopperPanel(future),windowFor(future))).detail,/release lags/);
    const state=await panel({state:{...base.state,persistence:base.state.persistence+.1}});
    const invalid=await auditCopperReading(state,await lockCopperPanel(state),windowFor(state),groups);
    assert.deepEqual(invalid.stages.map(s=>s.status),['pass','abstain','not-run','not-run']);
    const missing=await auditCopperReading(original,lock,w,groups.slice(1));
    assert.deepEqual(missing.stages.map(s=>s.status),['pass','pass','abstain','not-run']);
    const incomplete=await auditCopperReading(original,lock,w,groups.map(g=>g.family===null?{...g,lowJointHits:undefined}:g));
    assert.deepEqual(incomplete.stages.map(s=>s.status),['pass','pass','abstain','not-run']);
    const cases=structuredClone(base.backtest.cases);cases[0].trainingThrough=cases[0].resolvesAt;
    const lookahead=await panel({backtest:{...base.backtest,cases}});
    assert.match((await auditCopperReading(lookahead,await lockCopperPanel(lookahead),windowFor(lookahead),groups)).reason,/chronological/);
    const flags=structuredClone(base.backtest);
    flags.cases[0].above=!flags.cases[0].above;
    const misclassified=await panel({backtest:flags});
    assert.match((await auditCopperReading(misclassified,await lockCopperPanel(misclassified),windowFor(misclassified),groups)).reason,/chronological/);
    const errors=structuredClone(base.backtest);
    errors.rollingOrigins.noChangePointErrorPercent+=.1;
    const misreported=await panel({backtest:errors});
    assert.match((await auditCopperReading(misreported,await lockCopperPanel(misreported),windowFor(misreported),groups)).reason,/rolling historical/);
    const floor=await auditCopperReading(original,lock,w,groups.map(g=>g.family===null?{...g,lowJointHits:0}:g));
    assert.deepEqual(floor.stages.map(s=>s.status),['pass','pass','pass','abstain']);
});
