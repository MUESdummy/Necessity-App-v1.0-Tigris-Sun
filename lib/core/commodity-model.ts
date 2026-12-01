import { entState, mean } from './forecast-evidence.ts';
import { ENT_BUNDLE } from './ent-bundle.ts';

export const commodityTargets={
    gold:{basis:'Average of daily spot rates since June 2025. Earlier observations use the London afternoon fixing.',label:'Gold',series:'Gold',unit:'USD/troy oz',sourceUnit:'($/troy oz)',family:'precious metals'},
    silver:{basis:'London afternoon fixing for 99.9% refined silver.',label:'Silver',series:'Silver',unit:'USD/troy oz',sourceUnit:'($/troy oz)',family:'precious metals'},
    copper:{basis:'LME grade A copper settlement benchmark for cathodes and wire bars.',label:'Copper',series:'Copper',unit:'USD/metric ton',sourceUnit:'($/mt)',family:'industrial metals'},
    platinum:{basis:'Average daily spot rates for 99.95% platinum since June 2025; earlier London fixings have a different basis.',label:'Platinum',series:'Platinum',unit:'USD/troy oz',sourceUnit:'($/troy oz)',family:'precious metals'},
    brent:{basis:'UK Brent crude oil benchmark (38° API).',label:'Brent crude oil',series:'Crude oil, Brent',unit:'USD/barrel',sourceUnit:'($/bbl)',family:'energy'},
    gas:{basis:'US Henry Hub, Louisiana spot natural gas benchmark.',label:'US natural gas · Henry Hub',series:'Natural gas, US',unit:'USD/MMBtu',sourceUnit:'($/mmbtu)',family:'energy'},
    wheat:{basis:'US No. 2 hard red winter Gulf export price; the grade changed in 2020.',label:'US hard red winter wheat',series:'Wheat, US HRW',unit:'USD/metric ton',sourceUnit:'($/mt)',family:'grains'},
    maize:{basis:'US No. 2 yellow maize, free on board at US Gulf ports.',label:'US maize',series:'Maize',unit:'USD/metric ton',sourceUnit:'($/mt)',family:'grains'},
} as const;
export type Commodity=keyof typeof commodityTargets;
export const commodityIds=Object.keys(commodityTargets) as Commodity[];
export function isCommodity(x:unknown):x is Commodity{return typeof x==='string'&&Object.hasOwn(commodityTargets,x);}
export type MonthRow={month:number;values:Record<Commodity,number>};
export function monthKey(now:number){const dt=new Date(now);return dt.getUTCFullYear()*12+dt.getUTCMonth();}
export function monthLabel(key:number){return Math.floor(key/12)+'-'+String(key%12+1).padStart(2,'0');}
const originCount=36,window=120,neighbors=12,calibration=24;
/** The target is always the next full calendar month. A publication may be one release behind. */
export function commodityLeadMonths(referenceMonth:number,now:number):2|3|null {
    const lead=monthKey(now)+1-referenceMonth;
    return lead===2||lead===3?lead:null;
}
type ForecastCase={origin:string;target:string;estimate:number;actual:number;reference:number;conventional:number;lower:number;upper:number};
const quantile=(x:number[],p:number)=>{const a=[...x].sort((u,v)=>u-v);const k=(a.length-1)*p;return a[Math.floor(k)]+(k%1)*(a[Math.ceil(k)]-a[Math.floor(k)]);};

