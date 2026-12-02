import {pairedErrors} from './paired-errors.ts';

export type EventDomain = 'politics' | 'geophysics';

export const eventTargets = {
    'epa-proposals': {domain:'politics', title:'US environmental rules · EPA', unit:'notices about proposed rules', context:'Utilities and manufacturers may have to plan for new requirements. A proposal can change or be withdrawn before it becomes law.'},
    'faa-proposals': {domain:'politics', title:'US aviation rules · FAA', unit:'notices about proposed rules', context:'A proposed rule may prompt airlines to review maintenance or training plans. The number of notices alone does not establish their cost.'},
    'world-m55': {domain:'geophysics', title:'Worldwide · magnitude 5.5 and above', unit:'earthquakes', context:'Damage depends on where shaking reaches people and infrastructure. A worldwide count cannot locate the next event.'},
    'japan-m50': {domain:'geophysics', title:'Japan and nearby waters · magnitude 5 and above', unit:'earthquakes', context:'A coastal event can affect ports and factories, depending on depth, distance and local exposure. The count cannot determine when or where shaking will occur.'},
    'chile-m50': {domain:'geophysics', title:'Chile and nearby waters · magnitude 5 and above', unit:'earthquakes', context:'Shaking near ports or mines could interrupt shipments. The count does not establish that any facility will be affected.'},
    'indonesia-m50': {domain:'geophysics', title:'Indonesian region · magnitude 5 and above', unit:'earthquakes', context:'Offshore events can affect coastal infrastructure depending on depth, location and local conditions. Counts do not predict tsunamis.'},
} as const;
export type EventTarget = keyof typeof eventTargets;
export const EVENT_DAY = 86_400_000;
const TRAIN = 52, SELECTION = 26, CALIBRATION = 26, TEST = 208;
export const EVENT_DAYS = (TRAIN + SELECTION + CALIBRATION + TEST + 2) * 7 + 1;

function quantile(values: readonly number[], fraction: number) {
    const sorted = [...values].sort((a,b)=>a-b);
    return sorted[Math.floor((sorted.length-1)*fraction)];
}
const mean = (v: readonly number[]) => v.reduce((sum,x)=>sum+x,0)/v.length;

/** One final UTC observation day is unknown when a seven-day forecast is issued. */
export function eventEstimate(counts: readonly number[]) {
    if (counts.length !== EVENT_DAYS || counts.some(x=>!Number.isSafeInteger(x) || x<0)) throw new Error('Invalid daily count series.');
    const prefix=[0];
    for (const count of counts) prefix.push(prefix[prefix.length-1]+count);
    const sum=(start:number,end:number)=>prefix[end]-prefix[start];
    if (prefix.at(-1)!<12 || sum(counts.length-90,counts.length)===0) throw new Error('Too few recent observations for this target.');
    function shift(end:number) {
        const recent=sum(end-28,end)/4, background=sum(end-26*7,end-28)/22;
        const noise=mean(Array.from({length:22},(_,k)=>Math.abs(sum(end-(5+k)*7,end-(4+k)*7)-background)));
        return Math.abs(recent-background)/(1+noise);
    }
    function forecast(end:number) {
        const baseline=sum(end-TRAIN*7,end)/TRAIN, recent=sum(end-28,end)/4;
        const strength=shift(end);
        const threshold=quantile(Array.from({length:26},(_,k)=>shift(end-(k+1)*7)),.75);
        const weeks=Array.from({length:4},(_,k)=>sum(end-(k+1)*7,end-k*7));
        const consistent=weeks.filter(x=>Math.sign(x-baseline)===Math.sign(recent-baseline)).length>=3;
        const active=consistent && strength>threshold;
        const ungated=(recent+baseline)/2;
        return {baseline,recent,strength,threshold,active,ungated,candidate:active?ungated:baseline};
    }
    type Trial = ReturnType<typeof forecast> & {end:number;targetEnd:number;actual:number;selectedError?:number};
    const trials:Trial[]=[];
    const evaluation:{firstDay:number;lastDay:number;absolute:number;baseline:number;candidate:number;ungated:number;previous:number;inside:boolean}[]=[];
    const select=(x:ReturnType<typeof forecast>,prior:Trial[])=>{
        const scored=prior.slice(-SELECTION);
        const methods=['baseline','ungated','candidate'] as const;
        let selectedMethod:typeof methods[number]='baseline';
        if(scored.length===SELECTION){
            let lowest=Infinity;
            for(const method of methods){
                const error=mean(scored.map(t=>Math.abs(t.actual-t[method])));
                if(error<lowest){lowest=error;selectedMethod=method;}
            }
        }
        return {point:x[selectedMethod],selectedMethod,useCandidate:selectedMethod==='candidate'};
    };
    function interval(point:number,prior:Trial[]) {
        const residuals=prior.filter(t=>t.selectedError!==undefined).slice(-CALIBRATION).map(t=>t.selectedError!);
        if (residuals.length<CALIBRATION) return null;
        return {lower:Math.max(0,Math.floor(point+quantile(residuals,.1))),upper:Math.max(0,Math.ceil(point+quantile(residuals,.9)))};
    }
    for(let end=TRAIN*7;end+8<=counts.length;end+=7) {
        const actual=sum(end+1,end+8), feature=forecast(end);
        const trial:Trial={...feature,end,targetEnd:end+8,actual};
        const past=trials.filter(t=>t.targetEnd<=end);
        if(past.length>=SELECTION){
            const {point}=select(feature,past);
            trial.selectedError=actual-point;
            const range=interval(point,past);
            if(range)evaluation.push({firstDay:end+1,lastDay:end+7,absolute:Math.abs(actual-point),baseline:Math.abs(actual-feature.baseline),
                candidate:Math.abs(actual-feature.candidate),ungated:Math.abs(actual-feature.ungated),previous:Math.abs(actual-sum(end-7,end)),inside:actual>=range.lower&&actual<=range.upper});
        }
        trials.push(trial);
    }
    const evaluated=evaluation.slice(-TEST), end=counts.length, features=forecast(end);
    const {point,useCandidate,selectedMethod}=select(features,trials), range=interval(point,trials);
    if(evaluated.length!==TEST || !range)throw new Error('Insufficient resolved history.');
    return {estimate:point,observed:prefix[end],lastWeek:sum(end-7,end),...range,cases:evaluated.length,
        firstScoredDay:evaluated[0].firstDay,lastScoredDay:evaluated[evaluated.length-1].lastDay,
        mae:mean(evaluated.map(t=>t.absolute)),previousWeekMae:mean(evaluated.map(t=>t.previous)),
        baselineMae:mean(evaluated.map(t=>t.baseline)),candidateMae:mean(evaluated.map(t=>t.candidate)),
        ungatedMae:mean(evaluated.map(t=>t.ungated)),thresholdComparison:pairedErrors(evaluated.map(t=>t.ungated-t.candidate),13),
        hits:evaluated.filter(t=>t.inside).length,selectedMethod,useCandidate,...features};
}

export type EventResult = ReturnType<typeof eventEstimate> & {
    target:EventTarget; issuedAt:string; targetStart:string; targetEnd:string;
    observedStart:string; observedEnd:string; latestEvent:string; source:string; sourceUrl:string; sourceUrls?:string[];
};
