import type {PriceCrossCheck} from './nasdaq-close-check.ts';
import type { CopperReading } from './copper-research.ts';
import { HORIZON, MIN_CONTIGUOUS_FEATURES, mean, clip, entState, prepareFeatures, type DailyFeatures, type LensData, type MarketDay, type UsedLens } from './forecast-evidence.ts';
import { withinTwelvePercent } from './forecast-outcome.ts';
import type { Market } from './forecast-markets.ts';

import type { ContextResearch } from './market-context.ts';
import type { ENT_BUNDLE } from './ent-bundle.ts';
import { transmissionPath } from './transmission.ts';
import { priceDiagnostics } from './forecast-diagnostics.ts';
import type { ForecastEvidenceReview } from './financial-evidence-review.ts';
export const ENT_MODEL = 'ent-market-regimes-v5';
export const V4_ENT_MODEL = 'ent-market-regimes-v4';
export const V3_ENT_MODEL = 'ent-market-regimes-v3';
export const PREVIOUS_ENT_MODEL = 'ent-market-regimes-v2';
export const LEGACY_ENT_MODEL = 'ent-market-regimes-v1';
export const THEORY_REVISION = 'e6d7128b1e8c47c95eeff7fe2a193973ae41b3c7';
export const MAX_SPLIT_CASES = 36;
export const RANGE_TARGET = 80;
export const TRAIN_MIN = 120;
export const MIN_ALIGNED = MIN_CONTIGUOUS_FEATURES;
export const HALF_LIFE = 7;
export const RIDGE_PENALTY = .18;
export type DevResult = { estimate: number; lower: number; upper: number };
export type Score = { mape: number; toleranceHits: number; rangeHits: number; intervalLoss: number; count: number };
export type ModelCase = { at: number; resolvesAt: number; actual: number; reference: number; ent: DevResult; standard: DevResult; noChange: DevResult; tau: number; above: boolean; continued: boolean; threshold?: number; trainingThrough?: number; calibrationFrom?: number };
export type SourceCheck = { id: string; domain: string; used: boolean; provider: string; reason?: string };
export type EntForecast = DevResult & {
    copperResearch?: CopperReading;
    publicConsensus?: import('./public-consensus.ts').PublicConsensus;
    evidenceReview?: ForecastEvidenceReview;
    theoryBundle?: typeof ENT_BUNDLE;
    id: string; liquidity?: {medianDailyNotionalUSD:number;minimumUSD:number;sessions:number;provider:string}; research?: ContextResearch; horizonUnit?: 'calendar days'|'trading sessions'; model: typeof ENT_MODEL | typeof V4_ENT_MODEL | typeof V3_ENT_MODEL | typeof PREVIOUS_ENT_MODEL | typeof LEGACY_ENT_MODEL; theoryRevision: string; instrument: Market; days: 12;
    issuedAt: number; maturesAt: number; referenceAt: number; referencePrice: number; changePercent: number;
    source: string; historyUrl: string; historyRequests: string[]; historyProvider: string; priceCrossCheck?:PriceCrossCheck; supplementalSessions?: number; evidenceHash: string; marketFingerprint: string;
    priceDays: number; datasetDays: number; sourceChecks: SourceCheck[]; sources: UsedLens[];
    dataTimeMs: number; computeTimeMs: number;
    state: { support: number; disruption: number; tau: number; threshold: number; resilience: number; persistence: number };
    fit: { protocol?: 'rolling-origin'; thresholdMethod?: 'training-state-75th-percentile'|'family-block-null-maxima'; evidenceVintage?: 'retrieval-time'; evidencePanel?: 'eligible-at-issuance'; firstEvaluationTrainingCount?: number; firstEvaluationTrainingThrough?: number; count: number; calibrationCount: number; trainingThrough: number; calibrationFrom: number; holdoutFrom: number; entResiduals: number[]; standardResiduals: number[]; baselineResiduals: number[] };
    backtest: { ent: Score; standard: Score; noChange: Score; cases: ModelCase[]; diagnostics?: ReturnType<typeof priceDiagnostics>; above: number; aboveContinued: number; below: number; belowContinued: number };
    confidence: { coverageScore: number; toleranceScore: number; status: 'limited' | 'no-added-skill'; target: 80 };
    comparison: { standard: DevResult; noChange: DevResult };
    scenarios: Array<DevResult & { name: string; assumption: string }>;
};

