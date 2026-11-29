// Run with Node 24. Exercise overlapping application handlers against migrated, in-memory SQLite.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { mock } from 'node:test';

const start = Date.UTC(2030, 5, 1, 12);
mock.timers.enable({ apis: ['Date'], now: start }); // Keep the Moon receipt inside the published calendar.
const { browser, captureMail, context, requestRoute } = await import('./isolated-runtime.mjs');
const hooks = registerHooks({
    resolve(name, caller, next) {
        if (name === './ent-trial' && caller.parentURL?.endsWith('/lib/server/demo-wallet.ts')) {
            return { url: new URL('./account-journey-fixtures.mjs', import.meta.url).href, shortCircuit: true };
        }
        return next(name, caller);
    },
});

const actions = ['walletRead', 'receiptAndSettingsRead', 'notificationPreference', 'cancelEligibleQuote',
    'confirmAndReplay', 'threeIdenticalConfirms', 'uncheckedThenConfirm', 'threeDistinctConfirms'];
const visitors = Array.from({ length: 400 }, (_, id) => ({
    ...browser(id), action: actions[id % actions.length], quotes: [], expectedJobs: new Set(),
}));
let now = start;
let measuring = false;
let active = 0;
const inFlight = new Map();
const stats = { requests: 0, mixedRequests: 0, peakHandlers: 0, peakWallets: 0, interceptedEmails: 0, unexpectedOutbound: 0 };
const statuses = {};
globalThis.fetch = async (input, options = {}) => {
    const mail = captureMail(input, options);
    if (mail) {
        stats.interceptedEmails++;
        return mail;
    }
    stats.unexpectedOutbound++;
    throw Error('Unexpected outbound request in mixed wallet simulation.');
};

// Count at entry and completion of the real HTTP handler. There is no artificial wait.
function instrument(handler) {
    return async request => {
        stats.requests++;
        if (!measuring) return handler(request);
        const id = context.getStore().visitor.id;
        active++;
        inFlight.set(id, (inFlight.get(id) ?? 0) + 1);
        stats.mixedRequests++;
        stats.peakHandlers = Math.max(stats.peakHandlers, active);
        stats.peakWallets = Math.max(stats.peakWallets, inFlight.size);
        try {
            return await handler(request);
        } finally {
            active--;
            const remaining = inFlight.get(id) - 1;
            if (remaining > 0) inFlight.set(id, remaining);
            else inFlight.delete(id);
        }
    };
}

const routes = {};
for (const path of ['auth/email', 'demo', 'demo/preview', 'demo/preferences', 'settings', 'sky']) {
    const handlers = await import('../../app/api/' + path + '/route.ts');
    routes[path] = {};
    for (const method of ['GET', 'POST']) {
        if (typeof handlers[method] === 'function') routes[path][method] = instrument(handlers[method]);
    }
}

async function call(visitor, path, body, expected = [200]) {
    const response = await requestRoute(routes, visitor, path, { body, now, ip: '192.0.2.40', mail: true });
    assert.ok(expected.includes(response.status), visitor.action + ' ' + path + ' returned ' + response.status);
    if (measuring) statuses[response.status] = (statuses[response.status] ?? 0) + 1;
    return response;
}

function assertWallet(wallet, visitor, held) {
    assert.equal(wallet.email, visitor.email);
    assert.deepEqual(
        [wallet.granted, wallet.available, wallet.held, wallet.consumed, wallet.returned, wallet.jobs.length],
        [2, 2 - held, held, 0, 0, held],
    );
}

async function signUp(visitor) {
    const request = await call(visitor, 'auth/email', { action: 'request', email: visitor.email });
    assert.equal(request.data.sent, true);
    const token = new URLSearchParams(visitor.confirmationLink.hash.slice(1)).get('confirm');
    assert.ok(token);
    const confirmation = await call(visitor, 'auth/email', { action: 'confirm-link', token });
    assert.equal(confirmation.data.signedIn, true);
    assertWallet((await call(visitor, 'demo')).data, visitor, 0);
}

async function prepare() {
    // Stagger signup on one IP. The mixed burst starts only after all 400 wallets are verified.
    for (let i = 0; i < visitors.length; i += 50) {
        await Promise.all(visitors.slice(i, i + 50).map(signUp));
        now += 60_001;
    }
    const readers = visitors.filter(v => v.action === 'receiptAndSettingsRead');
    await Promise.all(readers.map(async v => {
        v.receipt = (await call(v, 'sky?target=moon', {})).data;
        assert.equal(v.receipt.kind, 'moon');
    }));
    const reviewing = new Set(['cancelEligibleQuote', 'confirmAndReplay', 'threeIdenticalConfirms', 'uncheckedThenConfirm', 'threeDistinctConfirms']);
    for (const instrument of ['BTC', 'SOL', 'ETH']) {
        const selected = visitors.filter(v => instrument === 'BTC' ? reviewing.has(v.action) : v.action === 'threeDistinctConfirms');
        await Promise.all(selected.map(async v => {
            const { data: quote } = await call(v, 'demo', { action: 'quote', instrument });
            assert.equal(quote.eligible, true);
            v.quotes.push(quote);
        }));
        now += 6_001;
    }
}

