import {commodityTargets, monthLabel, prepareCommodityHistory, type Commodity, type MonthRow} from './commodity-model.ts';
import {mean} from './forecast-evidence.ts';
import type {GoldMacroPanel} from './gold-macro.ts';
import type {GoldMarketBridge} from './gold-market-bridge.ts';
import {monthlyCoherence, type MonthlyPath} from './monthly-coherence.ts';

// Set before replay. A fixed percentage puts an expensive ounce today and a cheaper
// historical ounce on the same footing. No width search or hit-rate optimization.
export const commodityPrecisionModel = 'commodity-ent-threshold-band-v1';
const WIDTH = .09;
const TRAIN = 120;
const NEIGHBORS = 12;
const MIN_MACRO_ANALOGS = 60;

const squaredDistance = (a:number[], b:number[]) => mean(a.map((value,i)=>(value-b[i])**2));
const median = (sorted:number[]) => (sorted[(sorted.length-1)>>1]+sorted[sorted.length>>1])/2;

function bounds(estimate:number, reference:number, id:Commodity){
    const ticksPerDollar = id==='gold' ? 1 : 100;
    const half = reference * WIDTH / 2;
    return {lower:Math.max(0,Math.floor((estimate-half)*ticksPerDollar)/ticksPerDollar), upper:Math.ceil((estimate+half)*ticksPerDollar)/ticksPerDollar};
}

function macroStates(rows:MonthRow[], publicationLag:number,panel?:GoldMacroPanel|null){
    const values = new Map(panel?.rows.map(r=>[r.month,r.features]));
    const count = panel?.drivers.length ?? 0;
    return rows.map(r=>{
        // The FRED lag is measured from the preceding calendar month, even if the Pink Sheet is older.
        const month=r.month+publicationLag-(panel?.lagMonths??1), current=values.get(month);
        if(!count || current?.length!==count || !current.every(Number.isFinite))return null;
        const prior = Array.from({length:24},(_,j)=>values.get(month-j-1));
        if(prior.some(v=>v?.length!==count || !v.every(Number.isFinite)))return null;
        return current.map((v,col)=>{
            const sample=prior.map(row=>row![col]), center=mean(sample);
            const scale=Math.sqrt(mean(sample.map(p=>(p-center)**2)));
            return Math.max(-3,Math.min(3,(v-center)/Math.max(scale,1e-8)));
        });
    });
}

/** Wilson score limits with a serial-dependence sensitivity check.
 *  Resample contiguous runs of six disjoint forecasts (one year of targets);
 *  union the central bootstrap interval with Wilson to avoid spurious certainty
 *  when a short history contains only hits or only misses.
 */
function coverageBounds(flags:boolean[]){
    const n=flags.length;
    if(n===0)return {confidenceLow:0,confidenceHigh:100};
    const p=flags.filter(Boolean).length/n, z=1.95996398454;
    const den=1+z*z/n, center=(p+z*z/(2*n))/den;
    const radius=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/den;
    let low=center-radius, high=center+radius;
    if(n>=12){
        const block=6, runs=Array.from({length:n-block+1},(_,i)=>flags.slice(i,i+block));
        let seed=0x325adcd;
        const samples:number[]=[];
        for(let b=0;b<1000;b++){
            let hits=0, used=0;
            while(used<n){
                seed=(Math.imul(seed,1664525)+1013904223)>>>0;
                const run=runs[Math.floor(seed/4294967296*runs.length)], take=Math.min(block,n-used);
                for(let i=0;i<take;i++)hits+=Number(run[i]);
                used+=take;
            }
            samples.push(hits/n);
        }
        samples.sort((a,b)=>a-b);
        low=Math.min(low,samples[24]);high=Math.max(high,samples[975]);
    }
    return {confidenceLow:Math.max(0,Math.floor(low*100)),confidenceHigh:Math.min(100,Math.ceil(high*100))};
}

