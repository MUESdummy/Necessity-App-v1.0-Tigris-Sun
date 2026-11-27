import { type Metal, POINTS } from './economy.ts';
export const RETURN_THRESHOLDS = { copper: 50, silver: 75, gold: 88 } as const;
export const TOKEN_HORIZONS = { copper: 12, silver: 28, gold: 84 } as const;
export const TOKEN_POLICY_VERSION = 'proposed-returns-forecast-base-v2';
export const PRICE_SCORE_METRIC = 'forecast_relative_price_closeness_v2';
/** Exact integer comparison on same-scale positive prices. Equality goes to the reserve. */
export function tokenDisposition(metal: Metal, forecast: bigint, observed: bigint) {
    if (forecast <= BigInt(0) || observed <= BigInt(0) || !Object.hasOwn(RETURN_THRESHOLDS, metal))
        throw new Error('This price score requires positive prices and a supported token tier.');
    const error = forecast > observed ? forecast - observed : observed - forecast;
    return BigInt(100) * error > BigInt(100 - RETURN_THRESHOLDS[metal]) * forecast ? 'refund' : 'reserve';
}
export function tokenPoints(metal: Metal, amount: number) { if (!Number.isSafeInteger(amount) || amount < 1 || !Number.isSafeInteger(amount * POINTS[metal]))
    throw new Error('Invalid amount.'); return amount * POINTS[metal]; }
export type LockOffer = {
    id: string;
    question: string;
    metal: Metal;
    amount: number;
    createdAt: number;
    expiresAt: number;
    locksAt: number | null;
    maturesAt: number | null;
    pointEstimate: string | null;
    interval: string | null;
    failureProbability: number | null;
    threshold: number;
    policyVersion: string;
    eligible: boolean;
};
/** Client cannot authorize release: server must bind a validated immutable offer to the user. */
export function confirmationTerms(offer: LockOffer) { return { prediction: offer.question, token: `${offer.amount} ${offer.metal}`, threshold: offer.threshold, refund: `Full return of ${offer.amount} ${offer.metal} if measured price accuracy is below ${offer.threshold}%. At or above it, the credit goes to the reserve. Investment losses are not covered.`, policyVersion: offer.policyVersion }; }
