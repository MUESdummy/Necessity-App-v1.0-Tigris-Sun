import test from 'node:test';
import assert from 'node:assert/strict';
import {compactPanel} from '../../lib/core/copper-research.ts';
import {ENT_MODEL, modelFromPanel} from '../../lib/core/ent-forecast.ts';
import {entState, EU_SURVEY, FRED_LENSES, GEOPOLITICS} from '../../lib/core/forecast-evidence.ts';
import {listingMaturity, listingReference, shiftListingSession} from '../../lib/core/listing-sessions.ts';
import {withinTwelvePercent} from '../../lib/core/forecast-outcome.ts';
import {DAY} from '../../lib/core/trial.ts';
import {evaluate} from './candidates.mjs';

// Deterministic protocol fixture only. No generated value is saved or scored as evidence.
function fixture(listed = false) {
    const anchor = Date.UTC(2025, 7, 3); // Sunday
    const instrument = listed ? 'SPY' : 'BTC';
    const referenceAt = listed ? listingReference(instrument, anchor) : anchor;
    const issuedAt = anchor + 3600000;
    const lenses = [...FRED_LENSES.slice(0, 7), GEOPOLITICS, EU_SURVEY];
    const families = lenses.map(s => s.family);
    const rows = Array.from({length:660}, (_, i) => {
        const offset = i - 659 - (listed && i < 250 ? 35 : 0);
        const at = listed ? shiftListingSession('US', referenceAt - DAY, offset) + DAY : referenceAt + offset * DAY;
        const trend = Math.sin(i/28), volume = Math.cos(i/19), stress = Math.sin(i/37);
        const scores = lenses.map((_, k) => Math.sin(i/(k + 11)));
        return {at, block:listed && i >= 250 ? 1 : 0, close:100*Math.exp(.0008*i + trend*.12 + volume*.04),
            scale:.035, trend, stress, scores, x:[trend, volume, stress, ...scores],
            ...entState(trend, volume, stress, scores, families)};
    });
    const used = lenses.map((s, k) => ({...s, retrievedAt:issuedAt - 1000,
        latest:referenceAt - s.lag*DAY, score:rows.at(-1).scores[k]}));
    const result = modelFromPanel({rows, used, families, excluded:[]}, listed ? 0x4e454e54 : undefined, 15);
    return {rows:compactPanel(rows), receipt:{...result, model:ENT_MODEL, instrument, days:15, issuedAt,
        maturesAt:listed ? listingMaturity(instrument, referenceAt) : referenceAt + 15*DAY}};
}

function series(panel, id = 'test', k = 3, control = false) {
    return {id, family:id, control, capturedAt:panel.receipt.issuedAt - 100, maxAgeDays:0,
        points:panel.rows.map(([at], i) => [at, Math.cos(i/k)])};
}

const panel = fixture();
const signal = series(panel);
const one = evaluate(panel, [signal]);
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-11, String(a) + ' vs ' + b);

test('an archive outage still permits a core-only replay without copied challengers', () => {
    const replay = evaluate(JSON.parse(JSON.stringify(panel)), []);
    assert.deepEqual(Object.keys(replay.models), ['ent', 'standard', 'noChange']);
    assert.deepEqual(replay.variants, {});
    for (const name of Object.keys(replay.models)) {
        assert.deepEqual(replay.models[name], one.models[name]);
        assert.deepEqual(replay.history[name], one.history[name]);
    }
});

