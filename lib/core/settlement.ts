import { tokenDisposition, TOKEN_POLICY_VERSION } from './token-policy.ts';
import type { Metal } from './economy.ts';
/** Isolated settlement specification. No deployed route can invoke this yet.
 * Prices are positive integers in the same immutable scale. The oracle adapter
 * must supply the predeclared eligible observation; this does not select an oracle.
 */
export type LockedForecast = {
    id: string;
    versionHash: string;
    status: 'locked' | 'returned' | 'consumed' | 'void';
    maturityMs: number;
    oracle: string;
    currency: string;
    pointEstimate: bigint;
    metal: Metal;
    policyVersion: typeof TOKEN_POLICY_VERSION;
    observationWindowMs: number;
};
export type Observation = {
    timestampMs: number;
    oracle: string;
    currency: string;
    value: bigint;
};
export function settlementDecision(f: LockedForecast, observation: Observation | null, nowMs: number) {
    if (f.status !== 'locked')
        throw new Error('Already settled or not locked.');
    if (![f.maturityMs, f.observationWindowMs, nowMs].every(Number.isSafeInteger) || f.observationWindowMs < 0 || !Number.isSafeInteger(f.maturityMs+f.observationWindowMs) || !f.versionHash || f.policyVersion !== TOKEN_POLICY_VERSION || typeof f.pointEstimate !== 'bigint' || f.pointEstimate <= BigInt(0))
        throw new Error('Invalid immutable forecast.');
    if (nowMs < f.maturityMs)
        return 'pending';
    if (!observation)
        return nowMs >= f.maturityMs + f.observationWindowMs ? 'void-return' : 'pending';
    if (typeof observation.value !== 'bigint' || observation.value <= BigInt(0) || !Number.isSafeInteger(observation.timestampMs) || observation.timestampMs > nowMs || observation.timestampMs < f.maturityMs || observation.timestampMs > f.maturityMs + f.observationWindowMs || observation.oracle !== f.oracle || observation.currency !== f.currency)
        throw new Error('Observation does not match the locked contract.');
    return tokenDisposition(f.metal, f.pointEstimate, observation.value) === 'reserve' ? 'consume' : 'return';
}
