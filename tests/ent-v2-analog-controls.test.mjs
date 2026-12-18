import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analogControls, summarize } from '../scripts/ent-v2/analog-controls.mjs';
import { transition } from '../scripts/ent-v2/transition.mjs';

function fixture(n = 21) {
    return Array.from({ length: n }, (_, i) => ({
        at: i * 86400000, block: 0, x: [0, 0, 0], tau: 1, close: 10,
    }));
}
const near = (x, y) => assert(Math.abs(x - y) < 1e-10);

test('fixed starts and known median gross returns separate spot and ratio controls', () => {
    const rows = fixture();
    // Four eligible starts, indices 2, 3, 4 and 5. All four have zero log returns.
    // Two match the final tau, and the other two match the final spot trend.
    for (const i of [2, 3]) rows[i].x[0] = -1;
    for (const i of [4, 5]) rows[i].tau = .75;
    for (let i = 17; i <= 20; i++) rows[i].close = 12 + 2 * (i - 17);
    const { prices, counts, k } = analogControls(rows, 1.3, rows[20].at);
    assert.equal(k, 2);
    assert.equal(counts.allReturns, 4);
    assert.equal(counts.returnOnly, 4);
    assert.equal(counts.ratioReturn, 2);
    assert.equal(counts.spotReturn, 2);
    assert.equal(prices.noChange, 18);
    near(prices.allReturns, 18 * 1.5);
    near(prices.returnOnly, 18 * 1.5);
    near(prices.ratioReturn, 18 * 1.3);
    near(prices.spotReturn, 18 * 1.7);
});

test('full matches duplicate the transition estimator as the origin advances', () => {
    const all = fixture(137);
    all.forEach((r, i) => {
        r.close = 80 + 5 * Math.sin(i / 3) + .13 * i;
        r.tau = .9 + .2 * Math.cos(i / 5);
        r.x = [Math.sin(i / 4), .2 * i % 2, Math.cos(i)];
    });
    for (const size of [18, 19, 80, 97, 120, 137]) {
        const segment = all.slice(0, size);
        const asOf = segment.at(-1).at;
        const t = transition(segment, 1.1, { asOf, paths: 1 });
        const a = analogControls(segment, 1.1, asOf);
        assert.equal(t.medianClose, a.prices.analog);
        assert.equal(t.distinctPaths, a.counts.analog);
        assert.equal(t.memory, a.memory);
        assert.equal(a.counts.allReturns, size - 17);
        const b = analogControls(segment, 1.4, asOf);
        for (const m of ['returnOnly', 'ratioReturn', 'spotReturn', 'withoutMemory', 'allReturns']) {
            assert.equal(a.prices[m], b.prices[m]);
        }
    }
});

test('invalid history, cross-block data and data after the cutoff cannot be scored', () => {
    const rows = fixture();
    const at = rows.at(-1).at;
    assert.throws(() => analogControls(rows, 1, rows.at(-2).at));
    assert.throws(() => analogControls(rows.slice(-17), 1, at));
    assert.throws(() => analogControls(rows, Infinity, at));
    for (const patch of [{ block: 1 }, { at: 0 }, { tau: NaN }, { close: 0 }, { x: [0, NaN, 0] }]) {
        assert.throws(() => analogControls(rows.with(4, { ...rows[4], ...patch }), 1.2, at));
    }
});

test('summaries give equal market weights despite unequal sample sizes', () => {
    const models = ['noChange', 'allReturns', 'returnOnly', 'ratioReturn', 'spotReturn', 'withoutMemory'];
    const row = (windows, error, analog) => ({
        windows, mape: { ...Object.fromEntries(models.map(m => [m, error])), analog },
    });
    const report = summarize([row(1, 8, 7), row(15, 4, 1)]);
    assert.equal(report.mape.noChange, 6);
    assert.equal(report.mape.analog, 4);
    assert.equal(report.advantage.noChange, 2);
    assert.equal(report.marketsBeaten.noChange, 2);
    assert.equal(report.windows, 16);
    assert.throws(() => summarize([]));
});
