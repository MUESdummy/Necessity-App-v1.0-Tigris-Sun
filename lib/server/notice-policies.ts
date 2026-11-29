import { COPPER_RESEARCH_POLICY } from '../core/demo-policy.ts';

export const currentEmailPolicy = COPPER_RESEARCH_POLICY + '/email';
export const priorReadyPolicy = 'demo-copper-research-v4/email';
export const originalEmailPolicy = 'demo-copper-2026-11-27';

// SQL fragments assume f is the immutable forecast and p is its owner's preferences.
export const originalEmail = `(f.policy='${originalEmailPolicy}' OR
    (f.policy LIKE '%/email' AND f.policy!='${currentEmailPolicy}'))`;
export const olderNoticesAllowed = `(${originalEmail} AND COALESCE(p.legacy,1)=1)`;
export const readyAllowed = `((f.policy='${priorReadyPolicy}' AND COALESCE(p.legacy,1)=1) OR
    (f.policy='${currentEmailPolicy}' AND p.ready=1))`;
export const resultAllowed = `(${olderNoticesAllowed} OR (f.policy='${currentEmailPolicy}' AND
    ((f.status='refunded' AND p.refund=1) OR (f.status='consumed' AND p.result=1))))`;