function confirm(visitor, quote, accepted = true, expected = [200]) {
    return call(visitor, 'demo', {
        action: 'confirm', id: quote.id, accepted, delivery: 'wallet', policyVersion: quote.policyVersion,
    }, expected);
}

async function exercise(visitor) {
    const [quote] = visitor.quotes;
    switch (visitor.action) {
        case 'walletRead':
            assertWallet((await call(visitor, 'demo')).data, visitor, 0);
            return;
        case 'receiptAndSettingsRead': {
            const [history, settings] = await Promise.all([call(visitor, 'demo/preview'), call(visitor, 'settings')]);
            assert.deepEqual(history.data.preview.result, visitor.receipt);
            assert.equal(settings.data.email, visitor.email);
            return;
        }
        case 'notificationPreference': {
            const preference = await call(visitor, 'demo/preferences', { kind: 'ready', enabled: true });
            assert.equal(preference.data.ready, true);
            return;
        }
        case 'cancelEligibleQuote':
            // The Back button dismisses the review without confirming. The final wallet check verifies no debit.
            assert.equal((await call(visitor, 'settings')).data.email, visitor.email);
            return;
        case 'confirmAndReplay':
            assertWallet((await confirm(visitor, quote)).data, visitor, 1);
            assertWallet((await confirm(visitor, quote)).data, visitor, 1);
            break;
        case 'threeIdenticalConfirms': {
            const responses = await Promise.all(Array.from({ length: 3 }, () => confirm(visitor, quote)));
            for (const response of responses) assertWallet(response.data, visitor, 1);
            break;
        }
        case 'uncheckedThenConfirm':
            await confirm(visitor, quote, false, [400]);
            assertWallet((await confirm(visitor, quote)).data, visitor, 1);
            break;
        case 'threeDistinctConfirms': {
            const responses = await Promise.all(visitor.quotes.map(q => confirm(visitor, q, true, [200, 409])));
            assert.deepEqual(responses.map(r => r.status).sort(), [200, 200, 409]);
            responses.forEach((r, i) => {
                if (r.status === 200) visitor.expectedJobs.add(visitor.quotes[i].id);
            });
            return;
        }
        default:
            throw Error('Unknown mixed wallet action.');
    }
    visitor.expectedJobs.add(quote.id);
}

async function reconcile() {
    const jobs = new Set();
    const total = { granted: 0, available: 0, held: 0, consumed: 0, savedReceipts: 0, optedIn: 0 };
    await Promise.all(visitors.map(async visitor => {
        const [wallet, prefs, history] = await Promise.all(
            ['demo', 'demo/preferences', 'demo/preview'].map(path => call(visitor, path).then(r => r.data)),
        );
        assertWallet(wallet, visitor, visitor.expectedJobs.size);
        assert.deepEqual(wallet.jobs.map(job => job.id).sort(), [...visitor.expectedJobs].sort());
        for (const job of wallet.jobs) {
            assert.ok(!jobs.has(job.id), 'A job must belong to just one wallet.');
            jobs.add(job.id);
        }
        assert.equal(prefs.ready, visitor.action === 'notificationPreference');
        if (prefs.ready) total.optedIn++;
        if (visitor.receipt) {
            assert.deepEqual(history.preview.result, visitor.receipt);
            total.savedReceipts++;
        } else assert.equal(history.preview, null);
        for (const field of ['granted', 'available', 'held', 'consumed']) total[field] += wallet[field];
    }));
    assert.deepEqual(total, { granted: 800, available: 550, held: 250, consumed: 0, savedReceipts: 50, optedIn: 50 });
    assert.equal(jobs.size, total.held);
    return { ...total, uniqueResearchJobs: jobs.size };
}

try {
    await prepare();
    measuring = true;
    const results = await Promise.allSettled(visitors.map(exercise));
    measuring = false;
    const errors = results.filter(r => r.status === 'rejected');
    if (errors.length) throw new AggregateError(errors.map(r => r.reason), errors.length + ' failed wallet journeys.');
    assert.equal(active, 0);
    assert.equal(inFlight.size, 0);
    assert.equal(stats.peakWallets, visitors.length);
    assert.ok(stats.peakHandlers > visitors.length);
    assert.equal(stats.mixedRequests, 750);
    assert.deepEqual(statuses, { 200: 650, 400: 50, 409: 50 });
    const accounting = await reconcile();
    assert.equal(stats.interceptedEmails, 400);
    assert.equal(stats.unexpectedOutbound, 0);
    const cohorts = Object.fromEntries(actions.map(action => [action, visitors.filter(v => v.action === action).length]));
    console.log(JSON.stringify({ result: 'passed', verifiedWallets: visitors.length, cohorts, statuses, ...stats, ...accounting, realEmailsSent: 0 }));
} finally {
    hooks.deregister();
    mock.timers.reset();
}
