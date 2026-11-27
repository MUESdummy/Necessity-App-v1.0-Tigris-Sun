export type EventDomain = 'politics' | 'geophysics';

export const eventTargets = {
    'epa-proposals': {domain:'politics', title:'United States · EPA proposed rules', unit:'proposed-rule documents', context:'EPA publications can signal upcoming compliance work for utilities, manufacturers and transport. Counts alone do not reveal the cost or likelihood of adoption.'},
    'faa-proposals': {domain:'politics', title:'United States · FAA proposed rules', unit:'proposed-rule documents', context:'FAA proposals may affect aircraft operators, maintenance suppliers and fleet schedules. A publication count gives no direction for their prices.'},
    'world-m55': {domain:'geophysics', title:'Worldwide · earthquakes M5.5+', unit:'cataloged earthquakes', context:'Effects on ports, power and insurance depend on exposure, depth and shaking. This aggregate count has no information about those losses.'},
    'japan-m50': {domain:'geophysics', title:'Japan region · earthquakes M5.0+', unit:'cataloged earthquakes', context:'The catalog region spans 29–46°N and 129–146°E, including offshore areas. Any effect on industrial supply chains depends on the event location and infrastructure exposure.'},
} as const;
export type EventTarget = keyof typeof eventTargets;
export const EVENT_DAY = 86_400_000;
const TRAIN_WEEKS = 8;
const TEST_WEEKS = 16;
// One full day between the last training day and each historical target,
// matching the unobserved day of issue in the live forecast.
export const EVENT_DAYS = (TRAIN_WEEKS + TEST_WEEKS) * 7 + 1;

export function eventEstimate(counts: readonly number[]) {
    if (counts.length !== EVENT_DAYS || counts.some(x => !Number.isSafeInteger(x) || x < 0)) {
        throw new Error('Invalid daily count series.');
    }
    const sum = (start: number, end: number) => counts.slice(start, end).reduce((s, v) => s + v, 0);
    const window = TRAIN_WEEKS * 7;
    const total = sum(0, counts.length);
    if (total < 12 || sum(counts.length - 28, counts.length) === 0) {
        throw new Error('Too few recent observations for this target.');
    }
    const errors: number[] = [];
    let previousWeekError = 0;
    for (let start = window + 1; start + 7 <= counts.length; start += 7) {
        const available = start - 1;
        const projected = sum(available - window, available) / TRAIN_WEEKS;
        const actual = sum(start, start + 7);
        errors.push(actual - projected);
        previousWeekError += Math.abs(actual - sum(available - 7, available));
    }
    const estimate = sum(counts.length - window, counts.length) / TRAIN_WEEKS;
    // Empirical residual quantiles are descriptive, not a calibrated probability.
    const sorted = [...errors].sort((a, b) => a - b);
    return {
        estimate, observed:total, lastWeek:sum(counts.length - 7, counts.length),
        lower:Math.max(0, Math.floor(estimate + sorted[Math.floor(sorted.length * 0.1)])),
        upper:Math.max(0, Math.ceil(estimate + sorted[Math.ceil(sorted.length * 0.9) - 1])),
        cases:errors.length, mae:errors.reduce((s,v) => s + Math.abs(v), 0) / errors.length,
        previousWeekMae:previousWeekError / errors.length,
    };
}

export type EventResult = ReturnType<typeof eventEstimate> & {
    target:EventTarget; issuedAt:string; targetStart:string; targetEnd:string;
    observedStart:string; observedEnd:string; latestEvent:string; source:string; sourceUrl:string;
};
