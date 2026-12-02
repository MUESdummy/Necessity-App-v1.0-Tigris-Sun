import { researchEvidenceGate } from './demo-policy.ts';
import { type CopperFunding } from './copper-funding.ts';
import { entState, type DailyFeatures } from './forecast-evidence.ts';
import { modelFromPanel, type EntForecast } from './ent-forecast.ts';

export const MIN_COPPER_RESEARCH_MS = 10 * 60_000;
export type CopperPanel = {receipt:EntForecast; rows:number[][]};
export type CopperCheck = {family:string|null; center:number; threshold:number; rangeHits:number; jointHits:number; toleranceHits:number; cases:number};
type Group = {family:string|null; runs:number; lowCenter:number; highCenter:number; lowThreshold:number; highThreshold:number; lowHits:number; highHits:number; lowToleranceHits:number; lowJointHits:number; cases:number};
export type CopperReading = {
    method:'family-neutralization-and-null-replay-v1';
    funding?:CopperFunding;
    audit?:import('./copper-audit.ts').CopperAudit;
    evidenceAt:number;
    sourceEvidenceHash:string;
    jointHits:number;
    startedAt:number;
    completedAt:number;
    activeResearchMs:number;
    completedChecks:number;
    groups:Group[];
};

export function compactPanel(rows:DailyFeatures[]) {
    return rows.map(r=>[r.at,r.block,r.close,r.scale,...r.x]);
}

/** Refit all rolling origins at the original cutoff. A whole correlated family
 * is neutralized together. Fresh null simulations quantify cutoff instability.
 * These sensitivity runs do not constitute additional independent outcomes. */
export function runCopperCheck(panel:CopperPanel,index:number):CopperCheck {
    const sources=panel.receipt.sources, families=sources.map(source=>source.family);
    const variants=[null,...new Set(families)], family=variants[index%variants.length];
    const seed=(0x4e454e54+Math.imul(Math.floor(index/variants.length)+1,0x9e3779b1))>>>0;
    const rows=panel.rows.map(([at,block,close,scale,trend,volume,stress,...observed])=>{
        const scores=observed.map((value,i)=>families[i]===family?0:value);
        return {at,block,close,scale,trend,stress,scores,x:[trend,volume,stress,...scores],...entState(trend,volume,stress,scores,families)};
    });
    const forecast=modelFromPanel({rows,used:sources,families,excluded:[]},seed,panel.receipt.days);
    if(forecast.referenceAt!==panel.receipt.referenceAt||forecast.backtest.ent.count!==panel.receipt.backtest.ent.count)
        throw new Error('A sensitivity test changed the evaluation window.');
    return {family,center:forecast.estimate,threshold:forecast.state.threshold,rangeHits:forecast.backtest.ent.rangeHits,jointHits:researchEvidenceGate(forecast.backtest).jointHits,toleranceHits:forecast.backtest.ent.toleranceHits,cases:forecast.backtest.ent.count};
}
export function recordCopperCheck(groups:Group[], test:CopperCheck):Group[] {
    const prev=groups.find(group=>group.family===test.family);
    if(!prev)return [...groups,{family:test.family,runs:1,lowCenter:test.center,highCenter:test.center,lowThreshold:test.threshold,highThreshold:test.threshold,lowHits:test.rangeHits,highHits:test.rangeHits,lowToleranceHits:test.toleranceHits,lowJointHits:test.jointHits,cases:test.cases}];
    return groups.map(group=>group!==prev?group:{...group,runs:group.runs+1,lowCenter:Math.min(group.lowCenter,test.center),highCenter:Math.max(group.highCenter,test.center),
        lowThreshold:Math.min(group.lowThreshold,test.threshold),highThreshold:Math.max(group.highThreshold,test.threshold),lowHits:Math.min(group.lowHits,test.rangeHits),highHits:Math.max(group.highHits,test.rangeHits),lowToleranceHits:Math.min(group.lowToleranceHits,test.toleranceHits),lowJointHits:Math.min(group.lowJointHits,test.jointHits)});
}
