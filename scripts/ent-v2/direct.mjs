// Isolated non-commercial research. Coin Metrics Community Data, CC BY-NC 4.0.
// https://docs.coinmetrics.io/network-data/network-data-overview/transactions/transactions
// TxCnt counts initiated transactions. Machines, failed attempts and transactions without
// transfers can count. It does not measure people, economic value or a purchase decision.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import { MARKETS, VERIFIED_MARKETS } from '../../lib/core/forecast-markets.ts';
import { CHANGE_DAYS, ONCHAIN, trailingScores } from '../../lib/core/forecast-evidence.ts';

const DAY = 86400000;
const start = '2023-06-01', end = '2026-12-11';
const first = Date.parse(start), last = Date.parse(end);
const base = 'https://community-api.coinmetrics.io/v4/';
const assets = [...VERIFIED_MARKETS].map(s => s.toLowerCase());
const identity = base + 'reference-data/assets?assets=' + assets.join(',') + '&page_size=100';
const hash = value => createHash('sha256').update(value).digest('hex');
// No credentials. A restricted series in a mixed request can hide the others.
const groups = [];
for (let i = 0; i < assets.length; i += 7) {
    const batch = assets.slice(i, i + 7);
    groups.push(batch.filter(a => a !== 'sol'));
    if (batch.includes('sol')) groups.push(['sol']);
}
const metricURL = group => base + 'timeseries/asset-metrics?assets=' + group.join(',')
    + '&metrics=TxCnt&frequency=1d&start_time=' + start + '&end_time=' + end
    + '&page_size=10000&ignore_unsupported_errors=true';
const requests = [identity, ...groups.map(metricURL)];
const fileFor = (folder, url) => join(folder, hash(url) + '.json');

// The folder must be new. Replays never fetch, backfill, or write observations.
async function collect(folder) {
    mkdirSync(folder);
    for (const url of requests) {
        const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30_000) });
        const body = await response.text();
        if (![200, 403].includes(response.status)) throw new Error('Collection interrupted at HTTP ' + response.status);
        writeFileSync(fileFor(folder, url), JSON.stringify({
            url, status: response.status, body, sha256: hash(body)
        }), { flag: 'wx' });
        await wait(850);
    }
}
function openRecord(folder, url) {
    const record = JSON.parse(readFileSync(fileFor(folder, url), 'utf8'));
    assert.equal(record.url, url, 'Direct source URL mismatch');
    assert.equal(record.sha256, hash(record.body), 'Direct source digest mismatch');
    assert.ok([200, 403].includes(record.status), 'Unknown response status');
    const parsed = JSON.parse(record.body);
    if (record.status === 403) {
        assert.equal(parsed.error?.type, 'forbidden');
        return { sha256: record.sha256, rows: null };
    }
    assert.ok(Array.isArray(parsed.data) && !parsed.next_page_url && !parsed.next_page_token, 'Incomplete response');
    return { sha256: record.sha256, rows: parsed.data };
}

export function directRequests(symbol) {
    assert.ok(VERIFIED_MARKETS.has(symbol), 'Unknown market');
    const asset = symbol.toLowerCase();
    const group = groups.find(g => g.includes(asset));
    const url = metricURL(group);
    return { url, identityURL: identity, asset };
}

function readSeries(folder, symbol) {
    const { url, asset } = directRequests(symbol);
    const group = groups.find(g => g.includes(asset));
    const meta = openRecord(folder, identity), tape = openRecord(folder, url);
    const result = { symbol, asset, url, sha256: tape.sha256, identityURL: identity,
        identitySha256: meta.sha256, points: [], available: false };
    const names = meta.rows?.filter(row => row.asset === asset) ?? [];
    // Two manually reviewed display-name variants. A ticker alone is insufficient.
    const accepted = { CRV: 'Curve DAO Token', ZRX: '0x' }[symbol] ?? MARKETS[symbol];
    if (names.length !== 1 || names[0].full_name !== accepted) return { ...result, reason: 'identity-unverified' };
    if (!tape.rows) return { ...result, reason: 'public-access-unavailable' };
    let previous = -Infinity;
    for (const row of tape.rows) {
        assert.ok(group.includes(row.asset), 'Unexpected asset in response');
        if (row.asset !== asset) continue;
        assert.match(row.time, /^\d{4}-\d{2}-\d{2}T00:00:00(?:\.0+)?Z$/);
        const at = Date.parse(row.time);
        assert.ok(at > previous && at >= first && at <= last &&
            new Date(at).toISOString().slice(0, 10) === row.time.slice(0, 10), 'Invalid or duplicate daily bucket');
        previous = at;
        if (row.TxCnt === null) continue;
        assert.ok(typeof row.TxCnt === 'string' && /^\d+$/.test(row.TxCnt) &&
            Number.isSafeInteger(Number(row.TxCnt)), 'Invalid transaction count');
        result.points.push({ at, value: Number(row.TxCnt) });
    }
    return result.points.length ? { ...result, available: true, reason: null } : { ...result, reason: 'no-observations' };
}

// Strict daily grid. No substitution of the host chain or stale observations.
// Like v6, require >=78 usable prior observations in an 84-day normalization window.
// Three days from bucket start is a lag assumption, not a verified publication time.
const grids = new WeakMap();
export function loadDirect(folder, symbol) {
    const result = readSeries(folder, symbol);
    const values = new Array((last - first) / DAY + 1).fill(null);
    for (const point of result.points) {
        values[(point.at - first) / DAY] = point.value;
        Object.freeze(point);
    }
    const changes = values.map((v, i) => v > 0 && values[i - CHANGE_DAYS] > 0
        ? Math.log(v / values[i - CHANGE_DAYS]) : null);
    grids.set(result, trailingScores(changes));
    Object.freeze(result.points);
    return Object.freeze(result);
}

export function directScore(series, at) {
    assert.ok(grids.has(series), 'Use a verified direct series');
    assert.ok(Number.isSafeInteger(at) && at % DAY === 0, 'Expected UTC midnight');
    return grids.get(series)[(at - first) / DAY - ONCHAIN.lag] ?? null;
}

export function directManifest(folder) {
    const records = requests.map(url => {
        const { rows, sha256 } = openRecord(folder, url);
        return [url, rows ? 200 : 403, sha256];
    });
    const results = [...VERIFIED_MARKETS].map(symbol => {
        const series = loadDirect(folder, symbol);
        return { symbol, count: series.points.length, reason: series.reason,
            usableAtCutoff: directScore(series, Date.parse('2026-12-12')) !== null };
    });
    return { source: 'Coin Metrics Community TxCnt', start, end, lag: ONCHAIN.lag,
        fingerprint: hash(JSON.stringify(records)), records, results };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [, , command, folder] = process.argv;
    assert.ok(folder && ['collect', 'verify'].includes(command), 'Expected collect NEW_DIR or verify DIR');
    if (command === 'collect') await collect(folder);
    console.log(JSON.stringify(directManifest(folder), null, 2));
}
