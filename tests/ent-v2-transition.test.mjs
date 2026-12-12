import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transition } from '../scripts/ent-v2/transition.mjs';

const day = 86_400_000;
const history = (values, prices = []) => values.map((tau, i) =>
    ({ at: i * day, tau, close: prices[i] ?? 10 }));
const near = (value, expected) => assert.ok(Math.abs(value - expected) < 1e-12,
    `${value} != ${expected}`);

test('signed persistence agrees with the constant forcing solution and decays once per observation', () => {
    for (const tau of [.35, 1.2, 1.65]) {
        const observations = history(Array(56).fill(tau));
        // Session calendar gaps are allowed inside a previously validated block.
        observations[55].at += 2 * day;
        const t = transition(observations, 1.2);
        near(t.memory, Math.tanh(tau - 1.2) * (1 - 2 ** (-56 / 7)));
        near(t.distance, tau - 1.2);
        assert.equal(t.velocity, 0);
        assert.equal(t.acceleration, 0);
        assert.equal(t.residence, 56);
        assert.equal(t.probability, Number(tau >= 1.2));
        assert.equal(t.crossingProbability, 0);
        assert.equal(t.expectedStepGivenHit, tau >= 1.2 ? 1 : null);
        assert.equal(t.reversalProbability, 0);
        assert.equal(t.meanDwell, tau >= 1.2 ? 15 : 0);
    }
});

test('tied starts enumerate paired paths exactly, with crossings distinct from attainment and dwell', () => {
    // All four eligible states have tau=2, zero memory and identical derivatives.
    // Their next two tau values are (2,2), (2,2), (2,1), (1,2).
    const obs = history([2, 2, 2, 2, 2, 2, 1, 2], [10, 10, 10, 10, 10, 10, 14, 8]);
    const t = transition(obs, 2, { horizon: 2 });
    assert.equal(t.eligiblePaths, 4);
    assert.equal(t.distinctPaths, 4);
    assert.equal(t.nonOverlappingPaths, 2);
    assert.equal(t.matchingSide, 4);
    assert.deepEqual(t.firstAttainmentCounts, [3, 1]);
    assert.deepEqual(t.firstCrossingCounts, [0, 1]);
    assert.equal(t.expectedStepGivenHit, 1.25);
    assert.equal(t.probability, 1);
    assert.equal(t.baseProbability, 1);
    assert.equal(t.crossingProbability, .25);
    assert.equal(t.reversalProbability, .25);
    assert.equal(t.meanDwell, 1.5);
    assert.equal(t.residence, 1);
    assert.equal(t.velocity, 1);
    assert.equal(t.acceleration, 2);
    assert.equal(t.medianClose, 8); // Median of the gross returns 1, 1, 1.4, .8 times 8.
    assert.deepEqual(t.sensitivity, { lower5: 1, higher5: 0 });
});

test('a historical origin on threshold does not count as a future attainment by itself', () => {
    const t = transition(history([1, 1, 2, 1, 1]), 2, { horizon: 2 });
    assert.equal(t.probability, 0);
    assert.equal(t.baseProbability, 0);
    assert.deepEqual(t.firstAttainmentCounts, [0, 0]);
    assert.equal(t.expectedStepGivenHit, null);
});

test('conditional starts are chosen by state, excluding every unresolved outcome', () => {
    // A run below the threshold builds increasingly negative memory. Only
    // memory distinguishes the four eligible starts; the latest two are closest.
    const obs = history([1, 1, 1, 1, 1, 1, 2, 1], [10, 10, 10, 10, 10, 10, 11, 13]);
    const t = transition(obs, 2, { horizon: 2 });
    assert.equal(t.eligiblePaths, 4);
    assert.equal(t.distinctPaths, 2);
    assert.equal(t.nonOverlappingPaths, 1);
    assert.equal(t.probability, 1);
    assert.equal(t.baseProbability, .5);
    near(t.medianClose, 13 * 1.2);
    const scaled = transition(obs.map(r => ({ ...r, close: r.close * 2 })), 2, { horizon: 2 });
    near(scaled.medianClose, 2 * t.medianClose);
    assert.equal(scaled.probability, t.probability);
});

test('all 256 binary paths of length eight agree with direct event accounting', () => {
    for (let pattern = 0; pattern < 256; pattern++) {
        const values = Array.from({ length: 8 }, (_, i) => 1 + ((pattern >> i) & 1));
        const t = transition(history(values), 2, { horizon: 2, paths: 1 });
        const hits = [2, 3, 4, 5].filter(i => values.slice(i + 1, i + 3).includes(2));
        const sum = arr => arr.reduce((s, n) => s + n, 0);
        assert.equal(t.baseProbability, hits.length / 4);
        assert.equal(t.probability, sum(t.firstAttainmentCounts) / t.distinctPaths);
        assert.equal(t.crossingProbability, sum(t.firstCrossingCounts) / t.distinctPaths);
        assert.ok(t.reversalProbability <= t.probability && t.crossingProbability <= t.probability);
        assert.ok(t.probability <= t.meanDwell && t.meanDwell <= 2 * t.probability);
        assert.ok(t.sensitivity.lower5 >= t.probability && t.sensitivity.higher5 <= t.probability);
        assert.ok(t.nonOverlappingPaths >= 1 && t.nonOverlappingPaths <= 2);
    }
});

test('resampling checks Monte Carlo reproducibility without multiplying historical evidence', () => {
    const obs = history([1, 2, 1, 2, 1, 1]);
    const t = transition(obs, 2, { horizon: 2 });
    assert.deepEqual(t, transition(obs, 2, { horizon: 2, seed: 1, paths: 10_000 }));
    assert.ok(Math.abs(t.resampledProbability - .5) < .02);
    assert.equal(t.probability, .5);
    assert.equal(t.scenarios, 10_000);
    assert.equal(t.sampledDistinctPaths, 2);
    assert.equal(t.distinctPaths, 2);
    const once = transition(obs, 2, { horizon: 2, seed: 123, paths: 1 });
    assert.equal(once.probability, t.probability);
    assert.equal(once.medianClose, t.medianClose);
    assert.equal(once.sampledDistinctPaths, 1);
});

test('invalid clocks, broken segments, degenerate prices or contradictory settings stop calculation', () => {
    const obs = history([1, 2, 3, 2, 2, 3]);
    const run = (rows, threshold = 2, options = {}) =>
        transition(rows, threshold, { horizon: 2, ...options });
    for (const patch of [{ at: 0 }, { at: 1 }, { at: day }, { block: 1 }, { close: 0 },
        { close: Infinity }, { tau: NaN }, { tau: -1 }, { tau: Number.MAX_VALUE }]) {
        assert.throws(() => run(obs.with(2, { ...obs[2], ...patch })), RangeError);
    }
    for (const opt of [{ asOf: 4 * day }, { seed: -1 }, { seed: 2 ** 32 }, { horizon: 0 },
        { paths: 1.5 }, { paths: 0 }, { paths: 1_000_001 }, { horizon: 4 }]) {
        assert.throws(() => run(obs, 2, opt), RangeError);
    }
    assert.throws(() => run(obs, 0), RangeError);
    assert.throws(() => run(obs.with(2, null)), RangeError);
    assert.equal(run(obs, 2, { asOf: 5 * day }).asOf, 5 * day);
});
