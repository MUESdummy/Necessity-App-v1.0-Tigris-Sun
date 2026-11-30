import { COPPER_RESEARCH_POLICY } from '../core/demo-policy.ts';
import { COPPER_TRIAL_POLICY } from '../core/copper-funding.ts';

export const currentEmailPolicy = COPPER_RESEARCH_POLICY + '/email';
export const trialEmailPolicy = COPPER_TRIAL_POLICY + '/email';
export const priorReadyPolicy = 'demo-copper-research-v4/email';
export const originalEmailPolicy = 'demo-copper-2026-11-27';

// SQL fragments assume f is the immutable forecast and p is its owner's preferences.
export const currentEmail = `f.policy IN ('${currentEmailPolicy}','${trialEmailPolicy}')`;
export const originalEmail = `(f.policy='${originalEmailPolicy}' OR
    (f.policy LIKE '%/email' AND NOT (${currentEmail})))`;
export const olderNoticesAllowed = `(${originalEmail} AND COALESCE(p.legacy,1)=1)`;
export const readyAllowed = `((f.policy='${priorReadyPolicy}' AND COALESCE(p.legacy,1)=1) OR
    ((${currentEmail}) AND p.ready=1))`;
export const resultAllowed = `(${olderNoticesAllowed} OR ((${currentEmail}) AND
    ((f.status='refunded' AND p.refund=1) OR (f.status='consumed' AND p.result=1))))`;
