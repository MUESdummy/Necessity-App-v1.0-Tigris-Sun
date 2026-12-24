import type { CopperPanel } from './copper-research.ts';
import { MAX_SPLIT_CASES, type EntForecast, type ModelCase } from './ent-forecast.ts';
import { entState } from './forecast-evidence.ts';
import { withinTwelvePercent } from './forecast-outcome.ts';

// Describe resolved non-overlapping windows only. Each case keeps the threshold
// fitted at that origin. Never apply the current threshold to historical labels.
function compare(rows:ModelCase[]) {
    if(!rows.length)return null;
    const error=(k:'ent'|'standard'|'noChange')=>100*rows.reduce((sum,c)=>sum+Math.abs(c[k].estimate-c.actual)/c.actual,0)/rows.length;
    const jointHits=rows.filter(c=>c.actual>=c.ent.lower&&c.actual<=c.ent.upper&&withinTwelvePercent(c.ent.estimate,c.actual)).length;
    return {count:rows.length,jointHits,ent:error('ent'),standard:error('standard'),noChange:error('noChange')};
}

// Following the Panama sensitivity analysis, omit each pair from scoring only.
// The overlapping subsets are neither additional forecasts nor independent tests.
type PointCase={actual:number}&Record<'ent'|'standard'|'noChange',{estimate:number}>;
export function omitTwoWindows(rows:PointCase[]) {
    const n=rows.length;
    if(n<3||n>MAX_SPLIT_CASES)return null;
    function relativeTo(control:'standard'|'noChange') {
        const gains=rows.map(c=>100*((Math.abs(c[control].estimate-c.actual)-Math.abs(c.ent.estimate-c.actual))/c.actual));
        let minGain=Infinity,maxGain=-Infinity,strictWins=0;
        for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
            const raw=gains.reduce((sum,x,k)=>i===k||j===k?sum:sum+x,0)/(n-2);
            const gain=Math.abs(raw)<1e-10?0:raw;
            minGain=Math.min(minGain,gain);
            maxGain=Math.max(maxGain,gain);
            if(gain>0)strictWins++;
        }
        return {minGain,maxGain,strictWins};
    }
    return {pairs:n*(n-1)/2,standard:relativeTo('standard'),noChange:relativeTo('noChange')};
}

export function resolvedEvidence(f:Pick<EntForecast,'backtest'|'state'|'referenceAt'>) {
    const rows=f.backtest?.cases, state=f.state;
    if(!rows?.length || rows.length>MAX_SPLIT_CASES || !Number.isSafeInteger(f.referenceAt) || !state || !Number.isFinite(state.tau) ||
        state.tau<=0 || !Number.isFinite(state.threshold) || state.threshold<=1)return;
    if(rows.some((c,i)=>!Number.isSafeInteger(c.at)||!Number.isSafeInteger(c.resolvesAt)||
        c.at>=c.resolvesAt||c.resolvesAt>f.referenceAt||(i>0&&c.at<rows[i-1].resolvesAt)||
        c.trainingThrough==null||!Number.isSafeInteger(c.trainingThrough)||c.trainingThrough>c.at||
        c.calibrationFrom==null||!Number.isSafeInteger(c.calibrationFrom)||c.calibrationFrom>=c.at||
        c.reference!==c.noChange?.estimate||
        ![c.actual,c.ent?.estimate,c.ent?.lower,c.ent?.upper,c.standard?.estimate,c.noChange?.estimate,c.tau].every(n=>Number.isFinite(n)&&n>0)||
        c.ent.lower>c.ent.estimate||c.ent.upper<c.ent.estimate||
        c.threshold==null||!Number.isFinite(c.threshold)||c.threshold<=1||c.above!==(c.tau>=c.threshold)))return;
    const above=state.tau>=state.threshold;
    const all=compare(rows)!;
    if(![all.ent,all.standard,all.noChange].every(Number.isFinite))return;
    return {above,all,same:compare(rows.filter(c=>c.above===above)),other:compare(rows.filter(c=>c.above!==above)),
        omitTwo:omitTwoWindows(rows)};
}

// These are conditional diagnostics at the reference close. Hold the fitted
// boundary, family membership, stress and weights fixed. Neutral ≠ missing.
// No projected price, coefficients, private snapshot or token is returned.
export function reviewThreshold({rows,receipt:f}:CopperPanel) {
    const evidence=resolvedEvidence(f);
    if(!evidence||!rows?.length||!f.sources?.length)return;
    const families=f.sources.map(s=>s.family);
    if(families.some(id=>!id||id==='spot'))return;
    const {above}=evidence;
    const latest=rows.at(-1)!;
    const valid=(r:number[])=>r.length===7+families.length&&r.every(Number.isFinite);
    if(!valid(latest)||latest[0]!==f.referenceAt)return;
    const tau=(r:number[],removed:string[]=[])=>entState(r[4],r[5],r[6],
        r.slice(7).map((x,i)=>removed.includes(families[i])?0:x),families).tau;
    const boundary=f.state.threshold, ratio=tau(latest);
    if(Math.abs(ratio-f.state.tau)>1e-9)return;
    let run=1, transition=false;
    for(let i=rows.length-2;i>=0&&rows[i][1]===latest[1];i--){
        if(!valid(rows[i])||rows[i][0]>=rows[i+1][0])return;
        if((tau(rows[i])>=boundary)!==above){transition=true;break;}
        run++;
    }
    const groups=[...new Set(families)];
    function perturb(removed:string[]){
        const changed=tau(latest,removed);
        return {groups:removed,delta:changed-ratio,flips:(changed>=boundary)!==above};
    }
    const singles=groups.map(id=>perturb([id]));
    const pairs=groups.flatMap((id,i)=>groups.slice(i+1).map(other=>perturb([id,other])));
    const largest=[...singles].sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta))[0];
    return {...evidence,ratio,boundary,run,transition,series:families.length,groups:groups.length,
        largest,singleFlips:singles.filter(s=>s.flips).length,pairFlips:pairs.filter(s=>s.flips).length,pairs:pairs.length};
}

export type ThresholdReview = NonNullable<ReturnType<typeof reviewThreshold>>;