function quantile(values: number[], p: number) {
    const sorted=[...values].sort((a,b)=>a-b), k=(sorted.length-1)*p, i=Math.floor(k);
    return sorted[i]+(sorted[Math.min(i+1,sorted.length-1)]-sorted[i])*(k-i);
}
/** Independently sample a contiguous 12-observation block for each family. This preserves
 * within-family dependence and local persistence while breaking cross-family timing. */
export function nullThreshold(training:DailyFeatures[], families:string[], seed=0x4e454e54){
    const startsInHistory=training.flatMap((r,i)=>r.block===training[i+HORIZON-1]?.block&&i+HORIZON<=training.length?[i]:[]);
    if(!startsInHistory.length)throw new Error('Too few observations for the comparative simulations.');
    const unique=[...new Set(families)], groupIndex=families.map(f=>unique.indexOf(f));
    const pick=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return startsInHistory[Math.floor(seed/4294967296*startsInHistory.length)];};
    const maxima=[];
    for(let run=0;run<64;run++){
        const spotStart=pick(),starts=unique.map(pick);
        let maximum=0;
        for(let t=0;t<HORIZON;t++){
            const spot=training[spotStart+t];
            const scores=groupIndex.map((group,k)=>training[starts[group]+t].scores[k]);
            maximum=Math.max(maximum,entState(spot.trend,spot.x[1],spot.stress,scores,families).tau);
        }
        maxima.push(maximum);
    }
    return Math.max(1+Number.EPSILON,quantile(maxima,.95));
}
function solve(a: number[][], b: number[]) {
    const n=b.length;
    for(let j=0;j<n;j++){
        let pivot=j;
        for(let i=j+1;i<n;i++)if(Math.abs(a[i][j])>Math.abs(a[pivot][j]))pivot=i;
        [a[j],a[pivot]]=[a[pivot],a[j]];[b[j],b[pivot]]=[b[pivot],b[j]];
        if(!(Math.abs(a[j][j])>1e-9))throw new Error('Forecast coefficient fit is singular.');
        for(let i=j+1;i<n;i++){
            const r=a[i][j]/a[j][j];
            for(let k=j;k<n;k++)a[i][k]-=r*a[j][k];
            b[i]-=r*b[j];
        }
    }
    const x=Array.from({length:n},()=>0);
    for(let i=n-1;i>=0;i--){let v=b[i];for(let j=i+1;j<n;j++)v-=a[i][j]*x[j];x[i]=v/a[i][i];}
    return x;
}
function ridge(x: number[][], y: number[]) {
    const n=x.length,p=x[0].length;
    const avg=Array<number>(p).fill(0), sd=Array<number>(p).fill(0);
    for(const row of x)for(let j=0;j<p;j++)avg[j]+=row[j];
    for(let j=0;j<p;j++)avg[j]/=n;
    for(const row of x)for(let j=0;j<p;j++)sd[j]+=(row[j]-avg[j])**2;
    for(let j=0;j<p;j++)sd[j]=Math.max(.10,Math.sqrt(sd[j]/n));
    const center=(r:number[])=>r.map((v,j)=>clip((v-avg[j])/sd[j],5));
    const target=mean(y), z=x.map(center), zAvg=Array<number>(p).fill(0);
    for(const row of z)for(let j=0;j<p;j++)zAvg[j]+=row[j];
    for(let j=0;j<p;j++)zAvg[j]/=n;
    const a=Array.from({length:p},()=>Array<number>(p).fill(0)), b=Array<number>(p).fill(0);
    for(let k=0;k<n;k++){
        const row=z[k], response=y[k]-target;
        for(let j=0;j<p;j++)row[j]-=zAvg[j];
        for(let i=0;i<p;i++){
            b[i]+=row[i]*response;
            // The covariance matrix is symmetric; each repeated rolling fit needs only one triangle.
            for(let j=0;j<=i;j++)a[i][j]+=row[i]*row[j];
        }
    }
    for(let i=0;i<p;i++){
        b[i]/=n;
        for(let j=0;j<=i;j++)a[i][j]=a[j][i]=a[i][j]/n;
        a[i][i]+=RIDGE_PENALTY;
    }
    const coeff=solve(a,b);
    return (r:number[])=>clip(target+center(r).reduce((acc,v,j)=>acc+(v-zAvg[j])*coeff[j],0),6);
}
const decay = Math.exp(-Math.log(2)/HALF_LIFE);
/** Exact daily step of dK/dt=-lambda*K + lambda*tanh(tau-tau_c). */
export const persistenceStep = (previous:number, tau:number, threshold:number) => decay*previous+(1-decay)*Math.tanh(tau-threshold);
function entInputs(row: DailyFeatures, threshold: number, memory: number) {
    return [...row.x, Math.log(row.tau/threshold), Math.max(0,Math.log(row.tau/threshold)), memory*row.trend];
}
function priceRange(row: DailyFeatures, loc: number, residuals: number[]): DevResult {
    const errorLow=quantile(residuals,.10),errorHigh=quantile(residuals,.90);
    const exp=(s:number)=>row.close*Math.exp(s*row.scale);
    const estimate=exp(loc), lower=exp(loc+Math.min(errorLow,0)),upper=exp(loc+Math.max(errorHigh,0));
    if(![estimate,lower,upper].every(x=>Number.isFinite(x)&&x>0)||!(upper>lower))throw new Error('The evaluated price range is degenerate.');
    return {estimate,lower,upper};
}
function score(cases: ModelCase[], key: 'ent'|'standard'|'noChange'): Score {
    const n=cases.length;
    return { count:n,
        mape:100*mean(cases.map(c=>Math.abs(c.actual-c[key].estimate)/c.actual)),
        toleranceHits:cases.filter(c=>withinTwelvePercent(c[key].estimate,c.actual)).length,
        rangeHits:cases.filter(c=>c.actual>=c[key].lower&&c.actual<=c[key].upper).length,
        intervalLoss:mean(cases.map(c=>{
            const {lower,upper}=c[key];
            return (upper-lower+10*(Math.max(0,lower-c.actual)+Math.max(0,c.actual-upper)))/c.reference;
        })),
    };
}

