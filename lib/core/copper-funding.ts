import {
    COPPER_RESEARCH_POLICY,
    copperSettlementReason as regularSettlementReason,
    usesResearchTerms as regularResearchTerms,
    usesScoreTerms as regularScoreTerms
} from './demo-policy.ts';

export const COPPER_TRIAL_POLICY = 'demo-copper-research-trial-v1';
export type CopperFunding = 'regular' | 'trial';

export function copperFunding(policy: string): CopperFunding {
    return policy === COPPER_TRIAL_POLICY || policy === COPPER_TRIAL_POLICY + '/wallet' ||
        policy === COPPER_TRIAL_POLICY + '/email' ? 'trial' : 'regular';
}

// Both funding sources use the same numerical contract. Only the wallet disposition differs.
function scoringPolicy(policy: string) {
    return copperFunding(policy) === 'trial'
        ? COPPER_RESEARCH_POLICY + policy.slice(COPPER_TRIAL_POLICY.length)
        : policy;
}

export function usesScoreTerms(policy: string) {
    return regularScoreTerms(scoringPolicy(policy));
}

export function usesResearchTerms(policy: string) {
    return regularResearchTerms(scoringPolicy(policy));
}

export function copperSettlementReason(policy: string, forecast: Parameters<typeof regularSettlementReason>[1], close: number) {
    return regularSettlementReason(scoringPolicy(policy), forecast, close);
}
