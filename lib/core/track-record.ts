export function historicalCoverageSummary(low: number, high: number) {
    return `The approximate 95% interval for the historical hit rate is ${low}% to ${high}%. Similar periods can make the uncertainty wider. The chance for this particular forecast remains unknown.`;
}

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
    return {low, high, percentLow: Math.floor(bottom), percentHigh: Math.ceil(top), width, wide: width > 25,
        description: `Of ${total} earlier forecasts, ${hits} included what actually happened and ${total-hits} missed. ${historicalCoverageSummary(low, high)} The limits are rounded outward to the nearest 20 percentage points.`};
}
