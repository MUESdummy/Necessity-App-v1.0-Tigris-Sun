// Exploratory follow-up selected AFTER seeing the December 12 shadow results.
// This is a paired diagnostic on the same windows, never a new validation sample.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { marketField } from '../../lib/core/forecast-markets.ts';
import { H, date, expand, fitBoundary, hash, maturity } from './engine.mjs';
import { evidenceAudit } from './evidence.mjs';

const sets = {
    returnOnly: [4], ratioReturn: [0, 4], spotReturn: [5, 6, 7, 4],
    withoutMemory: [0, 1, 2, 4], analog: [0, 1, 2, 3, 4],
};
const methods = ['noChange', 'allReturns', ...Object.keys(sets)];
const avg = data => data.reduce((s, x) => s + x, 0) / data.length;
const fields = fn => Object.fromEntries(methods.map(method => [method, fn(method)]));
const decay = Math.exp(-Math.log(2) / 7);
const positive = v => Number.isFinite(v) && v > 0;

function projectedPrice(price, returns) {
    const ordered = returns.slice().sort((a, b) => a - b);
    const lo = ordered[Math.floor((ordered.length - 1) / 2)];
    const hi = ordered[Math.floor(ordered.length / 2)];
    const forecast = price * (lo + (hi - lo) / 2);
    assert(positive(forecast));
    return forecast;
}

// Independently reproduce the full estimator and all restricted estimators.
// Caller gives the single calendar-checked segment ending at the origin, and
// the v6 boundary fitted only to resolved data in the prefix.
export function analogControls(segment, threshold, asOf) {
    assert(positive(threshold) && segment.length >= H + 3);
    const current = segment.at(-1);
    assert.equal(current.at, asOf);
    let memory = 0;
    const x = [];
    for (const [i, row] of segment.entries()) {
        const prior = segment[i - 1];
        assert(row.block === current.block && Number.isSafeInteger(row.at)
            && row.at % 86400000 === 0 && (!i || prior.at < row.at));
        assert(positive(row.tau) && positive(row.close));
        assert(row.x.length >= 3 && row.x.slice(0, 3).every(Number.isFinite));
        memory = decay * memory + (1 - decay) * Math.tanh(row.tau - threshold);
        if (i < 2) continue;
        const velocity = row.tau - prior.tau;
        const acceleration = velocity - (prior.tau - segment[i - 2].tau);
        x.push([row.tau, velocity, acceleration, memory,
            Math.log(row.close) - Math.log(prior.close), ...row.x.slice(0, 3)]);
    }
    const prediction = x.at(-1);
    const training = x.slice(0, -H);
    const n = training.length, k = Math.ceil(Math.sqrt(n));
    const gross = training.map((_, j) => {
        const i = j + 2;
        const value = segment[i + H].close / segment[i].close;
        assert(segment[i + H].at <= asOf && positive(value));
        return value;
    });
    const parts = prediction.map((v, j) => {
        const values = training.map(row => row[j]);
        const mean = avg(values);
        const sd = Math.sqrt(avg(values.map(t => (t - mean) ** 2)));
        assert(Number.isFinite(sd) && Number.isFinite(v));
        return values.map(t => sd < 1e-12 ? 0 : ((t - v) / sd) ** 2);
    });
    const prices = { noChange: current.close, allReturns: projectedPrice(current.close, gross) };
    const counts = { allReturns: n };
    for (const [method, cols] of Object.entries(sets)) {
        const distances = training.map((_, i) => cols.reduce((s, j) => s + parts[j][i], 0));
        assert(distances.every(Number.isFinite));
        const limit = distances.slice().sort((a, b) => a - b)[k - 1];
        const selected = gross.filter((_, i) => distances[i] <= limit);
        counts[method] = selected.length;
        prices[method] = projectedPrice(current.close, selected);
    }
    return { prices, counts, k, memory };
}

export function summarize(markets) {
    assert(markets.length);
    const mape = fields(m => avg(markets.map(r => r.mape[m])));
    const advantage = fields(m => mape[m] - mape.analog);
    const marketsBeaten = fields(m => markets.filter(r => r.mape.analog < r.mape[m]).length);
    const marketsTied = fields(m => markets.filter(r => r.mape.analog === r.mape[m]).length);
    return { markets: markets.length, windows: markets.reduce((n, m) => n + m.windows, 0),
        mape, advantage, marketsBeaten, marketsTied };
}

