import { copperConfidence } from './copper-confidence.ts';
import { accuracy } from './predictions.ts';
import { withinTwelvePercent } from './forecast-outcome.ts';
import type { EntForecast } from './ent-forecast.ts';

/** Demo copper is a non-transferable research credit, not money. */
export const DEMO_POLICY = 'demo-copper-wallet-v5';
export const PREVIOUS_COPPER_RESEARCH_POLICY = 'demo-copper-research-v4';
export const COPPER_RESEARCH_POLICY = 'demo-copper-research-v5';
export const DEMO_GRANT = 2;
export const DEMO_FLOOR = 70;
export function usesScoreTerms(policy:string) {
    return policy===COPPER_RESEARCH_POLICY+'/wallet'||policy===COPPER_RESEARCH_POLICY+'/email';
}
export function usesResearchTerms(policy:string) {
    return usesScoreTerms(policy)||policy===PREVIOUS_COPPER_RESEARCH_POLICY+'/wallet'||policy===PREVIOUS_COPPER_RESEARCH_POLICY+'/email';
}

/** Actual close is the denominator. Compare the exact rational percentage before formatting it. */
export function realizedPriceScore(estimate:number, actual:number) {
    if (![estimate,actual].every(x=>Number.isFinite(x)&&x>0)) throw new Error('Positive forecast and verified closing prices are required.');
    const score=accuracy({status:'resolved',metric:'relative_price_closeness_v1',point_estimate:estimate,observed_value:actual,observed_at:0});
    if (!score.exactFraction) throw new Error('The closing price cannot be scored.');
    const [n,d]=score.exactFraction.slice(0,-1).split('/').map(BigInt);
    // Truncate with an ellipsis so no rounded display can cross the 70% boundary.
    const label=score.label.replace(/(\.\d{3})\d+(?:…)?%$/,'$1…%');
    return {label,met:n>=BigInt(70)*d,exactFraction:score.exactFraction};
}
export function copperSettlementReason(policy:string, forecast:{lower:number;estimate:number;upper:number}, close:number) {
    if(usesScoreTerms(policy))return realizedPriceScore(forecast.estimate,close).met?'met_terms':'below_score';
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
export function researchEvidenceGate(backtest:Pick<EntForecast['backtest'],'ent'|'cases'> & {rollingOrigins?:{count:number;jointHits:number;firstOrigin:number;lastOrigin:number}}, strict=false) {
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
    const rolling=backtest.rollingOrigins;
    if(strict && backtest.cases.some((c,i)=>!Number.isSafeInteger(c.at)||!Number.isSafeInteger(c.resolvesAt)||
        c.at>=c.resolvesAt||i>0&&c.at<backtest.cases[i-1].resolvesAt))
        throw new Error('The confidence sample contains overlapping or invalid forecast windows.');
    const dated=rolling&&Number.isSafeInteger(rolling.firstOrigin)&&Number.isSafeInteger(rolling.lastOrigin)&&
        rolling.firstOrigin<rolling.lastOrigin ? rolling:undefined;
    const confidence=copperConfidence(jointHits,gate.cases,dated);
    return {...gate,...confidence,jointHits,jointCoverage:100*jointHits/gate.cases,
        eligible:strict?confidence.eligible:gate.eligible&&100*jointHits>=DEMO_FLOOR*gate.cases};
}
