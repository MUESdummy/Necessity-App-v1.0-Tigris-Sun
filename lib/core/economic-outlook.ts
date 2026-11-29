import {annualChannels,type AnnualChannel,type ExternalChannel,type IssuedEconomicModel} from './economic-evidence.ts';

export const economicIndicators = {prices:'FP.CPI.TOTL.ZG',production:'NY.GDP.MKTP.KD.ZG',currency:'PA.NUS.FCRF'} as const;
export type AnnualReading = {
    year:number;prices:number|null;production:number|null;currency:number|null;worldwide:number|null;
} & Partial<Record<ExternalChannel,number|null>>;
type State={
    year:number;prices:number;production:number;worldwide:number;inflationChange:number;currencyChange:number|null;
    scores:number[];optional:Partial<Record<AnnualChannel,number>>;
};
const channels=Object.keys(annualChannels) as AnnualChannel[];
const models=['unchanged','local','signals','structural'] as const;
type Model=IssuedEconomicModel;
type Calls=Record<Model|'core',number>;
type Case={year:number;actual:number;calls:Calls;estimate:number;error:number;inside:boolean|null;inputs:AnnualChannel[]};
const sorted=(x:number[])=>[...x].sort((a,b)=>a-b);
const mean=(x:number[])=>x.reduce((s,n)=>s+n,0)/x.length;
function median(xs:number[]){const x=sorted(xs);return (x[Math.floor((x.length-1)/2)]+x[Math.floor(x.length/2)])/2;}
const known=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n);
function normalize(x:number,history:number[],floor:number){
    const center=median(history), scale=Math.max(floor,1.4826*median(history.map(n=>Math.abs(n-center))));
    return Math.max(-3,Math.min(3,(x-center)/scale));
}
function features(rows:AnnualReading[]):State[]{
    const observations=rows.map((r,i)=>{
        const p=rows[i-1];
        if(!p||!known(r.prices)||!known(p.prices)||!known(r.production)||!known(r.worldwide)||!known(p.worldwide))return null;
        const optional:Partial<Record<AnnualChannel,number>>={};
        for(const key of channels){
            const now=r[key],before=p[key];
            if(!known(now)||!known(before))continue;
            if(key==='rates')optional[key]=now-before;
            else if(key==='gpr'&&now>=0&&before>=0)optional[key]=100*Math.log((now+.01)/(before+.01));
            else if(now>0&&before>0)optional[key]=100*Math.log(now/before);
        }
        return {r,values:[r.prices-p.prices,r.production,r.worldwide-p.worldwide],optional};
    });
    const states:State[]=[];
    for(let i=5;i<observations.length;i++){
        const now=observations[i],prior=observations.slice(i-5,i);
        if(!now||prior.some(o=>o===null))continue;
        const optional:State['optional']={};
        for(const k of channels){
            const values=prior.map(o=>o!.optional[k]),x=now.optional[k];
            if(known(x)&&values.every(known))
                optional[k]=annualChannels[k].sign*normalize(x,values,annualChannels[k].floor);
        }
        states.push({year:now.r.year,prices:now.r.prices!,production:now.r.production!,worldwide:now.r.worldwide!,
            inflationChange:now.values[0],currencyChange:now.optional.currency??null,
            scores:now.values.map((x,j)=>normalize(x,prior.map(o=>o!.values[j]),0.5)),optional});
    }
    return states;
}
function pressure(values:number[]){
    const avg=mean(values);
    const support=.2+mean(values.map(z=>Math.max(0,z)/3));
    const disagreement=Math.sqrt(mean(values.map(z=>(z-avg)**2)))/3;
    const disruption=.2+mean(values.map(z=>Math.max(0,-z)/3))+.25*disagreement+.25*Math.abs(values[0])/3;
    return {support,disruption,ratio:support/(disruption+.05)};
}
// Independent draws of each family's historical two-year block break cross-family alignment
// but preserve each family's within-block ordering. Gaps cannot be sampled across.
function nullThreshold(history:{year:number;values:number[]}[]){
    let seed=0x45434f4e;
    const draw=(n:number)=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return Math.floor(seed/4294967296*n);};
    const starts=history.map((r,i)=>history[i+1]?.year===r.year+1?i:-1).filter(i=>i>=0);
    const length=starts.length?2:1;
    if(!starts.length)starts.push(...history.map((_,i)=>i));
    const maxima=Array.from({length:64},()=>{
        const offsets=history[0].values.map(()=>starts[draw(starts.length)]);
        let max=0;
        for(let j=0;j<length;j++)max=Math.max(max,pressure(offsets.map((offset,k)=>history[offset+j].values[k])).ratio);
        return max;
    });
    return Math.max(1+1e-6,sorted(maxima)[Math.ceil(.95*maxima.length)-1]);
}
const persistenceDecay=2**(-1/2);
function predict(current:State,states:State[],outcomes:Map<number,number>,horizon:number){
    const matured=states.filter(s=>s.year+horizon<=current.year&&outcomes.has(s.year+horizon));
    if(matured.length<6)return null;
    // Predeclared order. A channel must have a current signal and eight common matured analogues.
    const inputs:AnnualChannel[]=[];
    let candidates=matured;
    for(const k of channels){
        if(!known(current.optional[k]))continue;
        const eligible=candidates.filter(s=>known(s.optional[k]));
        if(eligible.length>=8){inputs.push(k);candidates=eligible;}
    }
    // Newspaper attention has no predeclared inflation direction. It enters similarity only.
    const directional=inputs.filter(k=>k!=='gpr');
    const vector=(s:State)=>[...s.scores,...directional.map(k=>s.optional[k]!)];
    const threshold=nullThreshold(candidates.map(s=>({year:s.year,values:vector(s)})));
    let previous=-Infinity,memory=0;
    const dynamics=new Map<number,{ratio:number;memory:number;support:number;disruption:number}>();
    for(const s of states){
        if(s.year>current.year)break;
        if(!inputs.every(k=>known(s.optional[k])))continue;
        const p=pressure(vector(s));
        if(s.year!==previous+1)memory=0;
        memory=persistenceDecay*memory+(1-persistenceDecay)*Math.tanh(p.ratio-threshold);
        dynamics.set(s.year,{...p,memory});previous=s.year;
    }
    const now=dynamics.get(current.year)!;
    const own=(s:State)=>(Math.asinh(s.prices/5)-Math.asinh(current.prices/5))**2+(s.scores[0]-current.scores[0])**2;
    const other=(s:State,optional:AnnualChannel[])=>{
        const diffs=[s.scores[1]-current.scores[1],s.scores[2]-current.scores[2],...optional.map(k=>s.optional[k]!-current.optional[k]!)];
        return own(s)+mean(diffs.map(d=>d*d));
    };
    function nearest(pool:State[],distance:(s:State)=>number){
        const neighbors=pool.map(s=>({s,d:distance(s)})).sort((a,b)=>a.d-b.d||b.s.year-a.s.year).slice(0,5);
        const change=median(neighbors.map(({s})=>outcomes.get(s.year+horizon)!-s.prices));
        return {call:Math.max(-100,current.prices+change),years:neighbors.map(({s})=>s.year)};
    }
    const core=inputs.filter(k=>k==='currency');
    const local=nearest(matured,own),basic=nearest(candidates,s=>other(s,core)),signals=nearest(candidates,s=>other(s,inputs));
    const ent=nearest(candidates,s=>{
        const past=dynamics.get(s.year)!;
        return other(s,inputs)+Math.log(past.ratio/now.ratio)**2+(past.memory-now.memory)**2+
            Number((past.ratio>=threshold)!==(now.ratio>=threshold));
    });
    return {calls:{unchanged:current.prices,local:local.call,core:basic.call,signals:signals.call,structural:ent.call},
        matches:ent.years,threshold,inputs,candidateYears:candidates.length,now};
}
function errorFor(cases:Case[],model:keyof Calls){return mean(cases.map(c=>Math.abs(c.actual-c.calls[model])));}

