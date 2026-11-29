// Optional browser regression. Run with Playwright and its Chromium binary installed.
// CHROMIUM_PATH can select an existing Chromium binary.
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { join, resolve } = require('node:path');
const { chromium, expect } = require('playwright/test');

const root = resolve(__dirname, '../..');
const fromApp = createRequire(join(root, 'package.json'));
const fromVite = createRequire(fromApp.resolve('vite'));
const esbuild = fromVite('esbuild');

function deferred() {
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    return { promise, resolve };
}

async function exercise(browser, bundle, scenario) {
    const page = await browser.newPage();
    page.setDefaultTimeout(10000);
    const now = Date.now();
    const quote = { id: 'b6426b75-bd12-4110-9900-f9e2dda37a98', instrument: 'ETH', eligible: true,
        jointHits: 15, cases: 20, rangeCoverage: 75, toleranceCoverage: 75,
        expiresAt: now + 600_000, referenceAt: now, maturesAt: now + 12 * 86_400_000, policyVersion: 'fixture' };
    const job = { id: quote.id, instrument: quote.instrument, status: 'researching', delivery: 'wallet',
        startedAt: now, maturesAt: quote.maturesAt, releasedAt: null, reason: null, completedChecks: 0,
        activeResearchMs: 0, minimumResearchMs: 600_000 };
    const fresh = { email: 'first@example.test', enrolled: true, granted: 2, available: 2, held: 0,
        consumed: 0, returned: 0, returnedBeforeIssue: 0, jobs: [], forecasts: [] };
    const existing = { ...job, id: '13e20384-38ba-4a8f-8caa-5b9aacbf0ea0', instrument: 'BTC' };
    const initial = scenario === 'lostResponse' ? { ...fresh, held: 1, available: 1, jobs: [existing] } : fresh;
    const confirmed = { ...initial, held: initial.held + 1, available: initial.available - 1, jobs: [job, ...initial.jobs] };
    const releaseConfirmation = deferred(), releaseRestore = deferred();
    const restoringSession = ['sameOwner', 'otherOwner', 'signedOut'].includes(scenario);
    const attempts = [];
    let wallet = initial, committed = false, restoring = false, restoreReads = 0, recoveryReads = 0;
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.route('**/*', async route => {
        const request = route.request(), path = new URL(request.url()).pathname;
        const reply = (json, status = 200) => route.fulfill({ json, status });
        if (path === '/ui.js') return route.fulfill({ contentType: 'application/javascript', body: bundle });
        if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<div id="app"></div><script src="/ui.js"></script>' });
        if (path === '/api/trial/markets') return reply({ markets: [{ symbol: 'ETH', name: 'Ethereum' }] });
        if (path === '/api/research') return reply({ research: [] });
        if (path !== '/api/demo') return route.abort();
        if (request.method() === 'POST') {
            const input = request.postDataJSON();
            if (input.action === 'quote') return reply(quote);
            if (input.action === 'advance' || input.action === 'settle') return reply(wallet);
            attempts.push(input);
            if (restoringSession) await releaseConfirmation.promise;
            if (scenario === 'retry' && attempts.length === 1) return reply({ error: 'Reservation not committed. Please retry.' }, 503);
            committed = true;
            wallet = confirmed;
            return scenario === 'lostResponse' ? route.abort('failed') : reply(wallet);
        }
        if (!restoring) {
            if (attempts.length > 0) recoveryReads++;
            return reply(wallet);
        }
        // Take the snapshot when the request starts. The earlier read can arrive after the post-commit read.
        const read = ++restoreReads;
        const snapshot = scenario === 'otherOwner' ? { ...fresh, email: 'second@example.test' } : wallet;
        if (read === 1) await releaseRestore.promise;
        return scenario === 'signedOut' ? reply({ error: 'Sign in.' }, 401) : reply(snapshot);
    });
    const header = available => page.getByRole('button', { name: 'My wallet · '+available+' copper', exact: true });
    const dialog = page.getByRole('dialog');
    const notice = page.getByRole('status').filter({ hasText: /1 copper reserved for ETH\./ });
    const overview = page.getByRole('region', { name: 'Your copper balance' });
    async function expectBalances(available, reserved) {
        await expect(header(available)).toBeVisible();
        for (const [name, count] of [['Available', available], ['Reserved', reserved]]) {
            const value = overview.getByText(name, { exact: true }).locator('..').getByRole('definition');
            await expect(value).toHaveText(String(count));
        }
    }
    async function openDialog() {
        await page.getByRole('button', { name: 'Review copper reservation' }).click();
        await expect(dialog).toHaveAccessibleDescription(new RegExp('Available copper will go from '+initial.available+' to '+confirmed.available+' when you confirm\\.'));
        await expect(dialog.getByText('Available copper will go from '+initial.available+' to '+confirmed.available+' when you confirm.')).toBeVisible();
    }
    try {
        await page.goto('http://test.invalid/');
        await expect(header(initial.available)).toBeVisible();
        await page.locator('#market-selector').selectOption('ETH');
        await page.getByRole('button', { name: 'Check copper eligibility' }).click();
        await page.getByRole('checkbox').check();
        await openDialog();
        await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
        await expect(dialog).toHaveCount(0);
        await expect(header(initial.available)).toBeVisible();
        assert.equal(attempts.length, 0, 'Cancelling must not submit a reservation');

        await openDialog();
        await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
        if (restoringSession) {
            await expect.poll(() => attempts.length).toBe(1);
            restoring = true;
            const firstRestore = page.waitForRequest(req => req.method() === 'GET' && req.url().endsWith('/api/demo'));
            await page.evaluate(() => {
                Object.defineProperty(document, 'hidden', { configurable: true, value: true });
                document.dispatchEvent(new Event('visibilitychange'));
                Object.defineProperty(document, 'hidden', { configurable: true, value: false });
                document.dispatchEvent(new Event('visibilitychange'));
            });
            const staleRequest = await firstRestore;
            await expect.poll(() => restoreReads).toBe(1);
            releaseConfirmation.resolve();
            await expect.poll(() => restoreReads).toBeGreaterThanOrEqual(2);
            const staleRead = page.waitForEvent('requestfinished', req => req === staleRequest);
            releaseRestore.resolve();
            await staleRead;
        } else if (scenario === 'retry') {
            await expect(page.getByRole('alert')).toContainText('Reservation not committed');
            await expect.poll(() => recoveryReads).toBe(1);
            await expect(header(initial.available)).toBeVisible();
            await expect(notice).toHaveCount(0);
            await openDialog();
            await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
        }
        if (scenario === 'signedOut') {
            await expect(page.getByRole('link', { name: 'Sign up or sign in with email' }).first()).toBeVisible();
            await expect(page.getByRole('button', { name: /My wallet/ })).toHaveCount(0);
            await expect(notice).toHaveCount(0);
        } else if (scenario === 'otherOwner') {
            await expect(header(fresh.available)).toBeVisible();
            await header(fresh.available).click();
            await expectBalances(fresh.available, fresh.held);
            await expect(notice).toHaveCount(0);
            await expect(page.getByRole('article', { name: 'Ethereum copper research' })).toHaveCount(0);
        } else {
            await expect(notice).toHaveText('1 copper reserved for ETH. Available now: '+confirmed.available+'. Total reserved: '+confirmed.held+'.');
            await expectBalances(confirmed.available, confirmed.held);
            const ethResearch = page.getByRole('article', { name: 'Ethereum copper research' });
            await expect(ethResearch).toContainText('Research in progress');
            if (scenario === 'lostResponse') assert.equal(recoveryReads, 1, 'A wallet read must recover the committed reservation');
            if (scenario === 'accepted') {
                wallet = { ...initial, returned: 1, returnedBeforeIssue: 1, jobs: [{ ...job, status: 'released', releasedAt: now + 1000 }] };
                await page.getByRole('button', { name: 'Refresh wallet' }).click();
                await expectBalances(initial.available, initial.held);
                await expect(ethResearch).toContainText('Copper returned');
                await expect(notice).toHaveCount(0);
            }
        }
        assert.ok(committed);
        const confirm = { action: 'confirm', id: quote.id, accepted: true, delivery: 'wallet', policyVersion: quote.policyVersion };
        assert.deepEqual(attempts, scenario === 'retry' ? [confirm, confirm] : [confirm]);
        assert.deepEqual(pageErrors, []);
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
        for (const scenario of ['accepted', 'lostResponse', 'retry', 'sameOwner', 'otherOwner', 'signedOut']) {
            await exercise(browser, result.outputFiles[0].text, scenario);
            console.log('Passed copper reservation scenario '+scenario);
        }
    } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
