// Optional browser regression. Run with Playwright and its Chromium binary installed.
// CHROMIUM_PATH can select an existing Chromium binary.
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { join, resolve } = require('node:path');
const { chromium } = require('playwright');

const root = resolve(__dirname, '../..');
const fromApp = createRequire(join(root, 'package.json'));
const fromVite = createRequire(fromApp.resolve('vite'));
const esbuild = fromVite('esbuild');

function deferred() {
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    return { promise, resolve };
}

async function exercise(browser, bundle, nextSession) {
    const page = await browser.newPage();
    const heldConfirmation = deferred(), restoreStarted = deferred(), releaseConfirmation = deferred(), releaseRestore = deferred();
    let restoring = false, reads = 0;
    const balance = { email: 'first@example.test', enrolled: true, granted: 2, available: 2, held: 0,
        consumed: 0, returned: 0, returnedBeforeIssue: 0, jobs: [], forecasts: [] };
    const confirmed = { ...balance, available: 1, held: 1 };
    const now = Date.now();
    const quote = { id: 'test-quote', instrument: 'BTC', eligible: true, jointHits: 15, cases: 20, rangeCoverage: 75,
        toleranceCoverage: 75, expiresAt: now + 600_000, referenceAt: now, maturesAt: now + 12 * 86_400_000, policyVersion: 'fixture' };
    await page.route('**/*', async route => {
        const request = route.request(), path = new URL(request.url()).pathname;
        const reply = (json, status = 200) => route.fulfill({ json, status });
        if (path === '/ui.js') return route.fulfill({ contentType: 'application/javascript', body: bundle });
        if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<div id="app"></div><script src="/ui.js"></script>' });
        if (path === '/api/trial/markets') return reply({ markets: [{ symbol: 'BTC', name: 'Bitcoin' }] });
        if (path === '/api/research') return reply({ research: [] });
        if (path !== '/api/demo') return route.abort();
        if (request.method() === 'POST') {
            if (request.postDataJSON().action === 'quote') return reply(quote);
            assert.equal(request.postDataJSON().action, 'confirm');
            heldConfirmation.resolve();
            await releaseConfirmation.promise;
            return reply(confirmed);
        }
        if (!restoring) return reply(balance);
        if (++reads === 1) restoreStarted.resolve();
        await releaseRestore.promise;
        return nextSession === 'signedOut' ? reply({ error: 'Sign in.' }, 401) :
            reply(nextSession === 'sameOwner' ? confirmed : { ...balance, email: 'second@example.test' });
    });
    try {
        await page.goto('http://test.invalid/');
        await page.getByRole('button', { name: 'My wallet · 2 copper' }).waitFor();
        await page.locator('#market-selector').selectOption('BTC');
        await page.getByRole('button', { name: 'Check copper eligibility' }).click();
        await page.getByRole('checkbox').check();
        const review = page.getByRole('button', { name: 'Review copper reservation' });
        await review.click();
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await review.click();
        await page.getByRole('button', { name: 'Confirm', exact: true }).click();
        await heldConfirmation.promise;
        restoring = true;
        await page.evaluate(() => {
            Object.defineProperty(document, 'hidden', { configurable: true, value: true });
            document.dispatchEvent(new Event('visibilitychange'));
            Object.defineProperty(document, 'hidden', { configurable: true, value: false });
            document.dispatchEvent(new Event('visibilitychange'));
        });
        await restoreStarted.promise;
        const received = page.waitForResponse(r => r.url().endsWith('/api/demo') && r.request().method() === 'POST');
        releaseConfirmation.resolve();
        await received;
        // Keep the restore in flight until the late confirmation handler has consumed its JSON.
        await page.waitForFunction(() => document.querySelector('.demo-history') !== null);
        releaseRestore.resolve();
        if (nextSession === 'signedOut') {
            await page.getByRole('link', { name: 'Sign up or sign in with email' }).first().waitFor();
            assert.equal(await page.getByRole('button', { name: /My wallet/ }).count(), 0);
        } else {
            const available = nextSession === 'sameOwner' ? 1 : 2;
            await page.getByRole('button', { name: 'My wallet · '+available+' copper' }).waitFor();
        }
        assert.ok(reads >= 2, 'The confirmation should re-read the active account after the commit');
    } finally {
        releaseConfirmation.resolve();
        releaseRestore.resolve();
        await page.close();
    }
}

async function main() {
    const source = "import React from 'react';import {createRoot} from 'react-dom/client';import Workspace from './app/workspace';createRoot(document.getElementById('app')).render(<Workspace initialField='markets' initialBranch='crypto'/>);";
    const result = await esbuild.build({ stdin: { contents: source, resolveDir: root, loader: 'tsx' }, bundle: true, jsx: 'automatic',
        write: false, outfile: 'ui.js', format: 'iife', tsconfig: join(root, 'tsconfig.json'), loader: { '.css': 'empty' },
        define: { 'process.env.NODE_ENV': '"production"' } });
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true });
    try {
        for (const session of ['sameOwner', 'otherOwner', 'signedOut']) {
            await exercise(browser, result.outputFiles[0].text, session);
            console.log('Passed tab restoration for '+session);
        }
    } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
