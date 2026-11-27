import {entState} from './forecast-evidence.ts';

export const economicIndicators = {
    prices: 'FP.CPI.TOTL.ZG',
    production: 'NY.GDP.MKTP.KD.ZG',
    currency: 'PA.NUS.FCRF',
} as const;

export type AnnualReading = {
    year:number; prices:number|null; production:number|null; currency:number|null; worldwide:number|null;
};
type State = {
    year:number; prices:number; production:number; worldwide:number; currencyChange:number|null;
    scores:number[]; ratio:number; inflationChange:number;
};
const sorted=(x:number[])=>[...x].sort((a,b)=>a-b);
function median(x:number[]){
    const a=sorted(x),m=Math.floor(a.length/2);
    return a.length%2?a[m]:(a[m-1]+a[m])/2;
}
const known=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n);
function normalize(current:number,history:number[],floor:number) {
    const center=median(history);
    const scale=Math.max(floor,1.4826*median(history.map(n=>Math.abs(n-center))));
    return Math.max(-3,Math.min(3,(current-center)/scale));
}
function features(rows:AnnualReading[],useCurrency:boolean):State[]{
    const observations=rows.map((r,i)=>{
        const p=rows[i-1];
        if(!p || r.year!==p.year+1 || !known(r.prices)||!known(p.prices)||
            !known(r.production)||!known(r.worldwide)||!known(p.worldwide))return null;
        const fx=known(r.currency)&&r.currency>0&&known(p.currency)&&p.currency>0?100*Math.log(r.currency/p.currency):null;
        if(useCurrency&&fx===null)return null;
        return {prices:r.prices,production:r.production,worldwide:r.worldwide,fx,year:r.year,
            values:[r.prices-p.prices,r.production,r.worldwide-p.worldwide,...(useCurrency?[fx!]:[])]};
    });
    const states:State[]=[];
    for(let i=5;i<observations.length;i++){
        const now=observations[i];
        const prior=observations.slice(i-5,i);
        if(!now||prior.some(v=>!v))continue;
        // Only preceding readings set the scale. Floors are percentage points or percent (FX).
        const scores=now.values.map((v,k)=>normalize(v,prior.map(x=>x!.values[k]),k===3?1:0.5));
        const state=entState(scores[0],scores[0],Math.abs(scores[0]),scores.slice(1),
            useCurrency?['production','world-prices','exchange']:['production','world-prices']);
        states.push({year:now.year,prices:now.prices,production:now.production,worldwide:now.worldwide,
            currencyChange:useCurrency?now.fx:null,scores,ratio:state.tau,inflationChange:now.values[0]});
    }
    return states;
}

type Model='structural'|'local'|'unchanged';
type Calls=Record<Model,number>;
type Case={year:number;actual:number;calls:Calls;estimate:number;error:number;inside:boolean|null};
function meanError(cases:Case[],model:Model) {
    return cases.reduce((a,c)=>a+Math.abs(c.actual-c.calls[model]),0)/cases.length;
}
function predict(current:State,older:State[],outcomes:Map<number,number>,horizon:number){
    const candidates=older.filter(s=>s.year+horizon<=current.year&&outcomes.has(s.year+horizon));
    if(candidates.length<6)return null;
    const threshold=sorted(candidates.map(s=>s.ratio))[Math.floor(.75*(candidates.length-1))];
    const change=(s:State)=>outcomes.get(s.year+horizon)!-s.prices;
    function nearest(structural:boolean) {
        const distance=(s:State)=>{
            const own=(Math.asinh(s.prices/5)-Math.asinh(current.prices/5))**2+
                (s.scores[0]-current.scores[0])**2;
            if(!structural)return own;
            const context=s.scores.slice(1).reduce((a,z,k)=>a+(z-current.scores[k+1])**2,0)/(s.scores.length-1);
            return own+context+Math.log(s.ratio/current.ratio)**2+Number((s.ratio>=threshold)!==(current.ratio>=threshold));
        };
        return candidates.map(s=>({s,d:distance(s)})).sort((a,b)=>a.d-b.d||b.s.year-a.s.year).slice(0,5).map(x=>x.s);
    }
    const peers=nearest(true),local=nearest(false);
    const calls:Calls={structural:current.prices+median(peers.map(change)),
        local:current.prices+median(local.map(change)),unchanged:current.prices};
    return {calls,threshold,matches:peers.map(s=>s.year)};
}

