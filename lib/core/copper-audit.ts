import {sha256} from './analysis.ts';
import type {CopperPanel,CopperReading} from './copper-research.ts';
import {copperConfidence} from './copper-confidence.ts';
import {DEMO_FLOOR,researchEvidenceGate} from './demo-policy.ts';
import {HALF_LIFE,modelFromPanel} from './ent-forecast.ts';
import {entState,MIN_DOMAINS} from './forecast-evidence.ts';
import {outcomeVenue} from './forecast-outcome.ts';
import {DAY} from './trial.ts';

const stageNames=['sources','structure','stress','validation'] as const;
type Stage=typeof stageNames[number];
export type CopperAuditLock={version:1;sourceHash:string;panelHash:string};
export type CopperAuditStage={stage:Stage;status:'pass'|'abstain'|'not-run';detail:string;metrics?:Record<string,number>};
export type CopperAudit={version:1;status:'pass'|'abstain';lock:CopperAuditLock|null;reason:string;stages:CopperAuditStage[]};
type Window={instrument:string;referenceAt:number;maturesAt:number;startedAt:number;sourceHash:string|null};
const hashPattern=/^[a-f0-9]{64}$/;
const same=(a:number,b:number)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(a),Math.abs(b));
const allStages=(done:CopperAuditStage[])=>stageNames.map(stage=>done.find(item=>item.stage===stage)??{stage,status:'not-run' as const,detail:'No completed check was recorded.'});

export async function lockCopperPanel(panel:CopperPanel):Promise<CopperAuditLock>{
    return {version:1,sourceHash:panel.receipt.evidenceHash,panelHash:await sha256(panel.rows)};
}
export function abstainCopperAudit(reason:string,lock:CopperAuditLock|null=null,done:CopperAuditStage[]=[]):CopperAudit{
    return {version:1,status:'abstain',lock,reason,stages:allStages(done)};
}
function requireAudit(condition:unknown,message:string):asserts condition{
    if(!condition)throw Error(message);
}

// The source receipt hashes the retrieved input records. Its compact feature matrix has a separate
// digest, saved when the user accepts the quote. Neither digest establishes independent source truth.
export async function auditCopperSources(panel:CopperPanel,lock:CopperAuditLock,w:Window):Promise<CopperAuditStage>{
    const f=panel.receipt,stage='sources' as const;
    try{
        const {evidenceHash,...snapshot}=f;
        requireAudit(lock.version===1&&hashPattern.test(lock.sourceHash)&&lock.sourceHash===w.sourceHash&&evidenceHash===w.sourceHash&&
            await sha256(snapshot)===evidenceHash,'The frozen source receipt does not match the confirmed quote.');
        requireAudit(hashPattern.test(lock.panelHash)&&await sha256(panel.rows)===lock.panelHash,'The stored input matrix differs from the matrix locked at confirmation.');
        requireAudit(f.instrument===w.instrument&&f.referenceAt===w.referenceAt&&f.maturesAt===w.maturesAt&&f.referenceAt<=f.issuedAt&&
            f.issuedAt<=w.startedAt&&w.startedAt<f.maturesAt&&outcomeVenue(f)&&hashPattern.test(f.marketFingerprint),'The original market, venue, price fingerprint or dates could not be reconciled.');
        const used=new Set(f.sourceChecks.filter(check=>check.used).map(check=>check.id));
        const domains=new Set(f.sources.map(s=>s.domain)),families=new Set(f.sources.map(s=>s.family));
        requireAudit(domains.size+1>=MIN_DOMAINS&&used.size===f.sources.length&&new Set(f.sources.map(s=>s.id)).size===f.sources.length&&families.size>1&&f.sources.every(s=>used.has(s.id)&&hashPattern.test(s.fingerprint)&&
            Number.isInteger(s.count)&&s.count>0&&s.retrievedAt>0&&s.retrievedAt<=f.issuedAt&&s.latest>0&&s.lag>=0&&s.maxDelay>=0&&s.latest<=f.referenceAt-s.lag*DAY&&
            f.referenceAt-s.lag*DAY-s.latest<=s.maxDelay*DAY),'Source fingerprints, release lags, or the required breadth of dated inputs did not reconcile.');
        requireAudit(Number.isInteger(f.priceDays)&&f.priceDays>=panel.rows.length&&panel.rows.length===f.datasetDays&&panel.rows.at(-1)?.[0]===f.referenceAt&&panel.rows.at(-1)?.[2]===f.referencePrice&&
            panel.rows.every((row,i)=>row.length===7+f.sources.length&&row.every(Number.isFinite)&&row[2]>0&&row[3]>0&&
                Number.isInteger(row[1])&&(i===0||row[0]>panel.rows[i-1][0]&&row[1]>=panel.rows[i-1][1])),
            'The dated feature rows do not reproduce the frozen reference close and source columns.');
        const cross=f.priceCrossCheck;
        const corroboration=cross?' '+cross.source+' supplied '+cross.sessions+' comparison closes from '+cross.from+' through '+cross.through+'. The maximum absolute difference was $'+cross.maxDifferenceUsd.toFixed(4)+'. Both feeds report the same underlying exchange trades.':'';
        return {stage,status:'pass',detail:'The quote, venue, input hashes, observation dates and publication lags matched. Provider histories can contain later revisions.'+corroboration,
            metrics:{priceObservations:f.priceDays,alignedRows:panel.rows.length,domains:domains.size+1,externalFamilies:families.size,excludedSources:f.sourceChecks.filter(s=>!s.used).length}};
    }catch(e){return {stage,status:'abstain',detail:e instanceof Error?e.message:'The source check could not be completed.'};}
}

