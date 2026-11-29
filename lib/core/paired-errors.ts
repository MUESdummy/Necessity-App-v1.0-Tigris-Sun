/** Positive differences favor the tested rule. Each pair shares an origin, target and observations. */
export function pairedErrors(differences: number[], blockSize: number) {
    if (!Number.isInteger(blockSize) || blockSize < 1 || differences.length < blockSize * 2 ||
        differences.length % blockSize !== 0 || !differences.every(Number.isFinite)) {
        throw Error('The paired comparison requires complete, equally sized time blocks.');
    }
    const cases = differences.length;
    const total = differences.reduce((sum, gain) => sum + gain, 0);
    const omittedMeans: number[] = [];
    for (let start = 0; start < cases; start += blockSize) {
        const omitted = differences.slice(start, start + blockSize).reduce((sum, gain) => sum + gain, 0);
        omittedMeans.push((total - omitted) / (cases - blockSize));
    }
    return {
        cases, blockSize, meanGain: total / cases,
        wins: differences.filter(gain => gain > 0).length,
        ties: differences.filter(gain => gain === 0).length,
        losses: differences.filter(gain => gain < 0).length,
        omitBlockMin: Math.min(...omittedMeans), omitBlockMax: Math.max(...omittedMeans),
    };
}
