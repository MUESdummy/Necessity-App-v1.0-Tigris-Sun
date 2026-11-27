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

export function reviewMarketEvidence(
    backtest: EntForecast['backtest'], sources: SourceCheck[], context: ContextResearch,
) {
    const matched = backtest.standard;
    const unchanged = backtest.noChange;
    const price = backtest.ent;
    return {
        schemaVersion: 3,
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
type ArchivedReview=Omit<CurrentEvidenceReview,'schemaVersion'|'financialThreshold'|'manuscripts'>&{financialThreshold:'training-state-75th-percentile'};
export type ForecastEvidenceReview = CurrentEvidenceReview |
    (ArchivedReview & {schemaVersion:1;manuscripts:ArchivedManuscripts}) |
    (ArchivedReview & {schemaVersion:2;manuscripts:typeof manuscriptSources});
