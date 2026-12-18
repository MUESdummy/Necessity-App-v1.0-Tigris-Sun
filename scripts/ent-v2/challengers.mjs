// Independent point-price reconstruction on one dated, already aligned v6 prefix.
// No production regression or search for a winning threshold is invoked here.
import { entState } from '../../lib/core/forecast-evidence.ts';

const decay = Math.exp(-Math.log(2) / 7);
const clip = (value, limit) => Math.min(limit, Math.max(-limit, value));
const positive = x => Number.isFinite(x) && x > 0;

function validate(row, prev, families) {
    if (!row || !Number.isSafeInteger(row.at) || row.at % 86_400_000 !== 0 || Math.abs(row.at) > 8.64e15
        || !Number.isSafeInteger(row.block)
        || row.block < 0 || (prev && (row.at <= prev.at || row.block < prev.block))) {
        throw new Error('Invalid chronology or reused observation block');
    }
    if (!positive(row.close) || !positive(row.scale) || !positive(row.tau)
        || !Array.isArray(row.x) || !Array.isArray(row.scores)
        || row.x.length !== 3 + families.length || row.scores.length !== families.length
        || row.x[0] !== row.trend || row.x[2] !== row.stress) {
        throw new Error('Missing or inconsistent panel fields');
    }
    for (let j = 0; j < row.x.length; j++) {
        if (!Number.isFinite(row.x[j]) || Math.abs(row.x[j]) > 3
            || (j >= 3 && row.x[j] !== row.scores[j - 3])) {
            throw new Error('Malformed normalized evidence');
        }
    }
    const state = entState(row.trend, row.x[1], row.stress, row.scores, families);
    if (Math.abs(row.tau - state.tau) > 1e-12) throw new Error('Inconsistent coherence ratio');
}

// Solve (Z'Z/n + .18 I)b = Z'(y - mean(y))/n by Cholesky decomposition.
// v6 uses Gaussian elimination. Each subset gets its own coefficients.
function solveSubset(gram, rhs, columns) {
    const n = columns.length;
    const lower = Array.from({length:n}, () => new Float64Array(n));
    const b = new Float64Array(n);
    for (let i = 0; i < n; i++) {
        for (let j = 0; j <= i; j++) {
            let value = gram[columns[i]][columns[j]];
            for (let k = 0; k < j; k++) value -= lower[i][k] * lower[j][k];
            if (i === j && !(value > 0)) throw new Error('Invalid ridge pivot');
            lower[i][j] = i === j ? Math.sqrt(value) : value / lower[j][j];
        }
        let value = rhs[columns[i]];
        for (let k = 0; k < i; k++) value -= lower[i][k] * b[k];
        b[i] = value / lower[i][i];
    }
    for (let i = n - 1; i >= 0; i--) {
        for (let k = i + 1; k < n; k++) b[i] -= lower[k][i] * b[k];
        b[i] /= lower[i][i];
    }
    return b;
}

// Column transforms depend only on the training rows for that column. The
// covariance submatrices therefore reproduce fitting the subsets separately.
function fit(training, y, current, reference, scale) {
    const n = y.length, p = current.length;
    const center = new Float64Array(p), sd = new Float64Array(p), zMean = new Float64Array(p);
    const yMean = y.reduce((s, v) => s + v, 0) / n;
    for (const row of training) for (let j = 0; j < p; j++) center[j] += row[j];
    for (let j = 0; j < p; j++) center[j] /= n;
    for (const row of training) for (let j = 0; j < p; j++) sd[j] += (row[j] - center[j]) ** 2;
    for (let j = 0; j < p; j++) sd[j] = Math.max(.1, Math.sqrt(sd[j] / n));
    const standardize = (x, j) => clip((x - center[j]) / sd[j], 5);
    for (const row of training) {
        for (let j = 0; j < p; j++) {
            row[j] = standardize(row[j], j);
            zMean[j] += row[j];
        }
    }
    for (let j = 0; j < p; j++) zMean[j] /= n;
    const gram = Array.from({length:p}, () => new Float64Array(p));
    const rhs = new Float64Array(p);
    for (let i = 0; i < n; i++) {
        const z = training[i];
        for (let j = 0; j < p; j++) {
            z[j] -= zMean[j];
            rhs[j] += z[j] * (y[i] - yMean);
            for (let k = 0; k <= j; k++) gram[j][k] += z[j] * z[k];
        }
    }
    for (let j = 0; j < p; j++) {
        rhs[j] /= n;
        for (let k = 0; k <= j; k++) gram[j][k] /= n;
        gram[j][j] += .18;
    }
    return columns => {
        // All selectors use strictly ascending indices, so only the lower triangle is needed.
        const b = solveSubset(gram, rhs, columns);
        let loc = yMean;
        columns.forEach((j, i) => { loc += b[i] * (standardize(current[j], j) - zMean[j]); });
        const price = reference * Math.exp(scale * clip(loc, 6));
        if (!positive(price)) throw new Error('Nonfinite or degenerate point forecast');
        return price;
    };
}

