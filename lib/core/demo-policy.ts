import { withinTwelvePercent } from './forecast-outcome.ts';
import type { EntForecast } from './ent-forecast.ts';

/** Demo copper is a non-transferable research credit, not money. */
export const DEMO_POLICY = 'demo-copper-wallet-v5';
export const COPPER_RESEARCH_POLICY = 'demo-copper-research-v4';
export const DEMO_GRANT = 2;
export const DEMO_FLOOR = 70;
export function usesResearchTerms(policy:string) {
    return policy===COPPER_RESEARCH_POLICY+'/wallet'||policy===COPPER_RESEARCH_POLICY+'/email';
}
export function copperSettlementReason(policy:string, forecast:{lower:number;estimate:number;upper:number}, close:number) {
    const meetsTolerance=withinTwelvePercent(forecast.estimate,close);
    if(usesResearchTerms(policy)) {
        if(![forecast.lower,forecast.upper].every(x=>Number.isFinite(x)&&x>0)||
            forecast.lower>forecast.estimate||forecast.upper<forecast.estimate)
            throw new Error('The issued copper price range is invalid.');
        if(close<forecast.lower||close>forecast.upper)
            return meetsTolerance?'outside_range':'outside_both';
    }
    return meetsTolerance?'met_terms':'outside_tolerance';
}
export function evidenceGate(score: {count:number;rangeHits:number;toleranceHits:number}) {
    const {count,rangeHits,toleranceHits}=score;
    if(!Number.isSafeInteger(count)||count<1||![rangeHits,toleranceHits].every(h=>Number.isSafeInteger(h)&&h>=0&&h<=count))
        throw new Error('Invalid historical evidence counts.');
    return {cases:count,rangeCoverage:100*rangeHits/count,toleranceCoverage:100*toleranceHits/count,
        eligible:100*rangeHits>=DEMO_FLOOR*count&&100*toleranceHits>=DEMO_FLOOR*count};
}

/** The research contract tests both bounds on the very same closing price. */
export function researchEvidenceGate(backtest:Pick<EntForecast['backtest'],'ent'|'cases'>) {
    const gate=evidenceGate(backtest.ent);
    if(backtest.cases.length!==gate.cases)
        throw new Error('The historical observations for this copper forecast are incomplete.');
    let rangeHits=0,toleranceHits=0,jointHits=0;
    for(const {actual,ent} of backtest.cases) {
        if(![ent.lower,ent.estimate,ent.upper,actual].every(value=>Number.isFinite(value)&&value>0)||
            ent.lower>ent.estimate||ent.upper<ent.estimate)
            throw new Error('The copper forecast has an invalid historical observation.');
        const inRange=actual>=ent.lower&&actual<=ent.upper;
        const inTolerance=withinTwelvePercent(ent.estimate,actual);
        rangeHits+=Number(inRange);
        toleranceHits+=Number(inTolerance);
        jointHits+=Number(inRange&&inTolerance);
    }
    if(rangeHits!==backtest.ent.rangeHits||toleranceHits!==backtest.ent.toleranceHits)
        throw new Error('The copper evidence counts disagree with the historical observations.');
    return {...gate,jointHits,jointCoverage:100*jointHits/gate.cases,eligible:gate.eligible&&100*jointHits>=DEMO_FLOOR*gate.cases};
}
