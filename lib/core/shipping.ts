import {pairedErrors} from './paired-errors.ts';

export const shippingRoutes={
    suez:{name:'Suez Canal',portId:'chokepoint1'},
    cape:{name:'Cape of Good Hope',portId:'chokepoint7'},
    panama:{name:'Panama Canal',portId:'chokepoint2'},
    malacca:{name:'Strait of Malacca',portId:'chokepoint5'},
} as const;
export type ShippingRoute=keyof typeof shippingRoutes;
export const alternatePassage:Partial<Record<ShippingRoute,ShippingRoute>>={suez:'cape',cape:'suez'};
export const shippingHistoryDays=260*7;
const mean=(values:number[])=>values.reduce((a,b)=>a+b,0)/values.length;
function quantile(values:number[],p:number){
    const ordered=[...values].sort((a,b)=>a-b);
    return ordered[Math.floor(p*(ordered.length-1))];
}
type Projection={baseline:number;recent:number;candidate:number;active:boolean};
type Resolved=Projection&{end:number;actual:number;selected:number};

/** End indices are exclusive. Lag is calendar days between last observation and issue day. */
export function shippingEstimate(counts:number[],lag:number,otherRoute?:number[]){
    if(counts.length!==shippingHistoryDays||counts.some(x=>!Number.isSafeInteger(x)||x<0)||!Number.isInteger(lag)||lag<1||lag>21)
        throw Error('Shipping history or publication lag is outside the supported window.');
    if(otherRoute && (otherRoute.length!==counts.length || otherRoute.some(n=>!Number.isSafeInteger(n)||n<0)))
        throw Error('Invalid matched passage counts.');
    const peerTotals=[0];
    for(const count of otherRoute??[])peerTotals.push(peerTotals.at(-1)!+count);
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
    // Suez and the Cape can serve the same Europe–Asia journey. Opposite changes are observable;
    // aggregate vessel counts cannot identify which journeys actually diverted.
    function withAlternate(end:number,p:Projection) {
        const recent=(peerTotals[end]-peerTotals[end-28])/4;
        const baseline=(peerTotals[end]-peerTotals[end-91])/13;
        const opposite=(p.recent-p.baseline)*(recent-baseline)<0;
        return {recent,baseline,opposite,estimate:opposite?p.candidate:p.baseline};
    }
    const resolved:Resolved[]=[];
    const scored:{inside:boolean;error:number;baselineError:number;candidateError:number;recentError:number;peerGain:number|null}[]=[];
    for(let origin=52*7;origin<=counts.length;origin+=7){
        const p=project(origin);
        const prior=resolved.filter(r=>r.end<=origin);
        const training=prior.slice(-26);
        const methods=['baseline','recent','candidate'] as const;
        let selectedMethod:typeof methods[number]='baseline';
        if(training.length===26){
            let lowest=Infinity;
            for(const method of methods){
                const error=mean(training.map(r=>Math.abs(r[method]-r.actual)));
                if(error<lowest){lowest=error;selectedMethod=method;}
            }
        }
        const estimate=p[selectedMethod];
        const candidateWins=selectedMethod==='candidate';
        const calibration=prior.slice(-52);
        const errors=calibration.map(r=>r.actual-r.selected);
        const lower=errors.length===52?Math.max(0,Math.floor(estimate+quantile(errors,0.1))):null;
        const upper=errors.length===52?Math.max(0,Math.ceil(estimate+quantile(errors,0.9))):null;
        if(origin===counts.length){
            const last=scored.slice(-104);
            if(last.length!==104||lower===null||upper===null)throw Error('Insufficient shipping history.');
            const matchedGains=last.flatMap(row=>row.peerGain===null?[]:[row.peerGain]);
            const pairedRoute=otherRoute?{...withAlternate(origin,p),comparison:pairedErrors(matchedGains,13)}:null;
            return {estimate,lower,upper,pairedRoute,lastWeek:sum(origin-7,origin),baseline:p.baseline,recent:p.recent,
                selectedMethod,thresholdUsed:candidateWins&&p.active,candidateWon:candidateWins,thresholdCrossed:p.active,
                cases:last.length,hits:last.filter(r=>r.inside).length,mae:mean(last.map(r=>r.error)),
                baselineMae:mean(last.map(r=>r.baselineError)),candidateMae:mean(last.map(r=>r.candidateError)),recentMae:mean(last.map(r=>r.recentError)),
                thresholdComparison:pairedErrors(last.map(r=>r.recentError-r.candidateError),13)};
        }
        const end=origin+lag+7;
        if(end>counts.length)continue;
        const actual=sum(end-7,end);
        resolved.push({...p,actual,selected:estimate,end});
        if(lower!==null&&upper!==null)scored.push({inside:actual>=lower&&actual<=upper,error:Math.abs(actual-estimate),
            peerGain:otherRoute?Math.abs(actual-p.candidate)-Math.abs(actual-withAlternate(origin,p).estimate):null,
            baselineError:Math.abs(actual-p.baseline),recentError:Math.abs(actual-p.recent),candidateError:Math.abs(actual-p.candidate)});
    }
    throw Error('Missing final shipping forecast.');
}
