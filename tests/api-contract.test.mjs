// Anonymous requests exercise the real route handlers against an isolated database.
// Forecast issuance and authenticated account journeys run in scripts/simulate-users.mjs.
import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import {test} from 'node:test';
import {context} from '../scripts/qa/isolated-runtime.mjs';

const api = new URL('../app/api/', import.meta.url);
const methods = new Set(['DELETE', 'GET', 'HEAD', 'OPTIONS', 'PATCH', 'POST', 'PUT']);
const anonymousStatus = {
    account: {GET:401, POST:410},
    'account/delete': {POST:401},
    'account/pin': {GET:401, POST:401},
    analysis: {GET:401, POST:410},
    'auth/email': {GET:200, POST:400},
    capabilities: {GET:200},
    collectibles: {POST:410},
    commodities: {GET:200, POST:400},
    demo: {GET:401, POST:401},
    'demo/dispatch-notices': {POST:401},
    'demo/maintenance': {POST:403},
    'demo/preferences': {GET:401, POST:401},
    'demo/preview': {GET:200},
    'economic-outlook': {GET:200, POST:400},
    events: {POST:400},
    export: {GET:401},
    geopolitics: {GET:400, POST:400},
    lock: {POST:401},
    market: {GET:200},
    'market-monitor': {GET:400},
    news: {GET:401},
    preview: {GET:410, POST:410},
    research: {GET:401, POST:410},
    'research/ticker': {GET:401},
    settings: {GET:401, POST:410},
    sky: {GET:400, POST:400},
    societal: {GET:410},
    trial: {GET:200, POST:410},
    'trial/closing-price': {GET:400},
    'trial/explore': {POST:400},
    'trial/history-check': {POST:400},
    'trial/markets': {GET:200},
    'trial/save': {POST:410},
    'watches/value': {POST:410},
    weather: {POST:400},
};

test('every API route and exported HTTP method has an anonymous contract', async t => {
    const discovered = readdirSync(api, {recursive:true})
        .map(name => name.replaceAll('\\', '/'))
        .filter(name => /(^|\/)route\.[cm]?[jt]sx?$/.test(name))
        .map(name => name.replace(/\/?route\.[cm]?[jt]sx?$/, ''));
    assert.deepEqual(discovered.sort(), Object.keys(anonymousStatus).sort());

    t.mock.method(globalThis, 'fetch', async () => new Response('Offline fixture', {status:503}));
    for (const [path, expected] of Object.entries(anonymousStatus)) {
        const route = await import(new URL(path + '/route.ts', api));
        assert.deepEqual(Object.keys(route).filter(name => methods.has(name)).sort(),
            Object.keys(expected).sort(), path + ' exported methods');
        for (const [method, status] of Object.entries(expected)) {
            await t.test(method + ' /api/' + path, async () => {
                const origin = 'https://simulation.invalid';
                const request = new Request(origin + '/api/' + path, {
                    method, headers:{Origin:origin, 'Content-Type':'application/json'},
                    ...(method === 'POST' ? {body:'{}'} : {}),
                });
                const response = await context.run({headers:request.headers, mail:true}, () => route[method](request));
                assert.equal(response.status, status);
                assert.match(response.headers.get('Content-Type'), /application\/json/i);
                const result = await response.json();
                assert.ok(result && typeof result === 'object' && !Array.isArray(result));
                if (status >= 400) assert.ok(typeof result.error === 'string' && result.error.trim());
            });
        }
    }
});

test('the public Moon window returns the original NASA fourth phase and rolls at the first phase without a demo cookie',async t=>{
    const route=await import(new URL('sky/route.ts',api));
    t.mock.timers.enable({apis:['Date'],now:new Date('2026-11-29T19:00Z')});
    t.mock.method(globalThis,'fetch',async()=>{throw new Error('Offline');});
    const request=new Request('https://simulation.invalid/api/sky?window=moon');
    const first=await route.GET(request);
    assert.equal(first.status,200);
    assert.equal(first.headers.get('set-cookie'),null);
    assert.deepEqual(await first.json(),{endsAt:Date.parse('2026-12-24T01:28Z'),refreshAt:Date.parse('2026-12-01T06:09Z')});
    t.mock.timers.setTime(Date.parse('2026-12-01T06:09Z'));
    assert.deepEqual(await (await route.GET(request)).json(),{endsAt:Date.parse('2026-12-30T18:59Z'),refreshAt:Date.parse('2026-12-09T00:52Z')});
});