export function prepareCommodityHistory(rows:MonthRow[],id:Commodity,now:number,minRows:number){
    if(rows.length<minRows)throw new Error('At least '+minRows+' consecutive observations are required for calibration and testing.');
    if(rows.some((r,i)=>!Number.isInteger(r.month)||(i>0&&r.month!==rows[i-1].month+1)||commodityIds.some(k=>!Number.isFinite(r.values[k])||r.values[k]<=0)))throw new Error('Cross-market monthly price history is incomplete.');
    const end=rows.length-1,last=rows[end];
    const horizon=commodityLeadMonths(last.month,now);
    if(!horizon)throw new Error('Neither of the two prior completed months has a verified benchmark.');
    const lead:number=horizon;
    const history=rows.map((r,i)=>Object.fromEntries(commodityIds.map(k=>[k,i?Math.log(r.values[k]/rows[i-1].values[k]):0])) as Record<Commodity,number>);
    const peers=commodityIds.filter(k=>k!==id),families=peers.map(k=>commodityTargets[k].family);
    const states=rows.map((r,i)=>{
        if(i<25)return null;
        const scores=Object.fromEntries(commodityIds.map(k=>{
            const prior=history.slice(i-24,i).map(x=>x[k]),avg=mean(prior),sd=Math.sqrt(mean(prior.map(v=>(v-avg)**2)));
            return [k,Math.max(-3,Math.min(3,(history[i][k]-avg)/Math.max(.01,sd)))];
        })) as Record<Commodity,number>;
        const momentum=Math.log(r.values[id]/rows[i-3].values[id]);
        const vol=Math.sqrt(mean(history.slice(i-5,i+1).map(h=>h[id]**2)));
        // For monthly benchmarks neither OHLC nor volume exists. Apply the ENT family
        // operator only to measured signed price changes; no proxy for physical liquidity.
        const state=entState(scores[id],scores[id],Math.abs(scores[id]),peers.map(k=>scores[k]),families);
        return {scores,state,base:[scores[id],momentum/Math.max(.03,vol*Math.sqrt(3)),vol/.10],tau:Math.log(state.tau)};
    });
    function point(i:number){
        const current=states[i]!;
        const candidates=Array.from({length:window},(_,j)=>i-lead-j);
        const threshold=quantile(candidates.map(j=>states[j]!.tau),.75);
        function fit(structural:boolean){
            const ranked=candidates.map(j=>{
                const s=states[j]!;
                const base=current.base.reduce((acc,v,k)=>acc+(v-s.base[k])**2,0);
                const distance=base+(structural?(current.tau-s.tau)**2+(Math.max(0,current.tau-threshold)-Math.max(0,s.tau-threshold))**2:0);
                return {distance,move:Math.log(rows[j+lead].values[id]/rows[j].values[id])};
            }).sort((a,b)=>a.distance-b.distance).slice(0,neighbors);
            return rows[i].values[id]*Math.exp(mean(ranked.map(x=>x.move)));
        }
        return {estimate:fit(true),conventional:fit(false),threshold:Math.exp(threshold)};
    }
    return {end,last,peers,states,point,horizon};
}

export function forecastCommodity(rows:MonthRow[],id:Commodity,now:number){
    const {end,last,peers,states,point,horizon}=prepareCommodityHistory(rows,id,now,275);
    // Keep 24 disjoint calibration origins before scoring. A longer lead can supply fewer scored cases.
    const firstUsable=25+window-1+horizon;
    const periods=Math.min(originCount+calibration,Math.floor((end-firstUsable)/horizon));
    if(periods<=calibration)throw new Error('Too few completed outcomes at this forecast lead.');
    const start=end-horizon*periods;
    const errors:number[]=[],cases:ForecastCase[]=[];
    const interval=(estimate:number)=>[estimate*Math.exp(Math.min(0,quantile(errors.slice(-calibration),.1))),estimate*Math.exp(Math.max(0,quantile(errors.slice(-calibration),.9)))];
    for(let i=start;i<end;i+=horizon){
        const {estimate,conventional}=point(i),actual=rows[i+horizon].values[id];
        if(errors.length>=calibration){
            const [lower,upper]=interval(estimate);
            cases.push({origin:monthLabel(rows[i].month),target:monthLabel(rows[i+horizon].month),estimate,actual,reference:rows[i].values[id],conventional,lower,upper});
        }
        errors.push(Math.log(actual/estimate));
    }
    const {estimate,threshold,conventional}=point(end),[lower,upper]=interval(estimate),s=states[end]!;
    const error=(k:'estimate'|'reference'|'conventional')=>100*mean(cases.map(c=>Math.abs(c[k]-c.actual)/c.actual));
    const hits=cases.filter(c=>Math.abs(c.actual-c.estimate)<=.12*c.estimate).length;
    const baselineHits=cases.filter(c=>Math.abs(c.actual-c.reference)<=.12*c.reference).length;
    return {id,model:horizon===2?'commodity-monthly-analogs-v1':'commodity-monthly-analogs-3m-v1',leadMonths:horizon,theory:ENT_BUNDLE,estimate,lower,upper,reference:last.values[id],referenceMonth:monthLabel(last.month),targetMonth:monthLabel(last.month+horizon),historicalFrom:cases[0].target,historicalTo:cases.at(-1)!.target,
        state:s.state,threshold,conventional,driverScores:peers.map(k=>({id:k,family:commodityTargets[k].family,score:s.scores[k]})),
        cases,hits,baselineHits,rangeHits:cases.filter(c=>c.actual>=c.lower&&c.actual<=c.upper).length,count:cases.length,mape:error('estimate'),conventionalMape:error('conventional'),baselineMape:error('reference')};
}
export type CommodityEstimate=ReturnType<typeof forecastCommodity>;
