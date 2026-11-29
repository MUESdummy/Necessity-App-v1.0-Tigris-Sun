// Optional browser regression. Run with Playwright and its Chromium binary installed.
// CHROMIUM_PATH can select an existing Chromium binary.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { buildWorkspaceFixture } = require('./workspace-browser-fixture.cjs');
const { chromium, expect } = require('playwright/test');

const root = resolve(__dirname, '../..');
function deferred() {
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    return { promise, resolve };
}

async function exercise(browser, bundle, css, scenario) {
    const page = await browser.newPage({ viewport: scenario==='accepted' ? {width:375,height:667} : scenario==='lateError' ? {width:320,height:568} : {width:1280,height:800} });
    page.setDefaultTimeout(10000);
    const now = Date.now();
    const quote = { id: 'b6426b75-bd12-4110-9900-f9e2dda37a98', instrument: 'ETH', eligible: true,
        jointHits: 15, cases: 20, rangeCoverage: 75, toleranceCoverage: 75,
        expiresAt: now + 600_000, referenceAt: now, maturesAt: now + 12 * 86_400_000, policyVersion: 'fixture' };
    const job = { id: quote.id, instrument: quote.instrument, status: 'researching', delivery: 'wallet',
        startedAt: now, maturesAt: quote.maturesAt, releasedAt: null, reason: null, completedChecks: 0,
        activeResearchMs: 0, minimumResearchMs: 600_000 };
    const fresh = { email: 'first@example.test', enrolled: true, mailReady: scenario==='emailOutage', granted: 2, available: 2, held: 0,
        consumed: 0, returned: 0, returnedBeforeIssue: 0, jobs: [], forecasts: [] };
    const existing = { ...job, id: '13e20384-38ba-4a8f-8caa-5b9aacbf0ea0', instrument: 'BTC' };
    const initial = scenario === 'lostResponse' ? { ...fresh, held: 1, available: 1, jobs: [existing] } : fresh;
    const confirmed = { ...initial, held: initial.held + 1, available: initial.available - 1, jobs: [job, ...initial.jobs] };
    const releaseConfirmation = deferred(), releaseRestore = deferred(), releaseQuote = deferred(), releaseLateQuote = deferred();
    const restoringSession = ['sameOwner', 'otherOwner', 'signedOut'].includes(scenario);
    const cancelWhileLoading = scenario==='lateQuote'||scenario==='lateError';
    if(cancelWhileLoading){
        // Deliver the abandoned response even after cancellation, as a transport may do.
        await page.addInitScript(()=>{
            const fetchOriginal=window.fetch;
            window.fetch=(input,options)=>{
                if(typeof options?.body==='string'){
                    const body=JSON.parse(options.body);
                    if(body.action==='quote'&&body.instrument==='BTC')return fetchOriginal(input,{...options,signal:undefined});
                }
                return fetchOriginal(input,options);
            };
        });
    }
    const attempts = [];
    let quotes=0;
    let wallet = initial, committed = false, restoring = false, restoreReads = 0, recoveryReads = 0;
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.route('**/*', async route => {
        const request = route.request(), path = new URL(request.url()).pathname;
        const reply = (json, status = 200) => route.fulfill({ json, status });
        if (path === '/ui.js') return route.fulfill({ contentType: 'application/javascript', body: bundle });
        if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="en" class="dark"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="app"></div><script src="/ui.js"></script></html>' });
        if (path === '/app.css') return route.fulfill({ contentType: 'text/css', body: css });
        if (path === '/api/demo/preview') return reply({preview:null,used:scenario==='lateError',canOpenPrevious:scenario==='lateError'});
        if (path === '/api/demo/preferences') return reply({ready:false,refund:false,result:false,weekly:false,legacy:false});
        if (path === '/api/trial/markets') return reply({ markets: [{ symbol: 'ETH', name: 'Ethereum' }] });
        if (path === '/api/research') return reply({ research: [] });
        if (path !== '/api/demo') return route.abort();
        if (request.method() === 'POST') {
            const input = request.postDataJSON();
            if (input.action === 'quote') {
                if(cancelWhileLoading&&input.instrument==='BTC'){
                    await releaseLateQuote.promise;
                    return scenario==='lateError'?reply({error:'Abandoned market check failed.'},503):reply({...quote,instrument:'BTC',id:'abandoned'});
                }
                await releaseQuote.promise;
                quotes++;
                if(quotes===1&&(scenario==='expiredNegative'||scenario==='expiredOpen')){
                    const negative=scenario==='expiredNegative';
                    return reply({...quote,jointHits:negative?10:15,eligible:!negative,expiresAt:Date.now()+1500});
                }
                return reply(quote);
            }
            if (input.action === 'advance' || input.action === 'settle') return reply(wallet);
            attempts.push(input);
            if (restoringSession) await releaseConfirmation.promise;
            if (scenario === 'retry' && attempts.length === 1) return reply({ error: 'Reservation not committed. Please retry.' }, 503);
            if(scenario==='emailOutage'&&input.delivery==='email'){
                wallet={...wallet,mailReady:false};
                return reply({error:'Email delivery is unavailable. No copper was locked.'},503);
            }
            assert.equal(committed,false,'A request may reserve copper only once');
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
    const header = available => page.getByRole('button', { name: new RegExp('My wallet.*'+available+' (copper|available)','i') });
    const dialog = page.getByRole('dialog');
    const notice = page.getByRole('dialog',{name:'Copper reserved'});
    const overview = page.getByRole('region', { name: 'Your copper balance' });
    async function expectBalances(available, reserved) {
        await expect(header(available)).toBeVisible();
        for (const [name, count] of [['Available', available], ['Reserved', reserved]]) {
            const value = overview.getByText(name, { exact: true }).locator('..').getByRole('definition');
            await expect(value).toHaveText(String(count));
        }
    }
    const paidAction = page.getByRole('button', {name:'Use 1 copper',exact:true});
    const confirmAction = dialog.getByRole('button',{name:'Confirm',exact:true});
    const inViewport = locator => locator.evaluate(el=>{
        const box=el.getBoundingClientRect();
        return box.width>0&&box.height>0&&box.left>=0&&box.right<=innerWidth&&box.top>=0&&box.bottom<=innerHeight;
    });
    async function checkModal(){
        assert.ok(await dialog.evaluate(el=>el.matches(':modal')), 'Native modal must be in the top layer');
        assert.ok(await inViewport(dialog), 'Modal must fit the viewport');
        await page.keyboard.press('Escape');
        await page.mouse.click(1,1);
        await expect(dialog).toBeVisible();
        await page.keyboard.press('Tab');
        assert.ok(await dialog.evaluate(el=>el.contains(document.activeElement)), 'Keyboard stays in modal');
    }
    try {
        await page.goto('http://test.invalid/');
        await expect(header(initial.available)).toBeVisible();
        await page.locator('#market-selector').selectOption('BCH');
        await expect(paidAction).toBeDisabled();
        await expect(page.getByRole('button',{name:'Recheck eligibility for free'})).toBeVisible();
        if(cancelWhileLoading){
            await page.locator('#market-selector').selectOption('BTC');
            const request=page.waitForRequest(req=>req.method()==='POST'&&req.postDataJSON()?.instrument==='BTC');
            await paidAction.click();
            await request;
            await expect(confirmAction).toBeDisabled();
            await dialog.getByRole('button',{name:'Back',exact:true}).click();
            await expect(page.locator('#market-selector')).toBeEnabled();
        }
        await page.locator('#market-selector').selectOption('ETH');
        await page.evaluate(()=>window.scrollTo(0,0));
        assert.ok(await inViewport(paidAction),'Paid action must be visible at the top of Explore: '+JSON.stringify({bounds:await paidAction.boundingBox(),viewport:page.viewportSize()}));
        await paidAction.click();
        await expect(dialog).toContainText('Checking this market');
        await expect(confirmAction).toBeDisabled();
        await checkModal();
        releaseQuote.resolve();
        if(scenario==='expiredNegative'){
            await expect(dialog).toContainText('below the 70% historical minimum');
            await dialog.getByRole('button',{name:'Back',exact:true}).click();
            await expect(paidAction).toBeDisabled();
            await expect(paidAction).toBeEnabled();
            await paidAction.click();
        }
        if(scenario==='expiredOpen'){
            await expect(confirmAction).toBeEnabled();
            await expect(dialog).toContainText('This check expired');
            await expect(confirmAction).toBeDisabled();
            await expect(dialog).not.toContainText('Target close');
            await dialog.getByRole('button',{name:'Back',exact:true}).click();
            await paidAction.click();
        }
        await expect(confirmAction).toBeEnabled();
        if(cancelWhileLoading){
            const late=page.waitForResponse(response=>response.request().method()==='POST'&&response.request().postDataJSON()?.instrument==='BTC');
            releaseLateQuote.resolve();
            await (await late).finished();
            await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
            await expect(dialog).toHaveAccessibleName('Reserve 1 copper for Ethereum?');
            await expect(dialog.getByRole('alert')).toHaveCount(0);
        }
        await expect(dialog).toContainText('from '+initial.available+' to '+confirmed.available);
        await expect(dialog).toContainText('cannot undo');
        await expect(dialog).toContainText('Target close');
        assert.ok(await inViewport(confirmAction));
        await dialog.getByRole('button', { name: 'Back', exact: true }).click();
        await expect(dialog).toHaveCount(0);
        await expect(header(initial.available)).toBeVisible();
        assert.equal(attempts.length, 0, 'Cancelling must not submit a reservation');

        await paidAction.click();
        if(scenario==='emailOutage'){
            await dialog.getByRole('radio',{name:'Apply my wallet email preferences'}).check();
        }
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
        } else if (scenario === 'retry'||scenario==='emailOutage') {
            await expect(dialog.getByRole('alert')).toContainText(scenario==='emailOutage'?'Email delivery is unavailable':'Reservation not committed');
            if(scenario==='emailOutage'){
                await expect(dialog.getByRole('radio',{name:'Apply my wallet email preferences'})).toHaveCount(0);
                await expect(dialog).toContainText('Updates will appear in your wallet.');
                assert.equal(committed,false);
                assert.equal(wallet.available,initial.available);
                assert.equal(wallet.held,initial.held);
            }
            await expect.poll(() => recoveryReads).toBe(1);
            await expect(notice).toHaveCount(0);
            await expect(dialog).toContainText('from '+initial.available+' to '+confirmed.available);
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
            await expect(notice).toContainText('1 copper reserved for this prediction · '+confirmed.available+' available');
            await expect(notice).toContainText('Research started');
            await expect(notice).toContainText('Target close');
            await expect(notice).toContainText('until the closing-price verification cutoff');
            await checkModal();
            await notice.getByRole('button',{name:'View my predictions'}).click();
            await expectBalances(confirmed.available, confirmed.held);
            const ethResearch = page.getByRole('article', { name: 'Ethereum copper research' });
            await expect(ethResearch).toContainText('Research in progress');
            if (scenario === 'lostResponse') assert.equal(recoveryReads, 1, 'A wallet read must recover the committed reservation');
            if (scenario === 'accepted') {
                await page.reload();
                await expect(header(confirmed.available)).toBeVisible();
                await header(confirmed.available).click();
                await expectBalances(confirmed.available, confirmed.held);
                wallet = { ...initial, returned: 1, returnedBeforeIssue: 1, jobs: [{ ...job, status: 'released', releasedAt: now + 1000 }] };
                await page.getByRole('button', { name: 'Refresh wallet' }).click();
                await expectBalances(initial.available, initial.held);
                await expect(ethResearch).toContainText('Copper returned');
                await expect(notice).toHaveCount(0);
            }
        }
        assert.ok(committed);
        const confirm = { action: 'confirm', id: quote.id, accepted: true, delivery: 'wallet', policyVersion: quote.policyVersion };
        const expectedAttempts = scenario==='emailOutage'
            ? [{...confirm,delivery:'email'},confirm]
            : scenario==='retry' ? [confirm, confirm] : [confirm];
        assert.deepEqual(attempts, expectedAttempts);
        assert.deepEqual(pageErrors, []);
    } finally {
        releaseLateQuote.resolve();
        releaseQuote.resolve();
        releaseConfirmation.resolve();
        releaseRestore.resolve();
        await page.close();
    }
}

async function main() {
    const source = "import React from 'react';import {createRoot} from 'react-dom/client';import Workspace from './app/workspace';createRoot(document.getElementById('app')).render(<Workspace initialField='markets' initialBranch='crypto'/>);";
    const {js, css} = await buildWorkspaceFixture(root, source);
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true });
    try {
        for (const scenario of ['emailOutage', 'accepted', 'lateQuote', 'lateError', 'expiredNegative', 'expiredOpen', 'lostResponse', 'retry', 'sameOwner', 'otherOwner', 'signedOut']) {
            await exercise(browser, js, css, scenario);
            console.log('Passed copper reservation scenario '+scenario);
        }
    } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