function compare(folder, csvFile) {
    const decisions = readFileSync(join(folder, 'decisions.json'));
    const bytes = readFileSync(csvFile);
    assert.equal(hash(decisions), 'e9a912f95615178fe969a0466638e9f43a273d94f5cc6014758bd38d94f5fcf4');
    assert.equal(hash(bytes), '3e60a535002f1c27ecf5eeecb8ab44d2d57d32f6362349071e3c083d20d07f87');
    const [header, ...lines] = bytes.toString().trimEnd().split('\n');
    const keys = header.split(',');
    const cases = lines.map(line => {
        const values = line.split(',');
        assert.equal(values.length, keys.length);
        return Object.fromEntries(keys.map((field, i) => [field, values[i]]));
    });
    const markets = [];
    let index = 0;
    for (const { symbol, panelHash, status } of JSON.parse(decisions)) {
        if (status !== 200) continue;
        const { rows: tape, receipt } = JSON.parse(readFileSync(join(folder, symbol + '.json')));
        assert.equal(receipt.instrument, symbol);
        assert.equal(hash(JSON.stringify(tape)), panelHash);
        evidenceAudit(receipt, Date.parse('2026-12-12'));
        const families = receipt.sources.map(r => r.family);
        const rows = expand(tape, families, symbol);
        const losses = [];
        let previous = 0;
        for (const check of receipt.backtest.cases) {
            const at = check.at;
            assert(previous <= at);
            const end = rows.findIndex(r => r.at === at);
            assert(end >= 0);
            const prefix = rows.slice(0, end + 1);
            const segment = prefix.slice(prefix.findLastIndex(r => r.block !== prefix.at(-1).block) + 1);
            const threshold = fitBoundary(prefix, families);
            const { prices, counts, memory } = analogControls(segment, threshold, at);
            // Only now access the future and compare to the original archived row.
            const target = maturity(symbol, at);
            const final = rows[end + H];
            assert(final.block === segment.at(-1).block && final.at === target);
            const c = cases[index++];
            assert(c.symbol === symbol && c.origin === date(at) && c.target === date(target));
            assert(final.close === +c.actual && final.close === check.actual && check.resolvesAt === target);
            assert(threshold === +c.threshold && segment.at(-1).tau === +c.tau);
            assert(prices.noChange === +c.reference && prices.noChange === +c.noChange);
            assert(counts.analog === +c.distinct && prices.analog === +c.analog && memory === +c.memory);
            losses.push(fields(m => Math.abs(prices[m] - final.close) / final.close));
            previous = target;
        }
        assert(losses.length);
        markets.push({ symbol, group: marketField(symbol), windows: losses.length,
            mape: fields(m => 100 * avg(losses.map(r => r[m]))) });
    }
    assert.equal(index, cases.length);
    assert.equal(index, 696);
    assert.equal(markets.length, 35);
    const groups = Object.fromEntries(['crypto', 'equities', 'etfs'].map(group =>
        [group, summarize(markets.filter(m => m.group === group))]));
    return {
        status: 'Exploratory follow-up after inspecting the shadow results. No new observations or promotion.',
        source: { decisions: hash(decisions), cases: hash(bytes) },
        scope: 'Original 15-period windows, historical input vintages potentially revised. Equal market weights within each summary.',
        estimator: 'Median gross return times current close. Start at index two of the uninterrupted block, end outcomes by the origin. Standardize on eligible starts. Use ceil(sqrt(n)) nearest starts including ties, except allReturns and noChange.',
        inputs: ['tau', 'velocity', 'acceleration', 'seven-step threshold memory', 'one-step log price return', 'trend', 'turnover', 'stress'],
        zeroBasedColumns: sets,
        diagnostic: 'MAPE in percent. Advantage equals control minus full analog in percentage points. Markets beaten and tied compare the full analog to each control. Shared dates can induce dependent errors.',
        summary: summarize(markets), groups, markets,
    };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    assert.equal(process.argv.length, 4, 'Supply the replay panel directory and original cases.csv');
    console.log(JSON.stringify(compare(...process.argv.slice(2)), null, 2));
}
