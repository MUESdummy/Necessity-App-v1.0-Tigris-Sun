/** Proper scoring primitives. Low scores are better. These do not certify a model. */
export function brier(probabilities: number[], outcomes: (0 | 1)[]) {
    if (!probabilities.length || probabilities.length !== outcomes.length || probabilities.some(p => !Number.isFinite(p) || p < 0 || p > 1) || outcomes.some(y => y !== 0 && y !== 1))
        throw new Error('Invalid scored observations.');
    return probabilities.reduce((sum, p, i) => sum + (p - outcomes[i]) ** 2, 0) / probabilities.length;
}
export function intervalScore(lower: number, upper: number, actual: number, coverage: number) {
    if (![lower, upper, actual, coverage].every(Number.isFinite) || lower > upper || coverage <= 0 || coverage >= 1)
        throw new Error('Invalid prediction interval.');
    const alpha = 1 - coverage;
    return upper - lower + (actual < lower ? 2 * (lower - actual) / alpha : 0) + (actual > upper ? 2 * (actual - upper) / alpha : 0);
}