/** Latest-revision walk-forward replay. An origin can use only target years already resolved at it. */
export function economicOutlook(rows:AnnualReading[],issueYear:number) {
    if(!Number.isInteger(issueYear)||rows.some((r,i)=>!Number.isInteger(r.year)||r.year>=issueYear||
        (i>0&&r.year!==rows[i-1].year+1)))throw new Error('Annual history is not complete or correctly dated.');
    const outcomes=new Map(rows.filter(r=>known(r.prices)).map(r=>[r.year,r.prices!]));
    // Do not conceal a later published CPI reading behind lagging cross-domain evidence.
    const referenceYear=Math.max(...outcomes.keys());
    if(referenceYear<issueYear-2)throw new Error('The latest available consumer price reading is too old.');
    const horizon=issueYear+1-referenceYear;
    const withFX=features(rows,true);
    const states=features(rows,false);
    const last=states.at(-1);
    if(!last||last.year!==referenceYear)throw new Error('The latest price and economic readings do not cover the same year.');
    const cases:Case[]=[];
    let selected:Model='unchanged';
    for(const base of states){
        // Each replay makes its own currency choice from the history available at that origin.
        const eligibleFX=withFX.filter(s=>s.year<=base.year);
        const useCurrency=eligibleFX.length>=12 && eligibleFX.at(-1)?.year===base.year;
        const s=useCurrency?eligibleFX.at(-1)!:base;
        const fit=predict(s,useCurrency?eligibleFX:states,outcomes,horizon);
        if(!fit)continue;
        const earlier=cases.filter(c=>c.year<=s.year);
        const recent=earlier.slice(-12);
        selected='unchanged';
        if(recent.length>=6){
            for(const m of ['local','structural'] as const){
                if(meanError(recent,m)<meanError(recent,selected))selected=m;
            }
        }
        const estimate=fit.calls[selected];
        // Symmetric absolute-error interval with the finite-sample 80% rank; validity is checked in replay.
        const errors=sorted(earlier.slice(-15).map(c=>c.error));
        const radius=errors.length>=8?errors[Math.ceil(.8*(errors.length+1))-1]:null;
        if(s.year===referenceYear){
            if(radius===null)break;
            // Disjoint future windows for performance reporting. Neighbor years may still be dependent.
            const verified=cases.filter(c=>c.inside!==null && (referenceYear-c.year)%horizon===0);
            if(verified.length<6)break;
            const hits=verified.filter(c=>c.inside).length;
            const early=verified.slice(0,Math.floor(verified.length/2)),late=verified.slice(early.length);
            const share=(a:Case[])=>a.filter(c=>c.inside).length/a.length;
            const gap=Math.abs(share(early)-share(late));
            return {referenceYear,targetYear:issueYear+1,horizon,firstYear:rows.find(r=>known(r.prices))!.year,
                availableYears:outcomes.size,last:s,selected,estimate,lower:Math.max(-100,estimate-radius),upper:Math.max(-100,estimate+radius),
                calls:fit.calls,matches:fit.matches,threshold:fit.threshold,pointCases:earlier.length,
                cases:verified.length,hits,halfGap:gap,smallSample:verified.length<20,
                selectionErrors:Object.fromEntries((['unchanged','local','structural'] as const).map(k=>[k,meanError(recent,k)])) as Calls,
                selectedError:verified.reduce((sum,c)=>sum+c.error,0)/verified.length,
                baselineError:meanError(verified,'unchanged'),firstTest:verified[0].year,lastTest:verified.at(-1)!.year,
                replay:verified.map(c=>({target:c.year,actual:c.actual,estimate:c.estimate,inside:c.inside!,baseline:c.calls.unchanged})),
                usesCurrency:useCurrency};
        }
        const target=s.year+horizon,actual=outcomes.get(target);
        if(actual!==undefined)cases.push({year:target,actual,calls:fit.calls,estimate,error:Math.abs(actual-estimate),
            inside:radius===null?null:Math.abs(actual-estimate)<=radius});
    }
    throw new Error('Too few comparable years have resolved for a tested range.');
}
export type EconomicOutlook=ReturnType<typeof economicOutlook>;
