// Opt-in public publisher check. From the checkout, use Node 24 or later:
// node --use-env-proxy scripts/qa/check-public-ticker.mjs
import assert from 'node:assert/strict';
import {browser, captureMail, noticeCount, requestRoute} from './isolated-runtime.mjs';
import {isEvidenceSnapshot} from '../../lib/core/research-ticker.ts';

const fetchPublic = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (input, options = {}) => {
    const message = captureMail(input, options);
    if (message) return message;
    const request = new Request(input, options);
    assert.equal(request.method, 'GET');
    assert.equal(new URL(request.url).protocol, 'https:');
    assert.equal(request.headers.has('authorization'), false);
    assert.equal(request.headers.has('cookie'), false);
    return fetchPublic(input, options);
};

const routes = Object.fromEntries(await Promise.all(
    ['auth/email', 'demo', 'research/ticker'].map(async path => [path, await import('../../app/api/' + path + '/route.ts')])
));
const visitor = browser('ticker-check');
const read = (path, body) => requestRoute(routes, visitor, path, {body, mail: true});
const query = (kind, target) => 'research/ticker?' + new URLSearchParams({kind, target});

assert.equal((await read(query('market', 'ETH'))).status, 401);
assert.equal((await read('auth/email', {action: 'request', email: visitor.email})).data.sent, true);
const token = new URLSearchParams(visitor.confirmationLink.hash.slice(1)).get('confirm');
assert.equal((await read('auth/email', {action: 'confirm-link', token})).status, 200);
assert.equal((await read(query('market', 'unsupported-market'))).status, 400);

async function walletCounters() {
    const response = await read('demo');
    assert.equal(response.status, 200);
    const {available, held, consumed, trialCopper, jobs, forecasts} = response.data;
    return {available, held, consumed, trialCopper, jobs: jobs.length, forecasts: forecasts.length, notices: noticeCount()};
}
const before = await walletCounters();
assert.deepEqual([before.available, before.trialCopper.available, before.jobs, before.forecasts, before.notices], [2, 1, 0, 0, 0]);

const day = /^\d{4}-\d{2}-\d{2}/, month = /^\d{4}-\d{2}$/, week = /^\d{4}-\d{2}-\d{2} – \d{4}-\d{2}-\d{2}$/;
const subjects = [
    ['market', 'ETH', /^\$[\d.,]+$/, day],
    ['market', 'QQQ', /^\$[\d.,]+$/, day],
    ['market', 'GLD', /^\$[\d.,]+$/, day],
    ['weather', 'riyadh', /^-?[\d.]+ °C$/, day],
    ['economic', 'SAU', /^-?[\d.]+%$/, /^\d{4}$/],
    ['sky', 'sunspots', /^\d+(\.\d+)?$/, month],
    ['sky', 'moon', /^(Last quarter|First quarter|Full moon|New moon)$/i, day],
    ['events', 'epa-proposals', /^\d+ proposed rules$/, week],
    ['events', 'world-m55', /^\d+ earthquakes$/, week],
    ['shipping', 'suez', /^\d+$/, day],
    ['commodity', 'gold', /^[\d.,]+ USD\/troy oz$/, month],
];
const checks = await Promise.allSettled(subjects.map(async ([kind, target, expectedValue, expectedPeriod]) => {
    const {status, data} = await read(query(kind, target));
    assert.equal(status, 200, 'Ticker returned HTTP ' + status);
    assert.ok(isEvidenceSnapshot(data), 'Invalid or unsourced evidence');
    assert.ok(Math.abs(Date.now() - Date.parse(data.checkedAt)) < 60_000, 'Missing recent source check');
    assert.ok(data.readings.some(row => expectedValue.test(row.value) && expectedPeriod.test(row.period)),
        'Expected an observation with its units and date for ' + target);
    return {checkedAt: data.checkedAt, readings: data.readings, note: data.note};
}));

for (const [index, result] of checks.entries()) {
    const [kind, target] = subjects[index];
    if (result.status === 'fulfilled') {
        console.log(JSON.stringify({kind, target, ...result.value}));
    } else {
        console.error(JSON.stringify({kind, target, failure: String(result.reason?.message || result.reason)}));
    }
}
assert.deepEqual(await walletCounters(), before);
const passed = checks.filter(result => result.status === 'fulfilled').length;
console.log(JSON.stringify({passed, requested: subjects.length, regularCopperAvailable: before.available,
    trialCopperAvailable: before.trialCopper.available, queuedMail: before.notices}));
if (passed !== subjects.length) process.exitCode = 1;
