import type { EntForecast, SourceCheck } from './ent-forecast.ts';
import type { ContextResearch } from './market-context.ts';
import { ENT_BUNDLE } from './ent-bundle.ts';

const theoryTree = ENT_BUNDLE.repository + '/blob/' + ENT_BUNDLE.revision + '/';
export const manuscriptSources = {
    k84: {
        title: 'ENT complete manuscript (K84)',
        pages: '2–6, 9',
        sha256: '81a1b752601077e8e1c978e8549e32300c877cf67524a7d496ba09b04447cd88',
        url: theoryTree + encodeURIComponent('ENT— Complete Manuscript. K84.  .pdf'),
    },
    ethicalStructurism: {
        title: 'AI Ethical Structurism',
        pages: '2–3',
        sha256: 'dcaa3c04770b8fb569b2668aeafc1a67d045cfda4878c6aeffe5d5dfc75e099f',
        url: theoryTree + encodeURIComponent('AI Ethical Structurism— In Emergent Necessity theory.pdf'),
    },
} as const;

export const marketApplication = {
    path: '/ent-bundle/market-application-v1.json',
    sha256: '6b49cdb33bf527f4f0bf741c4699e7ba9e1d813f287e0dd0732f90a1d76d25a9',
} as const;

export function reviewMarketEvidence(
    backtest: EntForecast['backtest'], sources: SourceCheck[], context: ContextResearch, state: EntForecast['state'],
) {
    const {support, disruption, tau, threshold, resilience, persistence} = state;
    if (![support, disruption, tau, threshold, resilience, persistence].every(Number.isFinite) ||
        support <= 0 || disruption <= 0 || threshold <= 1 || Math.abs(persistence) > 1 ||
        tau !== support / (disruption + 0.05) || resilience !== tau / threshold) {
        throw new Error('Market state differs from the documented ENT calculation.');
    }
    const matched = backtest.standard;
    const unchanged = backtest.noChange;
    const price = backtest.ent;
    return {
        schemaVersion: 4,
        marketApplication,
        atOrAboveThreshold: tau >= threshold,
        manuscripts: manuscriptSources,
        financialThreshold: 'family-block-null-maxima',
        seriAssessment: 'unmeasured',
        pointErrorAdvantagePp: {matched: matched.mape - price.mape, unchanged: unchanged.mape - price.mape},
        intervalLossAdvantage: {matched: matched.intervalLoss - price.intervalLoss, unchanged: unchanged.intervalLoss - price.intervalLoss},
        numericalInputs: sources.filter(s => s.used).map(s => s.id),
        excludedInputs: sources.filter(s => !s.used).map(s => s.id),
        contextUnavailable: context.checks.filter(s => s.status === 'unavailable').map(s => s.source),
    } as const;
}
type CurrentEvidenceReview = ReturnType<typeof reviewMarketEvidence>;
type ArchivedManuscripts = {
    k84: typeof manuscriptSources.k84;
    seri: typeof manuscriptSources.ethicalStructurism;
};
type PriorFields = Omit<CurrentEvidenceReview, 'schemaVersion' | 'marketApplication' | 'atOrAboveThreshold'>;
type ArchivedReview = Omit<PriorFields, 'financialThreshold' | 'manuscripts'> & {financialThreshold: 'training-state-75th-percentile'};
export type ForecastEvidenceReview = CurrentEvidenceReview | (PriorFields & {schemaVersion: 3}) |
    (ArchivedReview & {schemaVersion:1;manuscripts:ArchivedManuscripts}) |
    (ArchivedReview & {schemaVersion:2;manuscripts:typeof manuscriptSources});
