/** Approximate uncertainty in historical interval coverage. Correlated outcomes can widen it. */
export function trackRecord(hits: number, total: number) {
    if (!Number.isSafeInteger(hits) || !Number.isSafeInteger(total) || total < 1 || hits < 0 || hits > total) return null;
    const p = hits / total;
    const z = 1.95996398454;
    const divisor = 1 + z * z / total;
    const center = (p + z * z / (2 * total)) / divisor;
    const radius = z * Math.sqrt(p * (1 - p) / total + z * z / (4 * total * total)) / divisor;
    const bottom = Math.max(0, 100 * (center - radius));
    const top = Math.min(100, 100 * (center + radius));
    const low = Math.floor(bottom / 20) * 20;
    const high = Math.ceil(top / 20) * 20;
    const width = top - bottom;
    return {low, high, width, wide: width > 25,
        description: `The result landed inside the predicted range in ${hits} of ${total} earlier tests. That record suggests roughly ${low}–${high}% coverage under similar conditions. ` +
            (width > 25 ? 'The evidence still leaves more than 25 percentage points of uncertainty.' : 'Even a long track record can change when conditions shift.')};
}