export function modelFromEvidence(prices: MarketDay[], evidence: LensData[], sessions: import('./forecast-evidence.ts').MarketCalendar='daily') {
    return modelFromPanel(prepareFeatures(prices,evidence,sessions));
}

export function modelFromPanel({rows,used,families,excluded}: Pick<ReturnType<typeof prepareFeatures>,'rows'|'used'|'families'|'excluded'>, seed?:number) {
    const calibrationCount=20;
    const minimumStates=TRAIN_MIN+HORIZON+HORIZON*(calibrationCount+12);
    if(rows.length<minimumStates)throw new Error(`Only ${rows.length} usable historical observations. At least ${minimumStates} are needed for separate fitting, calibration and evaluation.`);
    const end=rows.length-1;
    const validLabel=(i:number)=>i+HORIZON<rows.length&&rows[i].block===rows[i+HORIZON].block;
    const counts=[0];
    for(let i=0;i<rows.length;i++)counts.push(counts[i]+Number(validLabel(i)));
    const origins:number[]=[];
    for(let i=end-HORIZON;i>=HORIZON&&origins.length<MAX_SPLIT_CASES+calibrationCount;){
        if(counts[i-HORIZON+1]<TRAIN_MIN)break;
        if(validLabel(i)){origins.push(i);i-=HORIZON;}else{i--;}
    }
    origins.reverse();
    if(origins.length<calibrationCount+12)throw new Error('Too few separate, fully observed forecast windows after checks for missing prices.');
    const firstTest=origins[calibrationCount];
    const goal=(i:number)=>Math.log(rows[i+HORIZON].close/rows[i].close)/rows[i].scale;
    const allLabels=rows.slice(0,-HORIZON).map((_,i)=>validLabel(i)?clip(goal(i),8):null);

    // At an origin's closing timestamp only labels whose target close has arrived can enter either fit.
    function fitAt(origin:number) {
        const trainingEnd=origin-HORIZON+1, training=rows.slice(0,trainingEnd).filter((_,i)=>validLabel(i));
        const trainingCount=training.length;
        const threshold=nullThreshold(training,families,seed);
        const labels=allLabels.slice(0,trainingEnd).filter((x):x is number=>x!==null);
        let memory=0,block=rows[0].block;
        const entTraining:number[][]=[];
        for(let i=0;i<origin;i++){
            const row=rows[i];
            if(block!==row.block){memory=0;block=row.block;}
            memory=persistenceStep(memory,row.tau,threshold);
            if(i<trainingEnd&&validLabel(i))entTraining.push(entInputs(row,threshold,memory));
        }
        const entFit=ridge(entTraining,labels), stdFit=ridge(training.map(r=>r.x),labels);
        if(block!==rows[origin].block)memory=0;
        const previousMemory=memory, row=rows[origin];
        memory=persistenceStep(previousMemory,row.tau,threshold);
        return {entFit,threshold,memory,previousMemory,trainingCount,
            entLocation:entFit(entInputs(row,threshold,memory)), standardLocation:stdFit(row.x)};
    }
    type Residual = {at:number; ent:number; standard:number; baseline:number};
    const residuals:Residual[]=[], cases:ModelCase[]=[];
    function calibration() {
        const prior=residuals.slice(-calibrationCount);
        return {calibrationFrom:prior[0].at,entResiduals:prior.map(r=>r.ent),
            standardResiduals:prior.map(r=>r.standard),baselineResiduals:prior.map(r=>r.baseline)};
    }
    function estimates(row:DailyFeatures, fit:ReturnType<typeof fitAt>, prior:ReturnType<typeof calibration>){
        return {ent:priceRange(row,fit.entLocation,prior.entResiduals),
            standard:priceRange(row,fit.standardLocation,prior.standardResiduals),
            noChange:priceRange(row,0,prior.baselineResiduals)};
    }
    for(const i of origins){
        const row=rows[i], fit=fitAt(i);
        if(i>=firstTest){
            const target=rows[i+HORIZON], prior=calibration();
            const trendSign=i>=14&&row.block===rows[i-14].block?Math.sign(Math.log(row.close/rows[i-14].close)):0;
            cases.push({at:row.at,resolvesAt:target.at,actual:target.close,reference:row.close,
                trainingThrough:row.at,calibrationFrom:prior.calibrationFrom,threshold:fit.threshold,
                tau:row.tau,above:row.tau>=fit.threshold,
                continued:trendSign!==0&&Math.sign(Math.log(target.close/row.close))===trendSign,
                ...estimates(row,fit,prior)});
        }
        // This outcome first enters interval calibration at the next (nonoverlapping) origin.
        const realized=goal(i);
        residuals.push({at:row.at,ent:realized-fit.entLocation,standard:realized-fit.standardLocation,baseline:realized});
    }
    const latest=rows[end], liveFit=fitAt(end), prior=calibration();
    const {threshold,entFit,memory,previousMemory}=liveFit, current=estimates(latest,liveFit,prior);
    const backtest={ ent:score(cases,'ent'),standard:score(cases,'standard'),noChange:score(cases,'noChange'),cases,diagnostics:priceDiagnostics(cases),
        above:cases.filter(c=>c.above).length,aboveContinued:cases.filter(c=>c.above&&c.continued).length,
        below:cases.filter(c=>!c.above).length,belowContinued:cases.filter(c=>!c.above&&c.continued).length };
    const confidence={ coverageScore:Math.round(100*backtest.ent.rangeHits/cases.length),toleranceScore:Math.round(100*backtest.ent.toleranceHits/cases.length),
        status:backtest.ent.mape<Math.min(backtest.standard.mape,backtest.noChange.mape)&&backtest.ent.intervalLoss<Math.min(backtest.standard.intervalLoss,backtest.noChange.intervalLoss)?'limited' as const:'no-added-skill' as const, target:RANGE_TARGET as 80 };
    function perturb(name:string,assumption:string, alteredFamily: string[], amount:number, spotStress:number){
        const scores=latest.scores.map((s,i)=>alteredFamily.includes(families[i])?clip(s-amount):s);
        const stress=clip(latest.stress+spotStress), state=entState(latest.trend,latest.x[1],stress,scores,families);
        const row={...latest,...state,scores,stress,x:[latest.trend,latest.x[1],stress,...scores]};
        const prolonged=persistenceStep(previousMemory,row.tau,threshold);
        return {name,assumption,...priceRange(row,entFit(entInputs(row,threshold,prolonged)),prior.entResiduals)};
    }
    const cascades=[
        ['geopolitics','energy','risk'],
        ['rates','dollar','risk'],
        ['households','risk','rates'],
    ].flatMap(path=>{
        const cascade=transmissionPath(rows,families,path);
        if(!cascade)return [];
        const scores=latest.scores.map((v,i)=>{
            const index=path.indexOf(families[i]);
            return index<0?v:clip(v+cascade.changes[index]);
        });
        const state=entState(latest.trend,latest.x[1],latest.stress,scores,families);
        const row={...latest,...state,scores,x:[...latest.x.slice(0,3),...scores]};
        const k=persistenceStep(previousMemory,row.tau,threshold);
        return [{name:path.join(' → '),assumption:'A one-unit adverse shock to '+path[0]+
            ' propagates via historical one-step associations. Family score shifts: '+
            cascade.changes.map(v=>v.toFixed(3)).join(', ')+'. Estimated from '+cascade.observations+
            ' lagged changes. Conditional sensitivity; causal direction and event likelihood are unverified.',
            ...priceRange(row,entFit(entInputs(row,threshold,k)),prior.entResiduals)}];
    });
    return { ...current.ent, referenceAt:latest.at,referencePrice:latest.close,changePercent:100*(current.ent.estimate/latest.close-1),
        datasetDays:rows.length, sources:used, excluded, comparison:{standard:current.standard,noChange:current.noChange},backtest,confidence,
        state:{support:latest.support,disruption:latest.disruption,tau:latest.tau,threshold,resilience:latest.tau/threshold,persistence:memory},
        fit:{protocol:'rolling-origin' as const,thresholdMethod:'family-block-null-maxima' as const,
            evidenceVintage:'retrieval-time' as const,evidencePanel:'eligible-at-issuance' as const,count:liveFit.trainingCount,trainingThrough:latest.at,
            firstEvaluationTrainingCount:counts[firstTest-HORIZON+1],firstEvaluationTrainingThrough:rows[firstTest].at,
            holdoutFrom:rows[firstTest].at,calibrationCount,...prior},
        scenarios:[
            {name:'Observed inputs',assumption:'The fitted model at the recorded cutoff.',...current.ent},
            perturb('Risk shock','Equity/credit/volatility scores one standardized unit weaker, with higher spot stress.', ['risk'],1,1),
            perturb('Funding shock','Rates, dollar and stablecoin scores one standardized unit weaker.', ['rates','dollar','crypto-liquidity'],1,0),
            perturb('Combined shock','Both sets of evidence weaken together, with higher spot stress.', ['risk','rates','dollar','crypto-liquidity'],1,1),
            ...cascades,
        ] };
}