test('reproduces every disjoint core, matched regression and unchanged forecast at full precision', () => {
    const {receipt:r} = panel;
    assert.ok(r.backtest.rollingOrigins.count > r.backtest.cases.length);
    assert.deepEqual(one.models.ent, {estimate:r.estimate, lower:r.lower, upper:r.upper});
    assert.deepEqual(one.origins, r.backtest.cases.map(c => [c.at, c.resolvesAt]));
    for (const key of ['ent', 'standard', 'noChange']) {
        if (key !== 'ent') assert.deepEqual(one.models[key], r.comparison[key]);
        for (const [metric, value] of Object.entries(r.backtest[key])) assert.equal(one.history[key][metric], value);
        const cases = r.backtest.cases;
        assert.equal(one.history[key].jointHits, cases.filter(c => c[key].lower <= c.actual && c.actual <= c[key].upper
            && withinTwelvePercent(c[key].estimate, c.actual)).length);
        close(one.history[key].width, cases.reduce((s, c) => s + (c[key].upper - c[key].lower)/c.reference, 0)/cases.length);
        close(one.history[key].mae, cases.reduce((s, c) => s + Math.abs(c[key].estimate - c.actual), 0)/cases.length);
    }
});

test('independent core augmentation reproduces the challenger and paired stability diagnostics', () => {
    const families = [...panel.receipt.sources.map(s => s.family), signal.family];
    const rows = panel.rows.map(([at, block, close, scale, trend, volume, stress, ...scores], i) => {
        scores.push(Math.cos(i/3));
        return {at, block, close, scale, trend, stress, scores, x:[trend, volume, stress, ...scores],
            ...entState(trend, volume, stress, scores, families)};
    });
    const result = modelFromPanel({rows, used:[], families, excluded:[]}, 0x4e454e54, 15);
    assert.equal(one.models.add_test.estimate, result.estimate);
    assert.deepEqual(one.models.linear_test, result.comparison.standard);
    assert.deepEqual(one.variants.add_test.state, result.state);
    assert.equal(one.history.add_test.intervalLoss, result.backtest.ent.intervalLoss);
    assert.equal(one.history.add_test.mape, result.backtest.ent.mape);
    const d = result.backtest.cases.map((c, i) => 100 * (Math.abs(c.ent.estimate - c.actual)
        - Math.abs(panel.receipt.backtest.cases[i].ent.estimate - c.actual))/c.actual);
    const sum = d.reduce((a, b) => a + b, 0), mid = Math.floor(d.length/2);
    const q = one.history.add_test.paired.ent;
    close(q.mapeDelta, sum/d.length);
    close(q.earlyMapeDelta, d.slice(0, mid).reduce((a,b) => a+b, 0)/mid);
    close(q.lateMapeDelta, d.slice(mid).reduce((a,b) => a+b, 0)/(d.length - mid));
    close(q.looMinMapeDelta, (sum - Math.max(...d))/(d.length-1));
    close(q.looMaxMapeDelta, (sum - Math.min(...d))/(d.length-1));
    assert.equal(q.wins + q.ties + q.losses, d.length);
    assert.equal(one.history.add_test.paired.linear_test.mapeDelta, result.backtest.ent.mape - result.backtest.standard.mape);
});

test('later releases cannot change earlier windows or leak across the panel cutoff', () => {
    const afterClose = structuredClone(signal);
    afterClose.points.push([panel.receipt.referenceAt + 1, -3]);
    assert.deepEqual(evaluate(panel, [afterClose]), one);
    const atClose = structuredClone(signal);
    atClose.points.at(-1)[1] = -3;
    const changed = evaluate(panel, [atClose]);
    assert.deepEqual(changed.history, one.history);
    assert.notEqual(changed.models.add_test.estimate, one.models.add_test.estimate);
    assert.deepEqual(changed.models.ent, one.models.ent);
});

test('an as-of carry is bounded by the last known release and the exact age limit', () => {
    const delayed = series(panel);
    delayed.points[260][0]++;
    delayed.maxAgeDays = 1;
    const expected = series(panel);
    expected.points[260][1] = expected.points[259][1];
    const result = evaluate(panel, [delayed]);
    assert.deepEqual(result, evaluate(panel, [expected]));
    assert.notEqual(result.history.add_test.mape, one.history.add_test.mape);
    delayed.points[259][0]--;
    assert.equal(evaluate(panel, [delayed]).exclusions[0].reason, 'stale-or-interrupted-history');
});

