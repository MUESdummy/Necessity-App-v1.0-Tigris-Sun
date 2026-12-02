// Exercise the signed-in routes in an isolated database against public publisher GETs.
// Node 24+: node --use-env-proxy scripts/qa/check-catalog-routes.mjs ticker|copper /tmp/public-recordings [group, kind, symbol or kind/target]
// Use a new directory for a fresh capture, or a dated capture to reuse its checksummed responses.
import assert from 'node:assert/strict';
import { browser, noticeCount, publicReplay, requestRoute } from './isolated-runtime.mjs';
import { isEvidenceSnapshot } from '../../lib/core/research-ticker.ts';
import { weatherLocations } from '../../lib/core/weather.ts';
import { commodityTargets } from '../../lib/core/commodity-model.ts';
import { eventTargets } from '../../lib/core/event-count.ts';
import { shippingRoutes } from '../../lib/core/shipping.ts';

const [mode, recordings, filter] = process.argv.slice(2);
assert.ok((mode === 'ticker' || mode === 'copper') && recordings, 'Choose ticker or copper and a public recording directory.');
const feeds = publicReplay(recordings);
const paths = ['auth/email', 'trial/markets', 'demo', 'research/ticker', 'economic-outlook'];
const routes = Object.fromEntries(await Promise.all(paths.map(async path => [path, await import('../../app/api/' + path + '/route.ts')])));

async function signIn(index) {
    const visitor = browser('catalog-' + index);
    const ip = '192.0.2.' + (index + 1);
    const call = (path, body) => requestRoute(routes, visitor, path, { body, ip, mail: true });
    assert.equal((await call('auth/email', {action: 'request', email: visitor.email})).status, 200);
    const token = new URLSearchParams(visitor.confirmationLink.hash.slice(1)).get('confirm');
    assert.equal((await call('auth/email', {action: 'confirm-link', token})).status, 200);
    return call;
}

const list = (kind, catalog) => Object.keys(catalog).map(target => ({kind, target}));
const viewer = await signIn(0);
const marketMenu = await viewer('trial/markets');
const economyMenu = await viewer('economic-outlook');
assert.equal(marketMenu.status, 200);
assert.equal(economyMenu.status, 200);
const markets = marketMenu.data.markets.map(({symbol, group}) => ({kind: 'market', target: symbol, group}));
const catalog = mode === 'copper' ? markets : [
    ...list('commodity', commodityTargets), ...list('weather', weatherLocations),
    {kind: 'weather', target: 'custom', lat: '47.38', lon: '8.54'},
    ...list('events', eventTargets), ...list('shipping', shippingRoutes),
    {kind: 'sky', target: 'sunspots'}, {kind: 'sky', target: 'moon'},
    ...markets, ...economyMenu.data.options.map(({code}) => ({kind: 'economic', target: code})),
];
const selected = catalog.filter(({kind, group, target}) => !filter || [kind, group, target, kind + '/' + target].includes(filter));
assert.ok(selected.length, 'The filter selected no catalog entries.');
assert.equal(new Set(selected.map(({kind, target}) => kind + '/' + target)).size, selected.length);

async function ticker({kind, target, lat, lon}) {
    const params = new URLSearchParams({kind, target, ...(lat ? {lat, lon} : {})});
    const {status, data} = await viewer('research/ticker?' + params);
    if (status === 503) return {state: 'source-unavailable', reason: data.error};
    assert.equal(status, 200);
    assert.ok(isEvidenceSnapshot(data));
    assert.ok(Math.abs(Date.parse(data.checkedAt) - Date.now()) < 300_000);
    return {state: 'evidence-returned', readings: data.readings.map(({label, source, period}) => ({label, source, period})), note: data.note};
}

async function copper({target}, index) {
    const call = await signIn(index + 1);
    const before = await call('demo');
    assert.equal(before.status, 200);
    assert.deepEqual([before.data.available, before.data.held, before.data.jobs.length], [2, 0, 0]);
    const {status, data} = await call('demo', {action: 'quote', days:15, instrument: target, funding: 'regular'});
    if (status === 422 || status === 503) {
        assert.equal(typeof data.error, 'string');
        const after = await call('demo');
        assert.deepEqual([after.data.available, after.data.held, after.data.jobs.length], [2, 0, 0]);
        return {state: status === 422 ? 'market-filter' : 'source-unavailable', reason: data.error};
    }
    assert.equal(status, 200);
    assert.equal(data.instrument, target);
    assert.ok(Number.isInteger(data.cases) && data.cases >= 12);
    assert.ok(Number.isInteger(data.jointHits) && data.jointHits >= 0 && data.jointHits <= data.cases);
    assert.equal(data.eligible, data.studyCount >= 200 && data.confidenceScore > 70 && 100 * data.studyHits > 70 * data.studyCount);
    const evidence = {jointHits: data.jointHits, cases: data.cases, studyCount: data.studyCount, confidenceScore: data.confidenceScore};
    if (!data.eligible) {
        const after = await call('demo');
        assert.deepEqual([after.data.available, after.data.held, after.data.jobs.length], [2, 0, 0]);
        return {state: 'below-copper-gate', ...evidence};
    }
    const confirm = await call('demo', {action: 'confirm', id: data.id, delivery: 'wallet', funding: 'regular', accepted: true, policyVersion: data.policyVersion});
    assert.equal(confirm.status, 200);
    assert.deepEqual([confirm.data.available, confirm.data.held, confirm.data.jobs.length], [1, 1, 1]);
    assert.equal(confirm.data.jobs[0].instrument, target);
    assert.equal(confirm.data.jobs[0].maturesAt, data.maturesAt);
    assert.equal(confirm.data.jobs[0].status, 'researching');
    return {state: 'reserved', ...evidence};
}

const totals = {};
for (let i = 0; i < selected.length; i += 2) {
    const batch = selected.slice(i, i + 2);
    const results = await Promise.allSettled(batch.map((entry, j) => mode === 'ticker' ? ticker(entry) : copper(entry, i + j)));
    for (const [j, outcome] of results.entries()) {
        const entry = batch[j];
        const result = outcome.status === 'fulfilled' ? outcome.value : {state: 'failed', reason: outcome.reason.message};
        const group = totals[entry.group || entry.kind] ??= {};
        group[result.state] = (group[result.state] || 0) + 1;
        if (['failed', 'source-unavailable'].includes(result.state)) process.exitCode = 1;
        console.log(JSON.stringify({mode, kind: entry.kind, target: entry.target, ...result}));
    }
}
assert.equal(noticeCount(), 0);
console.log(JSON.stringify({mode, selected: selected.length, totals, ...feeds.stats()}));
