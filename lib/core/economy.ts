/** Integer denomination accounting. No monetary value is assigned. */
export const POINTS = { copper: 21, silver: 33, gold: 77 } as const;
export type Metal = keyof typeof POINTS;
export const CAPS = { copper: 44000000, silver: 28000000, gold: 12000000 } as const;
export const POLICY_VERSION = 'proposal-2026-09-28';
export const POLICY = Object.freeze({
    version: POLICY_VERSION, trialCopper: 1, trialDays: 12, minDays: 12, maxDays: 84,
    productionEnabled: false, purchasesEnabled: false, transfersEnabled: false,
    inactivityEnabled: false, verifiedGrant: { copper: 2000, silver: 2000, gold: 0 },
});
export function integer(value: number) {
    if (!Number.isSafeInteger(value) || value < 0)
        throw new Error('A nonnegative safe integer is required.');
    return value;
}
export function convertExact(amount: number, from: Metal, to: Metal) {
    integer(amount);
    const points = amount * POINTS[from];
    integer(points);
    if (points % POINTS[to])
        throw new Error('Use a whole-token conversion bundle.');
    return points / POINTS[to];
}
export function supplyValue() {
    return (Object.keys(CAPS) as Metal[]).reduce((total, metal) => total + CAPS[metal] * POINTS[metal], 0);
}
/** Proposed decay schedule only. Never called by the deployed account ledger. */
export function cumulativeExpiry(initial: number, elapsedDays: number, duration: number) {
    integer(initial);
    integer(elapsedDays);
    integer(duration);
    if (!duration)
        throw new Error('Duration must be positive.');
    return Number(BigInt(initial) * BigInt(Math.min(elapsedDays, duration)) / BigInt(duration));
}
export function horizonTier(days: number): Metal {
    if (![12, 28, 84].includes(days)) throw new Error('Choose 12, 28 or 84 days.');
    return days === 12 ? 'copper' : days === 28 ? 'silver' : 'gold';
}