test('combination fixes the family order, excludes the control and fails closed on protocol drift', () => {
    const inputs = [
        ['treasury-pressure', 'fiscal', 3, 7],
        ['thermal-pressure', 'climate', 10, 3],
        ['rain-pressure', 'climate', 10, 3],
        ['epa-proposals', 'policy', 3, 3],
        ['policy-funding-cascade', 'interaction', 3, 7],
        ['seismic-control', 'geophysics', 3, 3],
    ].map(([id, family, lagDays, maxAgeDays], i) => ({...series(panel, id, 3 + i, i === 5),
        family, lagDays, maxAgeDays}));
    const result = evaluate(panel, inputs.slice().reverse());
    assert.deepEqual(result.variants.add_all.signals, inputs.slice(0, 5).map(s => s.id));
    assert.equal(result.variants['linear_seismic-control'].control, true);
    assert.deepEqual(result.variants.add_all.signals, result.variants.linear_all.signals);
    assert.equal(result.history.add_all.count, result.history.ent.count);
    assert.deepEqual(result.exclusions, []);
    inputs[2].lagDays = 0;
    const drift = evaluate(panel, inputs);
    assert.equal(drift.models.add_all, undefined);
    assert.deepEqual(drift.exclusions.map(v => v.reason), ['signal-protocol-mismatch','incomplete-combination']);
});

test('rejects invalid, stale, incomplete and postdated inputs without changing cohorts', () => {
    const bad = ['late','duplicate','future','short','gap','bad','flat','invalid'].map(id => series(panel, id));
    bad[0].capturedAt = panel.receipt.issuedAt + 1;
    bad[1].points[50][0] = bad[1].points[49][0];
    bad[2].capturedAt = panel.receipt.referenceAt - 1;
    bad[3].points.shift();
    bad[4].points.splice(200, 1);
    bad[5].points[30][1] = NaN;
    bad[6].points.forEach(p => p[1] = 0);
    bad[7].maxAgeDays = -1;
    const result = evaluate(panel, [signal, ...bad]);
    assert.deepEqual(result.models, one.models);
    assert.deepEqual(result.exclusions.map(v => v.reason), ['missing-or-late-capture','invalid-or-unordered-point',
        'stale-or-interrupted-history','insufficient-history','stale-or-interrupted-history',
        'invalid-or-unordered-point','constant-series','invalid-signal-metadata','incomplete-combination']);
    assert.throws(() => evaluate(panel, [signal, signal]), /duplicate signal/);
});

test('corrupted prices, dates, source snapshots, model state and historical forecasts halt replay', () => {
    for (const [alter, error] of [
        [p => p.rows[10][0] += DAY, /Gap/],
        [p => p.rows[11][3] = 0, /Invalid compact/],
        [p => p.rows[12][8] = Infinity, /Invalid compact/],
        [p => p.receipt.issuedAt += DAY, /cutoff/],
        [p => p.receipt.maturesAt += DAY, /maturity/],
        [p => p.receipt.sources[0].retrievedAt += DAY, /core source/],
        [p => p.receipt.sources[0].latest -= 365*DAY, /core source/],
        [p => p.receipt.sources.pop(), /core evidence/],
        [p => p.receipt.backtest.cases[1].ent.lower += 1, /Core replay/],
        [p => p.receipt.backtest.rollingOrigins.jointHits -= 1, /Core replay/],
        [p => p.receipt.backtest.rollingOrigins.pointErrorPercent += .01, /Core replay/],
        [p => p.receipt.state.threshold += .01, /Core replay/],
    ]) {
        const changed = structuredClone(panel);
        alter(changed);
        assert.throws(() => evaluate(changed, []), error);
    }
});

test('exchange calendars count trading sessions and preserve breaks', () => {
    const listed = fixture(true);
    const result = evaluate(listed, [series(listed)]);
    assert.ok(result.origins.every(([at, end]) => end === listingMaturity('SPY', at)));
    listed.rows.forEach(r => r[1] = 0);
    assert.throws(() => evaluate(listed, []), /Gap/);
});
