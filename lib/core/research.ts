import { FIELDS, type Field } from './predictions.ts';
export const INSTRUMENTS = {
    BTC: { name: 'Bitcoin', symbol: 'BTC · USD', product: 'BTC-USD', news: 'bitcoin', kind: 'crypto' },
    ETH: { name: 'Ethereum', symbol: 'ETH · USD', product: 'ETH-USD', news: 'ethereum', kind: 'crypto' },
    KEYMED: { name: 'KEYMED-B', symbol: '2162 · HKD', product: null, news: '"Keymed Biosciences"', kind: 'equity' },
    LITHIUM: { name: 'Lithium', symbol: 'Benchmark required', product: null, news: 'lithium', kind: 'commodity' },
    OTHER: { name: 'Other company or fund', symbol: 'Instrument required', product: null, news: null, kind: 'other' },
} as const;
export type Instrument = keyof typeof INSTRUMENTS;
export const DOMAINS = [
    { name: 'Markets & liquidity', description: 'Price, positioning, market structure, volatility and funding.' },
    { name: 'Macro & policy', description: 'Rates, inflation, fiscal policy, monetary transmission and currencies.' },
    { name: 'Company & industry', description: 'Balance sheets, earnings, competition, capacity and financing.' },
    { name: 'Geopolitics & geography', description: 'Trade routes, sanctions, physical exposure and supply dependencies.' },
    { name: 'People & demand', description: 'Consumer behavior, income, demographics and measurable social change.' },
    { name: 'Technology & adjacent systems', description: 'Substitution, regulation, energy, infrastructure and second-order effects.' },
];
export const REVIEW_NAMES = ['Evidence integrity', 'Cross-domain coherence', 'Adversarial stress test', 'Calibration & release'];
export function parseDays(question: string): number | null {
    const matches = [...question.matchAll(/\b(\d+)\s*(days?|weeks?|months?)\b/gi)];
    if (!matches.length)
        return null;
    const values = matches.map(m => Number(m[1]) * (m[2].toLowerCase().startsWith('week') ? 7 : m[2].toLowerCase().startsWith('month') ? 28 : 1));
    if (new Set(values).size > 1)
        throw new Error('Use one forecast horizon per question.');
    return values[0];
}
export function validateQuestion(input: {
    question: unknown;
    days: unknown;
    instrument?: unknown;
    category?: unknown;
}) {
    if (typeof input.question !== 'string' || input.question.trim().length < 12 || input.question.length > 1500)
        throw new Error('Write a prediction question between 12 and 1,500 characters.');
    if (typeof input.days !== 'number' || ![12, 28, 84].includes(input.days))
        throw new Error('Choose 12 days for copper, 28 for silver or 84 for gold.');
    const category = input.category ?? 'crypto';
    if (typeof category !== 'string' || !Object.hasOwn(FIELDS, category))
        throw new Error('Choose a field.');
    const mentioned = parseDays(input.question);
    if (mentioned !== null && mentioned !== input.days)
        throw new Error(`Your question says ${mentioned} days. Choose a matching horizon: 12, 28 or 84 days.`);
    const named: Instrument[] = [];
    if (/\b(bitcoin|btc)\b/i.test(input.question))
        named.push('BTC');
    if (/\b(ethereum|ether|eth)\b/i.test(input.question))
        named.push('ETH');
    if (/\bkeymed\b/i.test(input.question))
        named.push('KEYMED');
    if (/\blithium\b/i.test(input.question))
        named.push('LITHIUM');
    if (named.length > 1)
        throw new Error('Ask about one measurable target at a time.');
    if (input.instrument !== undefined && (typeof input.instrument !== 'string' || !Object.hasOwn(INSTRUMENTS, input.instrument)))
        throw new Error('Unknown instrument.');
    if (input.instrument && named.length && input.instrument !== named[0])
        throw new Error('The instrument must match your question.');
    return { question: input.question.trim(), days: input.days, category: category as Field, instrument: named[0] || 'OTHER' as Instrument };
}
export type Gate = {
    name: string;
    status: 'passed' | 'blocked';
    reason: string;
};
export function publicationGates(input: {
    freshIndependentEvidence: boolean;
    domainCoverage: boolean;
    stressTestPassed: boolean;
    calibrationPassed: boolean;
}): Gate[] {
    const pass = [input.freshIndependentEvidence, input.domainCoverage, input.stressTestPassed, input.calibrationPassed];
    const reasons = ['Fresh, attributable and independently corroborated evidence is required.', 'Domain-specific models and contradiction reviews are not connected.', 'Scenario sensitivity and baseline comparisons have not been run.', 'No out-of-sample finance calibration has been approved.'];
    return REVIEW_NAMES.map((name, i) => ({ name, status: pass[i] ? 'passed' : 'blocked', reason: pass[i] ? 'Check passed.' : reasons[i] }));
}
/** Fail closed. A UI timer, an LLM assertion or a token tier cannot authorize release. */
export function canPublish(gates: Gate[], hasModelArtifact: boolean) {
    return hasModelArtifact && gates.length === REVIEW_NAMES.length && gates.every((g, i) => g.name === REVIEW_NAMES[i] && g.status === 'passed');
}
export function researchPlan(instrument: Instrument) {
    const gaps = ['A finance-specific ENT model and independent calibration are required.', 'News is discovery material until source provenance and independent corroboration are reviewed.'];
    if (instrument === 'KEYMED')
        gaps.unshift('A licensed HKEX quote and corporate-filings feed are required.');
    if (instrument === 'LITHIUM')
        gaps.unshift('Specify lithium grade, geography, currency and spot or futures benchmark.');
    if (instrument === 'OTHER')
        gaps.unshift('Resolve a unique instrument, valuation definition and observable settlement source. Private fund valuations may not be observable at maturity.');
    return { domains: DOMAINS, gaps, reviews: publicationGates({ freshIndependentEvidence: false, domainCoverage: false, stressTestPassed: false, calibrationPassed: false }) };
}
