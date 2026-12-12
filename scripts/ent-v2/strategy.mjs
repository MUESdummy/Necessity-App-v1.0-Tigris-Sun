// A conditional game, deliberately separate from the price fit. Two symmetric
// exposed holders choose W (wait) or U (unwind). Normalize the payoff of waiting
// to zero for each peer action. The gain from U if the other holder unwinds
// with probability q is pressure - cost + peerEffect*q. The last term represents
// the extra cost of waiting through a peer sale minus the cost of crowded exits.
// A positive slope can produce coordination, a negative slope substitution.
// Neither the payoff scale nor the presence of these players is observed.
const costs = [0.25, 0.5, 0.75];
const effects = [-0.125, 0, 0.125];
const response = gain => gain > 0 ? 'U' : gain < 0 ? 'W' : 'WU';

// All equilibria of the two-action game, including mixed boundary cases.
// 'WU' in bestResponses means both actions tie. In pure it means player one
// waits while player two unwinds. Mixed results describe strategic indifference,
// never the probability of an observed market event.
export function solveGame(pressure, cost, peerEffect) {
    if (![pressure, cost, peerEffect].every(Number.isFinite)
        || pressure < 0 || pressure > 1 || cost < 0 || cost > 1 || Math.abs(peerEffect) > 1)
        throw new RangeError('Invalid normalized payoff parameter');
    const d0 = pressure - cost;
    const d1 = d0 + peerEffect;
    const pure = [];
    if (d0 <= 0) pure.push('WW');
    if (d0 >= 0 && d1 <= 0) pure.push('WU', 'UW');
    if (d1 >= 0) pure.push('UU');

    // Both players can randomize strictly inside (0,1) only if each makes
    // the other indifferent. A flat zero gain permits every mixed pair.
    let continuum = null;
    let mixedUnwind = null;
    if (d0 === 0 && d1 === 0) continuum = 'any pair';
    else if (d0 === 0 && d1 < 0) continuum = 'one waits, other arbitrary';
    else if (d1 === 0 && d0 > 0) continuum = 'one unwinds, other arbitrary';
    else if ((d0 < 0 && d1 > 0) || (d0 > 0 && d1 < 0)) mixedUnwind = -d0 / peerEffect;
    return {
        cost, peerEffect, bestResponses: { W: response(d0), U: response(d1) },
        pure, mixedUnwind, continuum
    };
}

// Supply a single contiguous v6 segment ending at the forecast origin.
// The pressure transform is a fixed sensitivity assumption. Zero scores
// map to 1/2. The v6 stress score measures the daily log high/low range,
// and the trend score measures a 14-observation log change. Keep tau out
// of the payoff to avoid counting those measurements a second time.
export function strategy(history, threshold) {
    if (!Array.isArray(history) || !history.length || !Number.isFinite(threshold) || threshold <= 0)
        throw new RangeError('A positive threshold and a market history are required');
    for (const [i, row] of history.entries()) {
        if (!row || !Number.isSafeInteger(row.at) || row.at % 86400000 !== 0
            || (i && row.at <= history[i - 1].at) || row.block !== history[0].block
            || !Number.isFinite(row.close) || row.close <= 0 || !Number.isFinite(row.tau) || row.tau <= 0
            || ![row.trend, row.stress].every(x => Number.isFinite(x) && Math.abs(x) <= 3))
            throw new RangeError('Expected an ordered v6 market segment with valid scores');
    }
    const { at, trend, stress, tau } = history.at(-1);
    const pressure = (1 + Math.tanh((stress - trend) / 2)) / 2;
    const equilibria = costs.flatMap(c => effects.map(e => solveGame(pressure, c, e)));
    // Extremize the affine gain over the entire cost/effect rectangle
    // and all peer mixtures, including the boundaries between grid points.
    const minGain = pressure - costs.at(-1) + effects[0];
    const maxGain = pressure - costs[0] + effects.at(-1);
    const regime = minGain > 0 ? 'unwind' : maxGain < 0 ? 'wait' : 'ambiguous';
    return {
        at, trend, stress, pressure, aboveOrAtThreshold: tau >= threshold,
        regime, ambiguous: regime === 'ambiguous', minGain, maxGain, equilibria,
        assumptions: 'Two symmetric holders. W waits, U unwinds. Costs and peer effects are hypothetical.',
        counterevidence: regime === 'ambiguous'
            ? 'Changing the payoff assumptions permits different equilibrium actions.'
            : 'The same pressure follows from price history alone. Positions and leverage are unobserved.',
        falsifier: 'Test whether peak loss from the origin close over the next 15 observations is greater under unwind than wait. Compare with the continuous stress and trend scores.'
    };
}
