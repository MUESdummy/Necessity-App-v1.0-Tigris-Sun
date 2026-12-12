// Offline experimental estimator. Keep the v6 pressure ratio, fitted cutoff and
// exact signed-memory step. The analog rule below is a separate, testable model.
import { persistenceStep } from '../../lib/core/ent-forecast.ts';

const DAY = 86_400_000;
const finite = x => {
    if (!Number.isFinite(x)) throw new RangeError('Non-finite transition calculation');
    return x;
};
const positive = x => Number.isFinite(x) && x > 0;

function states(history, threshold) {
    let memory = 0;
    const result = [];
    for (const [i, row] of history.entries()) {
        const prior = history[i - 1];
        if (!row || !positive(row.tau) || !positive(row.close)
            || !Number.isSafeInteger(row.at) || Math.abs(row.at) > 8.64e15 || row.at % DAY !== 0
            || (i && (row.at <= prior.at || row.block !== prior.block))) {
            throw new RangeError('Expected positive tau and close, ordered UTC dates and a single history block');
        }
        memory = persistenceStep(memory, row.tau, threshold);
        if (i >= 2) {
            const velocity = row.tau - prior.tau;
            const acceleration = velocity - (prior.tau - history[i - 2].tau);
            result.push({ i, x: [row.tau, velocity, finite(acceleration), memory,
                Math.log(row.close) - Math.log(prior.close)] });
        }
    }
    return result;
}

function neighbors(training, current) {
    // Scale using eligible past starts alone. Each coordinate has equal weight.
    // A zero-variance coordinate supplies no discrimination. Include all ties.
    const n = training.length;
    const sd = current.map((_, j) => {
        const mean = training.reduce((s, r) => s + r.x[j], 0) / n;
        return finite(Math.sqrt(training.reduce((s, r) => s + (r.x[j] - mean) ** 2, 0) / n));
    });
    const distances = training.map(({ x }) => finite(x.reduce((s, value, j) =>
        sd[j] < 1e-12 ? s : s + ((value - current[j]) / sd[j]) ** 2, 0)));
    const cutoff = distances.slice().sort((a, b) => a - b)[Math.ceil(Math.sqrt(n)) - 1];
    return training.filter((_, i) => distances[i] <= cutoff);
}

function observedPath(history, i, horizon, threshold) {
    let peak = 0, first = 0, crossing = 0, dwell = 0, reversed = false;
    for (let step = 1; step <= horizon; step++) {
        const { tau } = history[i + step];
        peak = Math.max(peak, tau);
        if (tau >= threshold) {
            dwell++;
            if (!first) first = step;
            if (!crossing && history[i + step - 1].tau < threshold) crossing = step;
        } else if (first) reversed = true;
    }
    const grossReturn = history[i + horizon].close / history[i].close;
    if (!positive(grossReturn)) throw new RangeError('Invalid historical price ratio');
    return { first, crossing, dwell, reversed, peak, grossReturn };
}

function monteCarlo(analogs, paths, seed) {
    // Resampling complete, paired trajectories gives a numerical check against
    // exact enumeration. Never substitute the draw count for observed support.
    let hits = 0;
    const selected = new Set();
    for (let j = 0; j < paths; j++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const index = Math.floor((seed / 2 ** 32) * analogs.length);
        selected.add(index);
        if (analogs[index].first) hits++;
    }
    return { sampledDistinctPaths: selected.size, resampledProbability: hits / paths };
}

/**
 * The caller supplies one calendar-checked segment through the reference close
 * and its training-only cutoff. Units are observations (sessions or UTC days).
 * Reclassify past analog paths using this origin's fixed cutoff. Event times
 * count from step one. No future target or contemporaneous publication is read.
 * Probability is an empirical analog fraction, without calibration guarantees.
 */
export function transition(history, threshold, { horizon = 15, paths = 10_000, seed = 1, asOf } = {}) {
    if (!positive(threshold) || !Number.isInteger(horizon) || horizon < 1
        || !Number.isInteger(paths) || paths < 1 || paths > 1_000_000
        || !Number.isSafeInteger(seed) || seed < 0 || seed >= 2 ** 32
        || !Array.isArray(history) || history.length < horizon + 3) {
        throw new RangeError('Invalid cutoff, horizon, path count, seed or history length');
    }
    const rows = states(history, threshold);
    const current = history.at(-1);
    if (asOf !== undefined && current.at !== asOf) throw new RangeError('Reference close mismatch');
    const training = rows.slice(0, -horizon);
    const x = rows.at(-1).x;
    const selected = neighbors(training, x);
    let end = -1, nonOverlappingPaths = 0, matchingSide = 0;
    const above = current.tau >= threshold;
    let residence = 0;
    for (let t = history.length - 1; t >= 0 && (history[t].tau >= threshold) === above; t--) residence++;
    const analogs = selected.map(({ i }) => {
        // Chronological equal-length intervals (i, i+horizon]. Greedy selection
        // gives a maximum disjoint count, without assuming statistical independence.
        if (i >= end) { nonOverlappingPaths++; end = i + horizon; }
        if ((history[i].tau >= threshold) === above) matchingSide++;
        return observedPath(history, i, horizon, threshold);
    });
    const n = analogs.length;
    const hits = analogs.filter(a => a.first > 0);
    const probability = hits.length / n;
    const baseHits = training.filter(({ i }) => {
        for (let step = 1; step <= horizon; step++) if (history[i + step].tau >= threshold) return true;
        return false;
    }).length;
    const firstAttainmentCounts = new Array(horizon).fill(0);
    const firstCrossingCounts = new Array(horizon).fill(0);
    for (const a of analogs) {
        if (a.first) firstAttainmentCounts[a.first - 1]++;
        if (a.crossing) firstCrossingCounts[a.crossing - 1]++;
    }
    const ratios = analogs.map(a => a.grossReturn).sort((a, b) => a - b);
    const low = ratios[Math.floor((n - 1) / 2)], high = ratios[Math.floor(n / 2)];
    const medianClose = current.close * (low + (high - low) / 2);
    if (!positive(medianClose)) throw new RangeError('Invalid projected price');
    return {
        asOf: current.at, horizon, threshold, above, distance: current.tau - threshold,
        velocity: x[1], acceleration: x[2], memory: x[3], residence,
        eligiblePaths: training.length, distinctPaths: n, nonOverlappingPaths, matchingSide,
        probability, baseProbability: baseHits / training.length,
        firstAttainmentCounts, firstCrossingCounts,
        expectedStepGivenHit: hits.length ? hits.reduce((s, a) => s + a.first, 0) / hits.length : null,
        // Crossings compare to the preceding point on each original path.
        // Reversals require a future attainment and a subsequent subthreshold step.
        crossingProbability: analogs.filter(a => a.crossing).length / n,
        reversalProbability: analogs.filter(a => a.reversed).length / n,
        meanDwell: analogs.reduce((s, a) => s + a.dwell, 0) / n,
        medianClose,
        // Hold neighbors fixed. This perturbs the event definition alone.
        sensitivity: {
            lower5: analogs.filter(a => a.peak >= threshold * .95).length / n,
            higher5: analogs.filter(a => a.peak >= finite(threshold * 1.05)).length / n,
        },
        scenarios: paths, seed, ...monteCarlo(analogs, paths, seed),
    };
}
