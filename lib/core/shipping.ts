export const shippingRoutes={
    suez:{name:'Suez Canal',portId:'chokepoint1'},
    cape:{name:'Cape of Good Hope',portId:'chokepoint7'},
    panama:{name:'Panama Canal',portId:'chokepoint2'},
    malacca:{name:'Strait of Malacca',portId:'chokepoint5'},
} as const;
export type ShippingRoute=keyof typeof shippingRoutes;
export const shippingHistoryDays=260*7;
const mean=(values:number[])=>values.reduce((a,b)=>a+b,0)/values.length;
function quantile(values:number[],p:number){
    const ordered=[...values].sort((a,b)=>a-b);
    return ordered[Math.floor(p*(ordered.length-1))];
}
type Projection={baseline:number;recent:number;candidate:number;active:boolean};
type Resolved=Projection&{end:number;actual:number;selected:number};

/** End indices are exclusive. Lag is calendar days between last observation and issue day. */
export function shippingEstimate(counts:number[],lag:number){
    if(counts.length!==shippingHistoryDays||counts.some(x=>!Number.isSafeInteger(x)||x<0)||!Number.isInteger(lag)||lag<1||lag>21)
        throw Error('Shipping history or publication lag is outside the supported window.');
    const prefix=[0];
    for(const x of counts)prefix.push(prefix[prefix.length-1]+x);
    if(prefix[prefix.length-1]===0)throw Error('No recorded commercial traffic in the history.');
    const sum=(start:number,end:number)=>prefix[end]-prefix[start];
    const project=(end:number):Projection=>{
        const weeks=Array.from({length:52},(_,i)=>sum(end-(52-i)*7,end-(51-i)*7));
        const typical=quantile(weeks.slice(0,-4),0.5),baseline=mean(weeks.slice(-13)),recent=mean(weeks.slice(-4));
        const noise=quantile(weeks.slice(0,-4).map(v=>Math.abs(v-typical)),0.75);
        const sign=Math.sign(recent-typical);
        const consistent=weeks.slice(-4).filter(v=>Math.sign(v-typical)===sign).length>=3;
        const active=consistent&&Math.abs(recent-typical)>noise;
        return {baseline,recent,active,candidate:active?recent:baseline};
    };
    const resolved:Resolved[]=[];
    const scored:{inside:boolean;error:number;baselineError:number;candidateError:number}[]=[];
    for(let origin=52*7;origin<=counts.length;origin+=7){
        const p=project(origin);
        const prior=resolved.filter(r=>r.end<=origin);
        const training=prior.slice(-26);
        const candidateWins=training.length===26&&
            mean(training.map(r=>Math.abs(r.candidate-r.actual)))<mean(training.map(r=>Math.abs(r.baseline-r.actual)));
        const estimate=candidateWins?p.candidate:p.baseline;
        const calibration=prior.slice(-52);
        const errors=calibration.map(r=>r.actual-r.selected);
        const lower=errors.length===52?Math.max(0,Math.floor(estimate+quantile(errors,0.1))):null;
        const upper=errors.length===52?Math.max(0,Math.ceil(estimate+quantile(errors,0.9))):null;
        if(origin===counts.length){
            const last=scored.slice(-104);
            if(last.length!==104||lower===null||upper===null)throw Error('Insufficient shipping history.');
            return {estimate,lower,upper,lastWeek:sum(origin-7,origin),baseline:p.baseline,recent:p.recent,
                thresholdUsed:candidateWins&&p.active,candidateWon:candidateWins,thresholdCrossed:p.active,
                cases:last.length,hits:last.filter(r=>r.inside).length,mae:mean(last.map(r=>r.error)),
                baselineMae:mean(last.map(r=>r.baselineError)),candidateMae:mean(last.map(r=>r.candidateError))};
        }
        const end=origin+lag+7;
        if(end>counts.length)continue;
        const actual=sum(end-7,end);
        resolved.push({...p,actual,selected:estimate,end});
        if(lower!==null&&upper!==null)scored.push({inside:actual>=lower&&actual<=upper,error:Math.abs(actual-estimate),
            baselineError:Math.abs(actual-p.baseline),candidateError:Math.abs(actual-p.candidate)});
    }
    throw Error('Missing final shipping forecast.');
}