/** Pseudo-out-of-sample replay on revised annual records. Outcomes must mature by the origin year. */
export function economicOutlook(rows:AnnualReading[],issueYear:number) {
    if(!Number.isInteger(issueYear)||rows.some((r,i)=>!Number.isInteger(r.year)||r.year>=issueYear||
        (i>0&&r.year!==rows[i-1].year+1)))throw Error('Annual history is not complete or correctly dated.');
    const outcomes=new Map(rows.filter(r=>known(r.prices)).map(r=>[r.year,r.prices!]));
    const referenceYear=Math.max(...outcomes.keys());
    if(referenceYear<issueYear-2)throw Error('The latest available consumer price reading is too old.');
    const horizon=issueYear+1-referenceYear, states=features(rows);
    if(states.at(-1)?.year!==referenceYear)throw Error('The latest price and economic readings do not cover the same year.');
    const cases:Case[]=[];
    for(const s of states){
        const fit=predict(s,states,outcomes,horizon);
        if(!fit)continue;
        const earlier=cases.filter(c=>c.year<=s.year),recent=earlier.slice(-12);
        let selected:Model='unchanged';
        if(recent.length>=6)for(const m of models)if(errorFor(recent,m)<errorFor(recent,selected))selected=m;
        const estimate=fit.calls[selected],errors=sorted(earlier.slice(-15).map(c=>c.error));
        const radius=errors.length>=8?errors[Math.ceil(.8*(errors.length+1))-1]:null;
        if(s.year===referenceYear){
            if(radius===null)break;
            const verified=earlier.filter(c=>c.inside!==null&&(referenceYear-c.year)%horizon===0);
            if(verified.length<6)break;
            const early=verified.slice(0,Math.floor(verified.length/2)),late=verified.slice(early.length);
            const share=(xs:Case[])=>xs.filter(c=>c.inside).length/xs.length;
            const errorsFor=(folds:Case[])=>Object.fromEntries((['core',...models] as const).map(k=>[k,errorFor(folds,k)])) as Calls;
            // Compare the same input configuration as today's on the same held-out dates and candidate pool.
            const matched=verified.filter(c=>c.inputs.join()===fit.inputs.join());
            return {version:2,referenceYear,targetYear:issueYear+1,horizon,firstYear:rows.find(r=>known(r.prices))!.year,
                availableYears:outcomes.size,last:{...s,...fit.now},selected,estimate,lower:Math.max(-100,estimate-radius),upper:estimate+radius,
                calls:fit.calls,matches:fit.matches,threshold:fit.threshold,pointCases:earlier.length,cases:verified.length,
                hits:verified.filter(c=>c.inside).length,halfGap:Math.abs(share(early)-share(late)),smallSample:verified.length<20,
                selectionErrors:errorsFor(recent),selectionCount:recent.length,benchmarkErrors:errorsFor(verified),
                selectedError:mean(verified.map(c=>c.error)),baselineError:errorFor(verified,'unchanged'),
                paired:matched.length?{count:matched.length,first:matched[0].year,last:matched.at(-1)!.year,errors:errorsFor(matched)}:null,
                firstTest:verified[0].year,lastTest:verified.at(-1)!.year,inputs:fit.inputs,candidateYears:fit.candidateYears,
                replay:verified.map(c=>({target:c.year,origin:c.year-horizon,actual:c.actual,estimate:c.estimate,inside:c.inside!,
                    baseline:c.calls.unchanged,calls:c.calls,inputs:c.inputs})),usesCurrency:fit.inputs.includes('currency')};
        }
        const target=s.year+horizon,actual=outcomes.get(target);
        if(actual!==undefined)cases.push({year:target,actual,calls:fit.calls,estimate,error:Math.abs(actual-estimate),
            inside:radius===null?null:Math.abs(actual-estimate)<=radius,inputs:fit.inputs});
    }
    throw Error('Too few comparable years have resolved for a tested range.');
}
export type EconomicOutlook=ReturnType<typeof economicOutlook>;