/**
 * Supply every DailyFeatures row through the origin inclusive and the threshold
 * fitted at that origin from resolved training observations. The caller owns
 * vintage, exchange calendar and threshold provenance. No label crosses a gap.
 * A unit of time is one observation (daily close or listed-market session).
 */
export function challengers(rows, families, threshold, horizon = 15) {
    if (!Array.isArray(rows) || ![12, 15].includes(horizon) || !positive(threshold)
        || !Array.isArray(families) || !families.length
        || [...families].some(f => typeof f !== 'string' || !f.trim() || f === 'spot')) {
        throw new Error('Invalid origin specification');
    }
    const training = [], y = [];
    let memory = 0, parityMemory = 0, residence = 0, current;
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i], prev = rows[i - 1], older = rows[i - 2];
        validate(row, prev, families);
        const consecutive = prev?.block === row.block;
        if (!consecutive) memory = parityMemory = 0;
        const distance = row.tau - threshold;
        const velocity = consecutive ? row.tau - prev.tau : 0;
        const acceleration = older?.block === row.block ? velocity - (prev.tau - older.tau) : 0;
        const side = distance >= 0 ? 1 : -1;
        residence = consecutive && Math.sign(residence) === side ? residence + side : side;
        memory = decay * memory + (1 - decay) * Math.tanh(distance);
        parityMemory = decay * parityMemory + (1 - decay) * Math.tanh(row.tau - 1);
        // log(tau / threshold) centered at a fixed origin equals centered log(tau).
        // Only the hinge and memory depend on the cutoff in the original v6 fit.
        const ratio = Math.log(row.tau);
        // Centered distance is also just centered tau. Residence and memory
        // retain cutoff dependence. Differences use zero at unavailable boundaries.
        const features = [...row.x, ratio, Math.max(0, ratio - Math.log(threshold)), memory * row.trend,
            distance, velocity, acceleration, side * Math.log1p(Math.abs(residence)), memory,
            Math.max(0, ratio), parityMemory * row.trend];
        const target = rows[i + horizon];
        if (target?.block === row.block) {
            const label = Math.log(target.close / row.close) / row.scale;
            if (!Number.isFinite(label)) throw new Error('Invalid target return');
            training.push(features);
            y.push(clip(label, 8));
        }
        if (i === rows.length - 1) current = features;
    }
    if (y.length < 120) throw new Error('Need 120 resolved training observations');
    const last = rows.at(-1), p = last.x.length;
    const price = fit(training, y, current, last.close, last.scale);
    const first = n => Array.from({length:n}, (_, i) => i);
    return {
        noChange: last.close,
        standard: price(first(p)),
        ratio: price(first(p + 1)),
        hinge: price(first(p + 2)),
        ent: price(first(p + 3)),
        // Fixed parity cutoff tau = 1. This is a comparator, not the zero-input ratio (.8).
        placebo: price([...first(p + 1), p + 8, p + 9]),
        dynamics: price(first(p + 8)),
    };
}