export async function auditCopperReading(panel:CopperPanel,lock:CopperAuditLock,w:Window,groups:CopperReading['groups']):Promise<CopperAudit>{
    const source=await auditCopperSources(panel,lock,w);
    if(source.status!=='pass')return abstainCopperAudit(source.detail,lock,[source]);
    const done:CopperAuditStage[]=[source],f=panel.receipt,families=f.sources.map(s=>s.family);
    let current:Stage='structure';
    try{
        const rows=panel.rows.map(([at,block,close,scale,trend,volume,stress,...scores])=>({
            at,block,close,scale,trend,stress,scores,x:[trend,volume,stress,...scores],...entState(trend,volume,stress,scores,families),
        }));
        const run=modelFromPanel({rows,used:f.sources,families,excluded:[]},undefined,f.days);
        requireAudit(f.fit.protocol==='rolling-origin'&&f.fit.thresholdMethod==='family-block-null-maxima'&&run.state.threshold>1&&
            (Object.keys(run.state) as (keyof typeof run.state)[]).every(k=>same(run.state[k],f.state[k]))&&
            same(run.estimate,f.estimate)&&same(run.lower,f.lower)&&same(run.upper,f.upper),'The fitted boundary, memory or frozen forecast could not be reproduced.');
        done.push({stage:current,status:'pass',detail:'Re-fitting the frozen rows reproduced the support/disruption ratio, calibrated threshold, decaying memory and original estimate.',
            metrics:{support:run.state.support,disruption:run.state.disruption,ratio:run.state.tau,threshold:run.state.threshold,memory:run.state.persistence,memoryHalfLifeObservations:HALF_LIFE}});
        current='stress';
        const expected=[null,...new Set(families)];
        requireAudit(groups.length===expected.length&&expected.every(family=>groups.some(g=>g.family===family&&Number.isInteger(g.runs)&&g.runs>=1&&
            g.cases===run.backtest.ent.count&&[g.lowHits,g.highHits,g.lowToleranceHits,g.lowJointHits].every(n=>Number.isInteger(n)&&n>=0&&n<=g.cases)&&
            g.lowHits<=g.highHits&&g.lowJointHits<=Math.min(g.lowHits,g.lowToleranceHits)&&g.lowCenter>0&&Number.isFinite(g.highCenter)&&g.highCenter>=g.lowCenter&&
            g.lowThreshold>1&&Number.isFinite(g.highThreshold)&&g.highThreshold>=g.lowThreshold)),
            'A full-data or family-neutralization replay was missing or inconsistent.');
        requireAudit(run.scenarios.length===f.scenarios.length&&run.scenarios.every((s,i)=>s.name===f.scenarios[i].name&&
            same(s.estimate,f.scenarios[i].estimate)&&same(s.lower,f.scenarios[i].lower)&&same(s.upper,f.scenarios[i].upper)),
            'The conditional shock scenarios did not reproduce their frozen results.');
        const alternatives=groups.filter(g=>g.family!==null),cascades=run.scenarios.filter(s=>s.name.includes(' → '));
        done.push({stage:current,status:'pass',detail:'Each external family was neutralized in turn. '+cascades.length+
            ' lagged transmission paths were available. These sensitivities do not establish causal direction or event probabilities.',
            metrics:{familiesNeutralized:alternatives.length,conditionalPaths:cascades.length,lowestPerturbedEstimate:Math.min(...alternatives.map(g=>g.lowCenter)),highestPerturbedEstimate:Math.max(...alternatives.map(g=>g.highCenter))}});
        current='validation';
        const strict=f.days===15;
        const cases=f.backtest.cases,index=new Map(rows.map((r,i)=>[r.at,i]));
        requireAudit(cases.length===run.backtest.cases.length&&cases.every((c,i)=>{
            const k=index.get(c.at),newCase=run.backtest.cases[i];
            return k!==undefined&&c.at===newCase.at&&c.resolvesAt===newCase.resolvesAt&&rows[k+f.days]?.at===c.resolvesAt&&
                c.trainingThrough===newCase.trainingThrough&&c.trainingThrough!==undefined&&c.trainingThrough<=c.at&&
                c.calibrationFrom===newCase.calibrationFrom&&c.calibrationFrom!==undefined&&c.calibrationFrom<c.at&&
                c.at<c.resolvesAt&&c.resolvesAt<=f.referenceAt&&(i===0||cases[i-1].resolvesAt<=c.at)&&
                (!strict||(c.threshold!==undefined&&newCase.threshold!==undefined&&same(c.threshold,newCase.threshold)&&
                    same(c.tau,newCase.tau)&&c.above===newCase.above&&c.continued===newCase.continued))&&
                same(c.actual,rows[k+f.days].close)&&same(c.reference,rows[k].close)&&
                (['ent','standard','noChange'] as const).every(method=>(['estimate','lower','upper'] as const).every(key=>same(c[method][key],newCase[method][key])));
        }),'Held-out closes, chronological separation or the two matched controls could not be reproduced.');
        requireAudit((['ent','standard','noChange'] as const).every(k=>(['mape','rangeHits','toleranceHits','intervalLoss','count'] as const)
            .every(metric=>same(f.backtest[k][metric],run.backtest[k][metric]))),'Published control or model scores differ from the chronological replay.');
        if(strict){
            const saved=f.backtest.rollingOrigins,replayed=run.backtest.rollingOrigins;
            requireAudit((['above','aboveContinued','below','belowContinued'] as const).every(key=>f.backtest[key]===run.backtest[key]),
                'The totals for the historical threshold states could not be reproduced.');
            requireAudit(saved&&replayed&&saved.count===replayed.count&&saved.jointHits===replayed.jointHits&&
                saved.firstOrigin===replayed.firstOrigin&&saved.lastOrigin===replayed.lastOrigin&&
                (['pointErrorPercent','matchedPointErrorPercent','noChangePointErrorPercent'] as const).every(key=>same(saved[key],replayed[key])),
                'The rolling historical study could not be reproduced.');
        }
        const g=researchEvidenceGate(run.backtest,strict),full=groups.find(group=>group.family===null)!;
        const metrics={heldOutCloses:g.cases,heldOutRangeHits:run.backtest.ent.rangeHits,heldOutToleranceHits:run.backtest.ent.toleranceHits,jointHits:g.jointHits,lowestFullReplayJointHits:full.lowJointHits,
            entPriceErrorPct:run.backtest.ent.mape,matchedPriceErrorPct:run.backtest.standard.mape,unchangedPriceErrorPct:run.backtest.noChange.mape};
        if(!g.eligible||(strict?!copperConfidence(full.lowJointHits,full.cases,run.backtest.rollingOrigins).eligible:100*full.lowJointHits<DEMO_FLOOR*full.cases)){
            const detail='The historical checks fell short of the required copper confidence.';
            return abstainCopperAudit(detail,lock,[...done,{stage:current,status:'abstain',detail,metrics}]);
        }
        const advantage=run.backtest.ent.mape<Math.min(run.backtest.standard.mape,run.backtest.noChange.mape);
        done.push({stage:current,status:'pass',detail:'The same nonoverlapping outcomes were scored against a regression without ENT features and the unchanged close. '+
            (advantage?'ENT had lower historical point error than both controls.':'At least one control matched or beat ENT on historical point error.')+
            ' Re-fitting these windows adds no new observed outcomes.',metrics});
        return {version:1,status:'pass',lock,reason:'All four checks completed on the confirmed inputs.',stages:done};
    }catch(e){
        const detail=e instanceof Error?e.message:'This research check could not be completed.';
        return abstainCopperAudit(detail,lock,[...done,{stage:current,status:'abstain',detail}]);
    }
}
