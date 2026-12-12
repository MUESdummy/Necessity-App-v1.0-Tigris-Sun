import test from 'node:test';
import assert from 'node:assert/strict';
import { challengers } from '../scripts/ent-v2/challengers.mjs';
import { entState } from '../lib/core/forecast-evidence.ts';
import { modelFromPanel } from '../lib/core/ent-forecast.ts';

const families = ['risk', 'rates', 'rates', 'dollar'];
const day = 86_400_000;
// Synthetic fixtures verify equations and dates only. Include a scale break,
// repeated families, clipped transformations, and repeated and quiet signals.
function panel(n, split = n) {
    return Array.from({length:n}, (_, i) => {
        const block = Number(i >= split);
        const at = Date.UTC(2019, 0, 1) + (i + 40 * block) * day;
        const close = (block ? 400 : 35) * Math.exp(.0003 * i + .15 * Math.sin(i / 17) + .03 * Math.sin(i / 4));
        const trend = Math.cos(i / 15), flow = Math.sin(i / 10), stress = Math.sin(i / 7);
        const scores = [Math.sin(i / 11), .01, i % 100 === 0 ? 3 : 0, Math.cos(i / 14)];
        return {at, block, close, scale:.05, trend, stress, scores, x:[trend, flow, stress, ...scores],
            ...entState(trend, flow, stress, scores, families)};
    });
}
function near(value, expected) {
    assert.ok(Math.abs(value / expected - 1) < 1e-12, value+' vs '+expected);
}

test('Cholesky ablations recover production no-change, ordinary and ENT prices at every held origin', () => {
    for (const horizon of [12, 15]) {
        const rows = panel(820, 417);
        const v6 = modelFromPanel({rows, families, used:[], excluded:[]}, 153, horizon);
        assert.ok(v6.backtest.cases.length >= 12);
        for (const c of v6.backtest.cases) {
            const prefix = rows.filter(r => r.at <= c.at);
            const prices = challengers(prefix, families, c.threshold, horizon);
            assert.deepEqual(Object.keys(prices), ['noChange','standard','ratio','hinge','ent','placebo','dynamics']);
            assert.ok(Object.values(prices).every(p => Number.isFinite(p) && p > 0));
            for (const name of ['standard','ent','noChange']) near(prices[name], c[name].estimate);
        }
        const latest = challengers(rows, families, v6.state.threshold, horizon);
        near(latest.ent, v6.estimate);
        near(latest.standard, v6.comparison.standard.estimate);
    }
});

test('log ratio is invariant to a constant shift, hinge and memory can vary, placebo equals ENT at parity', () => {
    const rows = panel(450);
    const parity = challengers(rows, families, 1);
    const high = challengers(rows, families, 8);
    assert.ok(rows.every(r => r.tau < 8));
    for (const key of ['standard','ratio','placebo']) assert.equal(parity[key], high[key]);
    near(parity.placebo, parity.ent);
    near(high.ratio, high.hinge);
    assert.notEqual(parity.hinge, high.hinge);
    assert.notEqual(high.ent, high.hinge);
    assert.notEqual(high.dynamics, high.ent);
});

test('unresolved features before a break cannot change memory, training or duration after the break', () => {
    const rows = panel(190, 180);
    const expected = challengers(rows, families, 1.1);
    const altered = panel(190, 180);
    // This feature cannot have a resolved label in its block. Its price remains unchanged.
    altered[179] = {...altered[0], at:altered[179].at, close:altered[179].close};
    assert.deepEqual(challengers(altered, families, 1.1), expected);
    // The minimum training count applies after omitting cross-block labels.
    assert.throws(() => challengers(panel(149, 75), families, 1.1), /120 resolved/);
    assert.doesNotThrow(() => challengers(panel(150, 75), families, 1.1));
});

test('flat returns imply unchanged price and scaling units preserves all relative forecasts', () => {
    const rows = panel(201);
    const result = challengers(rows, families, 1.2);
    const scaled = challengers(rows.map(r => ({...r, close:8*r.close})), families, 1.2);
    const flat = challengers(rows.map(r => ({...r, close:175})), families, 1.2);
    for (const name of Object.keys(result)) {
        near(scaled[name], 8 * result[name]);
        assert.equal(flat[name], 175);
    }
});

test('malformed prefixes, inconsistent ratios and invalid origin specifications fail closed', () => {
    const rows = panel(210, 175);
    for (const patch of [
        {at:rows[208].at}, {at:rows[209].at + 1}, {block:0}, {scale:0}, {close:Infinity}, {x:[1]}, {trend:NaN},
        {tau:rows[209].tau + .01}, {scores:[]},
    ]) {
        assert.throws(() => challengers([...rows.slice(0,-1), {...rows[209], ...patch}], families, 1.1));
    }
    assert.throws(() => challengers(rows, [], 1));
    assert.throws(() => challengers(rows, families, 0));
    assert.throws(() => challengers(rows, families, Infinity));
    assert.throws(() => challengers(rows, families, 1, 13));
});