type PrecisionCase = {
    origin:string; target:string; reference:number; actual:number; estimate:number;
    lower:number; upper:number; hit:boolean; prior:number; priorHit:boolean; baselineHit:boolean;
    noStructure:number; noStructureHit:boolean; noMacro:number; noMacroHit:boolean;
    noBridge:number; noBridgeHit:boolean; bridgeOnly:number|null; bridgeOnlyHit:boolean|null; aboveThreshold:boolean;
};
export function precisionForecast(rows:MonthRow[], id:Commodity, now:number, macro?:GoldMacroPanel|null, bridge?:GoldMarketBridge|null){
    const {states,point,peers,end,last,horizon}=prepareCommodityHistory(rows,id,now,25+TRAIN+3);
    const firstOrigin=25+TRAIN+horizon-1;
    if(end<firstOrigin+horizon)throw new Error('Too few completed monthly outcomes at this lead.');
    const families=[...new Set(peers.map(k=>commodityTargets[k].family))];
    const groups=families.map(f=>peers.filter(k=>commodityTargets[k].family===f));
    const familyScores=states.map(s=>s && groups.map(members=>mean(members.map(k=>s.scores[k]))));
    const macroPanel=id==='gold'?macro:null;
    const macroScores=macroStates(rows,horizon-2,macroPanel);
    const plainLabels=[commodityTargets[id].label+' price',...families];
    const withMoneyLabels=[...plainLabels,'US interest rates','US dollar exchange rate'];
    const plainPath:MonthlyPath=states.map((s,i)=>{
        if(!s)return null;
        const momentum=Math.max(-3,Math.min(3,s.base[1]));
        return {families:[(s.scores[id]+momentum)/2,...familyScores[i]!],stress:Math.abs(s.scores[id])};
    });
    const moneyPath:MonthlyPath=plainPath.map((s,i)=>{
        const m=macroScores[i];
        if(!s || !m)return null;
        // FRED order: real yield, dollar, overnight rate. Rising rates and a
        // stronger dollar are hypotheses of pressure on USD gold. Keep rates
        // in a single family so related series do not get extra votes.
        return {families:[...s.families,-(m[0]+m[2])/2,-m[1]],stress:s.stress};
    });
    function predict(origin:number,includeMacro:boolean){
        const price=rows[origin].values[id], present=states[origin]!;
        const indices=Array.from({length:TRAIN},(_,k)=>origin-horizon-k);
        const eligible=macroScores[origin]?indices.filter(j=>macroScores[j]!==null):[];
        const usesMacro=includeMacro && eligible.length>=MIN_MACRO_ANALOGS;
        const from=indices.at(-1)!, through=indices[0];
        const plain=monthlyCoherence(plainPath,plainLabels,origin,from,through);
        const active=usesMacro?monthlyCoherence(moneyPath,withMoneyLabels,origin,from,through):plain;
        const pool=indices.map(j=>({
            distance:squaredDistance(present.base,states[j]!.base)+squaredDistance(familyScores[origin]!,familyScores[j]!),
            monetary:macroScores[origin] && macroScores[j]?squaredDistance(macroScores[origin]!,macroScores[j]!):null,
            move:Math.log(rows[j+horizon].values[id]/rows[j].values[id]),index:j,
        }));
        function center(includeENT:boolean,includeMoney:boolean){
            const dynamics=includeMoney?active:plain;
            const current=dynamics.features.get(origin)!;
            const ranked=pool.filter(p=>!includeMoney||p.monetary!==null)
                .map(p=>{
                    const ent=includeENT?squaredDistance(current,dynamics.features.get(p.index)!):0;
                    return {distance:p.distance+ent+(includeMoney?p.monetary!:0),move:p.move};
                }).sort((a,b)=>a.distance-b.distance);
            const moves=ranked.slice(0,NEIGHBORS).map(p=>p.move).sort((a,b)=>a-b);
            return price*Math.exp(.5*median(moves));
        }
        const estimate=center(true,usesMacro);
        return {estimate,usesMacro,macroAnalogs:eligible.length,noStructure:center(false,usesMacro),
            noMacro:usesMacro?center(true,false):estimate,entDynamics:{...active.receipt,stateMonth:monthLabel(rows[origin].month),
                trainingFrom:monthLabel(rows[from].month),trainingThrough:monthLabel(rows[through].month)}};
    }
    // Reserve the earliest calculable move as a warm-up. At the
    // first replayable issue it supplies the one completed prior comparison.
    const earliest=firstOrigin+(end-firstOrigin)%horizon;
    const first=end-earliest===horizon?earliest:earliest+horizon;
    const origins=Array.from({length:(end-first)/horizon},(_,k)=>first+k*horizon);
    const bridgeReturn=(i:number)=>{
        if(id!=='gold' || !bridge?.latest)return null;
        const move=bridge.moves.get(rows[i].month);
        return move!==undefined && Number.isFinite(move)?move:null;
    };
    const bridgeReady=(i:number)=>{
        if(bridgeReturn(i)===null)return false;
        let earlier=0;
        for(let j=i-horizon;j>=0 && j>=i-TRAIN;j-=horizon)if(bridgeReturn(j)!==null)earlier++;
        return earlier>=24;
    };
    // Coverage must describe the same information set as this issue. Eligibility
    // is decided on dated input availability; never inspect outcomes or hit counts.
    const full=predict(end,true);
    const candidateCases=origins.length, historical=origins.map(i=>({i,model:predict(i,true),move:bridgeReturn(i)}));
    const usesBridge=bridgeReady(end);
    const usesMacro=full.usesMacro;
    const current=full;
    const applyBridge=(center:number,reference:number,move:number|null)=>{
        // Apply the ETF's own percentage move to the physical benchmark.
        // The two prices have different units. Blend equal weights in log space.
        return usesBridge && move!==null?Math.sqrt(center * reference * Math.exp(move)):center;
    };
    const estimate=applyBridge(current.estimate,last.values[id],bridgeReturn(end));
    const cases:PrecisionCase[]=[];
    for(const {i,model,move} of historical){
        if((usesMacro && !model.usesMacro) || (usesBridge && !bridgeReady(i)))continue;
        const forecast=!usesMacro && model.usesMacro?predict(i,false):model;
        const reference=rows[i].values[id],actual=rows[i+horizon].values[id],prior=point(i).estimate;
        const center=applyBridge(forecast.estimate,reference,move);
        const noStructure=applyBridge(forecast.noStructure,reference,move);
        const noMacro=applyBridge(forecast.noMacro,reference,move);
        const bridgeOnly=usesBridge && move!==null?reference*Math.exp(move):null;
        const {lower,upper}=bounds(center,reference,id);
        const contains=(value:number)=>{const b=bounds(value,reference,id);return b.lower<=actual&&actual<=b.upper;};
        cases.push({origin:monthLabel(rows[i].month),target:monthLabel(rows[i+horizon].month),
            reference,actual,estimate:center,lower,upper,hit:lower<=actual && actual<=upper,
            aboveThreshold:forecast.entDynamics.margin>=0,
            prior,priorHit:contains(prior),baselineHit:contains(reference),
            noStructure,noStructureHit:contains(noStructure),noMacro,noMacroHit:contains(noMacro),
            noBridge:forecast.estimate,noBridgeHit:contains(forecast.estimate),bridgeOnly,
            bridgeOnlyHit:bridgeOnly===null?null:contains(bridgeOnly)});
    }

    const {lower,upper}=bounds(estimate,last.values[id],id);
    const mape=(key:'estimate'|'reference'|'prior'|'noStructure')=>100*mean(cases.map(c=>Math.abs(c[key]-c.actual)/c.actual));
    if(!cases.length)throw new Error('Too little matching completed history to test the proposed price band.');
    const recent=cases.slice(-12), above=cases.filter(c=>c.aboveThreshold);
    return {model:horizon===2?commodityPrecisionModel:'commodity-ent-threshold-band-3m-v1',entDynamics:current.entDynamics,
        noStructureEstimate:applyBridge(current.noStructure,last.values[id],bridgeReturn(end)),estimate,lower,upper,width:upper-lower,widthPercent:WIDTH*100,
        aboveCount:above.length,aboveHits:above.filter(c=>c.hit).length,aboveNoStructureHits:above.filter(c=>c.noStructureHit).length,
        historicalFrom:cases[0].target,historicalTo:cases.at(-1)!.target,candidateCases,
        count:cases.length,hits:cases.filter(c=>c.hit).length,priorModelHits:cases.filter(c=>c.priorHit).length,
        baselineHits:cases.filter(c=>c.baselineHit).length,noStructureHits:cases.filter(c=>c.noStructureHit).length,
        noMacroHits:cases.filter(c=>c.noMacroHit).length,recentHits:recent.filter(c=>c.hit).length,recentCount:recent.length,
        noBridgeHits:cases.filter(c=>c.noBridgeHit).length,bridgeOnlyHits:usesBridge?cases.filter(c=>c.bridgeOnlyHit).length:null,
        bridgeDate:usesBridge?bridge!.latest:null,bridgeForecast:usesBridge?last.values[id]*Math.exp(bridgeReturn(end)!):null,
        ...coverageBounds(cases.map(c=>c.hit)),mape:mape('estimate'),baselineMape:mape('reference'),noStructureMape:mape('noStructure'),priorModelMape:mape('prior'),
        driverLabels:peers.map(k=>commodityTargets[k].label),
        macroDrivers:usesMacro&&macroPanel?macroPanel.drivers.map(({id,label,sourceUrl})=>({id,label,sourceUrl})):[],
        macroReferenceMonth:usesMacro?monthLabel(last.month+horizon-2-macroPanel!.lagMonths):null,macroAnalogs:usesMacro?current.macroAnalogs:0,cases};
}
export type CommodityPrecision=ReturnType<typeof precisionForecast>;
