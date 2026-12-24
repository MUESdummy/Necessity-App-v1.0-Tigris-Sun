// Node 24. From the checkout root use
// node research/pressure/2026-12-24/challenge/source_stress/verify_history.mjs "$data" .
// Optional third argument: another history.csv path or --standalone for an unpaired recomputation.
// Requires only the J08 inputs, public source modules, and frozen registry. No network.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';

const [folder, root = '.', file = new URL('./history.csv', import.meta.url)] = process.argv.slice(2);
assert(folder && process.argv.length <= 5, 'Supply the evidence folder, optional repository root and history file');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const moduleAt = async (name, digest) => {
    const path = resolve(root, 'scripts/ent-v2', name);
    assert.equal(sha(readFileSync(path)), digest, name);
    return import(pathToFileURL(path));
};
const { expand, H, maturity } = await moduleAt('engine.mjs',
    '882a77f01f0c58e52c1bd1a2e8d2318d2b89a23f9213a6801f88c4bc232dee86');
const { analogControls } = await moduleAt('analog-controls.mjs',
    '9b81088a17f89bd71766eaea365b5f2c9f2c3c84a4be835d9441a7908d1ab234');
const input = readFileSync(resolve(folder, 'inputs.json.gz'));
assert.equal(sha(input), 'b45cdc8fa5924a925ed4b038d9b4f48073dc145f5810497803390d4cc04b5d52');
const { panels } = JSON.parse(gunzipSync(input));
const roster = readFileSync(new URL('../../prospective/january/predictions.csv', import.meta.url));
assert.equal(sha(roster), '425593e878a0814ecd607b905224e355108a00a26c0b0f38a7057515eba7b505');
function plainCsv(bytes) {
    const raw = bytes.toString('utf8').trimEnd();
    assert(!raw.includes('"'), 'Only plain numeric and identifier fields supported');
    const [header, ...lines] = raw.split(/\r?\n/).map(r => r.split(','));
    assert.equal(header.length, new Set(header).size, 'Duplicate field');
    return lines.map(row => {
        assert.equal(row.length, header.length, 'Ragged CSV');
        return Object.fromEntries(header.map((k, i) => [k, row[i]]));
    });
}
const symbols = plainCsv(roster);
assert.equal(H, 15);
assert.equal(symbols.length, 18);
assert.equal(new Set(symbols.map(r => r.symbol)).size, 18);
const day = 86400000, end = 1798070400000;
const methods = ['ratioReturn', 'noChange', 'spotReturn', 'returnOnly', 'allReturns'];
const replay = new Map();
let minTraining = Infinity, maxTraining = 0;
for (const {symbol, venue, receipt, currency} of symbols) {
    const {receipt:r, rows:tape} = panels[symbol];
    assert.equal(r.instrument, symbol);
    assert.equal(r.referenceAt, end);
    assert.equal(r.evidenceHash, receipt);
    assert.equal(r.historyProvider, venue);
    assert.equal(currency, 'USD');
    assert(['Coinbase Exchange', 'Kraken'].includes(venue));
    assert(tape.every(([t, block], j) => t === end - (tape.length - j - 1) * day && block === tape[0][1]));
    const families = r.sources.map(s => s.family);
    for (let step = 24; step > 0; step--) {
        const at = end - step * H * day;
        const prefix = tape.slice(0, tape.length - step * H);
        const segment = expand(prefix, families, symbol);
        assert.equal(segment.at(-1).at, at);
        assert.equal(segment[0].block, segment.at(-1).block);
        const n = segment.length - H - 2;
        assert(n >= 120 && segment[n + 1].at + H * day === at);
        minTraining = Math.min(minTraining, n);
        maxTraining = Math.max(maxTraining, n);
        // A positive argument is mandatory for the unused memory column.
        // Vary it to verify that none of the five selected estimators uses that column.
        const first = analogControls(segment, 1, at);
        const second = analogControls(segment, 3, at);
        assert.equal(first.counts.allReturns, n);
        for (const method of methods) assert.equal(first.prices[method], second.prices[method]);
        // Access the target only after constructing both forecast vectors.
        const [target, block, actual] = tape[prefix.length - 1 + H];
        assert.equal(target, maturity(symbol, at));
        assert.equal(block, segment.at(-1).block);
        assert(actual > 0 && Number.isFinite(actual));
        const key = symbol + '/' + at;
        assert(!replay.has(key), 'Duplicate origin');
        replay.set(key, {symbol, venue, at, target, actual, prices:first.prices});
    }
}
assert.equal(replay.size, 432);
const comparisons = {};
if (file !== '--standalone') {
    const records = plainCsv(readFileSync(file));
    assert.equal(records.length, replay.size);
    const seen = new Set();
    for (const row of records) {
        const key = row.symbol + '/' + row.reference_ms;
        assert(replay.has(key) && !seen.has(key), 'Unexpected or duplicate key: ' + key);
        seen.add(key);
        const r = replay.get(key);
        if ('target_ms' in row) assert.equal(Number(row.target_ms), r.target);
        assert.equal(row.origin, new Date(r.at).toISOString().slice(0,10));
        assert.equal(Number(row.actual), r.actual);
        assert.equal(row.venue, r.venue);
        for (const method of methods) {
            const v = Number(row[method]);
            assert(Number.isFinite(v) && v > 0, method + ' missing or invalid at ' + key);
            const delta = Math.abs(v / r.prices[method] - 1);
            assert(delta <= 1e-10, method + ' mismatch at ' + key + ': ' + v + ' vs ' + r.prices[method]);
            comparisons[method] = Math.max(comparisons[method] ?? 0, delta);
        }
    }
}
const mean = a => a.reduce((s,x) => s+x, 0) / a.length;
const all = [...replay.values()];
const output = {};
for (const venue of ['all', 'Coinbase Exchange', 'Kraken']) {
    const markets = symbols.filter(s => venue === 'all' || venue === s.venue);
    const mape = {};
    for (const method of methods) {
        mape[method] = 100 * mean(markets.map(s => {
            const rows = all.filter(r => r.symbol === s.symbol);
            assert.equal(rows.length, 24);
            return mean(rows.map(r => Math.abs(r.prices[method] - r.actual) / r.actual));
        }));
    }
    output[venue] = {symbols:markets.length, mape};
}
console.log(JSON.stringify({rows:all.length, minTraining, maxTraining,
    matchedEstimates:file === '--standalone' ? 0 : methods.length * all.length,
    maxRelativeDifferences:comparisons, thresholdInvarianceChecks:methods.length*all.length,
    equalInstrumentWeights:output}, null, 2));
