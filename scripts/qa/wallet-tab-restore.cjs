const {quoteEvidence}=require('./workspace-browser-fixture.cjs');
// Optional browser regression. Run with Playwright and its Chromium binary installed.
// CHROMIUM_PATH can select an existing Chromium binary.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { buildWorkspaceFixture } = require('./workspace-browser-fixture.cjs');
const { chromium, expect } = require('playwright/test');

const root = resolve(__dirname, '../..');
const dayMs=86_400_000;
function marketObservation(now){
    const referenceAt=Math.floor(now/dayMs)*dayMs;
    return {instrument:'ETH',referenceAt,referencePrice:105,venue:'Kraken',sourceUrl:'https://api.kraken.com/0/public/OHLC?pair=ETHUSD&interval=1440',
        checkedAt:now,barDate:new Date(referenceAt-dayMs).toISOString().slice(0,10),ratio:1.4,threshold:1.2};
}
async function checkHeldUpdate(page,card,current,setObservation){
    const summary=card.locator('summary').filter({hasText:/Market update/});
    await expect(summary).toHaveText('Market update · '+current.barDate+' · $105.00');
    await summary.click();
    await expect(card).toContainText('5.00% above the starting price');
    await expect(card.getByRole('link',{name:'Kraken source'})).toHaveAttribute('href',current.sourceUrl);
    const changes=[
        {...current,referenceAt:current.referenceAt-2*dayMs,checkedAt:current.checkedAt-2*dayMs,referencePrice:999},
        current,
        {...current,venue:'Coinbase Exchange',sourceUrl:'https://api.exchange.coinbase.com/products/ETH-USD/candles?granularity=86400',referencePrice:999},
        current,
    ];
    for(const update of changes){
        setObservation(update);
        const read=page.waitForResponse(response=>response.url().includes('/api/market-monitor?symbol=ETH'));
        await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
        await (await read).finished();
        if(update===current)await expect(summary).toContainText('$105.00');
        else{
            await expect(summary).toHaveCount(0);
            await expect(card).toContainText('The next verified close');
            await expect(card).not.toContainText('$999');
        }
    }
}
function deferred() {
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    return { promise, resolve };
}

async function exercise(browser, bundle, css, scenario) {
    const page = await browser.newPage({ viewport: (scenario==='accepted'||scenario==='economicWallet') ? {width:375,height:667} : scenario==='lateError' ? {width:320,height:568} : {width:1280,height:800} });
    page.setDefaultTimeout(10000);
    const now = Date.now();
    let observation=marketObservation(now);
    const quote = { id: 'b6426b75-bd12-4110-9900-f9e2dda37a98', instrument: 'ETH', eligible: true,
        ...quoteEvidence(), rangeCoverage: 95, toleranceCoverage: 95,
        expiresAt: now + 600_000, referenceAt: observation.referenceAt-3*dayMs, maturesAt: observation.referenceAt+12*dayMs, policyVersion: 'fixture' };
    const job = { id: quote.id, instrument: quote.instrument, status: 'researching', delivery: 'wallet',
        startedAt: now, referenceAt:quote.referenceAt,referencePrice:100,venue:'Kraken', maturesAt: quote.maturesAt, releasedAt: null, reason: null, completedChecks: 0,
        activeResearchMs: 0, minimumResearchMs: 600_000 };
    const fresh = { email: 'first@example.test', enrolled: true, mailReady: scenario==='emailOutage', granted: 2, available: 2, held: 0,
        consumed: 0, returned: 0, returnedBeforeIssue: 0, jobs: [], forecasts: [] };
    const existing = { ...job, id: '13e20384-38ba-4a8f-8caa-5b9aacbf0ea0', instrument: 'BTC' };
    const initial = scenario === 'lostResponse' ? { ...fresh, held: 1, available: 1, jobs: [existing] } : fresh;
    if(scenario==='economicWallet')Object.assign(initial,{available:1,consumed:1,trialCopper:{granted:1,available:0,held:0,used:1}});
    const confirmed = { ...initial, held: initial.held + 1, available: initial.available - 1, jobs: [job, ...initial.jobs] };
    const releaseConfirmation = deferred(), releaseRestore = deferred(), releaseQuote = deferred(), releaseLateQuote = deferred();
    const restoringSession = ['sameOwner', 'otherOwner', 'signedOut'].includes(scenario);
    const crossGroup=scenario==='crossGroupPicker'||scenario==='crossGroupDomain';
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
        if (path === '/api/demo/preferences') return reply({ready:false,refund:false,result:false,daily:false,weekly:false,legacy:false,progressTime:null,progressZone:null,hasLegacy:false});
        if (path === '/api/market-monitor') return reply({observation:new URL(request.url()).searchParams.get('symbol')==='ETH'?observation:null});
        if(path==='/api/trial/markets'&&new URL(request.url()).searchParams.has('copper')){
            return reply({screens:{[crossGroup?'AAPL':'BTC']:{state:'passed',checkedAt:now,validUntil:now+60_000},BCH:{state:'below',checkedAt:now,validUntil:now+60_000}}});
        }
        if (path === '/api/trial/markets') return reply({ markets: [{ symbol: 'ETH', name: 'Ethereum' }] });
        if (path === '/api/research') return reply({ research: [] });
        if (path !== '/api/demo') return route.abort();
        if (request.method() === 'POST') {
            const input = request.postDataJSON();
            if (input.action === 'quote') {
                assert.equal(input.days,15);
                if(cancelWhileLoading&&input.instrument==='BTC'){
                    await releaseLateQuote.promise;
                    return scenario==='lateError'?reply({error:'Abandoned market check failed.'},503):reply({...quote,instrument:'BTC',id:'abandoned'});
                }
                assert.equal(input.funding,'regular');
                await releaseQuote.promise;
                quotes++;
                if(quotes===1&&(scenario==='expiredNegative'||scenario==='expiredOpen')){
                    const negative=scenario==='expiredNegative';
                    return reply({...quote,...quoteEvidence(negative?10:19),expiresAt:Date.now()+1500});
                }
                if(crossGroup&&input.instrument==='AAPL')return reply({...quote,instrument:'AAPL'});
                if((scenario==='alternative'||crossGroup)&&quotes===1)return reply({...quote,...quoteEvidence(13,21)});
                if(scenario==='alternative'&&input.instrument==='BTC')return reply({...quote,instrument:'BTC',id:'b8f3670b-b598-4728-808b-ebce4347bcaa'});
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
    const paidAction = page.getByRole('button', {name:'Check copper eligibility',exact:true});
    const confirmAction = dialog.getByRole('button',{name:'Confirm reservation',exact:true});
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
        if(scenario==='timeout')await page.clock.install();
        await page.goto('http://test.invalid/');
        await expect(header(initial.available)).toBeVisible();
        const publicDomain=scenario==='economicWallet'||scenario==='crossGroupDomain';
        if(publicDomain){
            await page.getByRole('button',{name:'Choose another category'}).click();
            await page.getByRole('link',{name:/World events/}).click();
            await page.locator('#research-branch').selectOption('economic');
            const trigger=page.getByRole('button',{name:'Choose a market and date window for copper'});
            await expect(trigger).toHaveAttribute('aria-expanded','false');
            await trigger.click();
            await expect(page.getByText(/annual household basket has its own forecast/)).toBeVisible();
            await expect(page.getByRole('button',{name:'Check demo trial copper'})).toHaveCount(0);
        }
        const selector=page.locator('#market-selector');
        if(crossGroup&&!publicDomain){
            const offered=selector.locator('optgroup[label="Passed in another market type"] option[value="AAPL"]');
            await expect(offered).toHaveCount(1);
            await expect(offered).toContainText('Stocks');
            await selector.selectOption('AAPL');
            await expect(page.locator('#research-branch')).toHaveValue('equities');
            await expect(page.locator('#copper-window')).toBeFocused();
            await expect(page.locator('#copper-window')).toHaveValue('');
            assert.equal(quotes,0);
            await page.locator('#research-branch').selectOption('crypto');
        }else{
            const passed=selector.locator('optgroup[label="Passed the latest copper check"]');
            await expect(passed.locator('option[value="'+(crossGroup?'AAPL':'BTC')+'"]')).toHaveCount(1);
            await expect(selector.locator('option[value="BCH"]')).toHaveCount(1);
        }
        const windowChoice=page.locator('#copper-window');
        async function selectWindow(){
            await expect(windowChoice).toHaveValue('');
            await expect(paidAction).toBeDisabled();
            await windowChoice.selectOption('15');
        }
        if(!publicDomain){
            await selector.selectOption('BCH');
            await selectWindow();
            await expect(paidAction).toBeEnabled();
            await expect(page.locator('#copper-action-hint')).toContainText('last check did not qualify');
        }
        if(cancelWhileLoading){
            await page.locator('#market-selector').selectOption('BTC');
            await selectWindow();
            const request=page.waitForRequest(req=>req.method()==='POST'&&req.postDataJSON()?.instrument==='BTC');
            await paidAction.click();
            await request;
            await expect(confirmAction).toHaveCount(0);
            await dialog.getByRole('button',{name:'Back',exact:true}).click();
            await expect(page.locator('#market-selector')).toBeEnabled();
        }
        await page.locator('#market-selector').selectOption('ETH');
        await selectWindow();
        await page.evaluate(()=>window.scrollTo(0,0));
        if(!publicDomain)assert.ok(await inViewport(paidAction),'Paid action must be visible at the top of Explore: '+JSON.stringify({bounds:await paidAction.boundingBox(),viewport:page.viewportSize()}));
        await paidAction.click();
        await expect(dialog).toContainText('Checking this market');
        await expect(confirmAction).toHaveCount(0);
        await checkModal();
        if(scenario==='timeout'){
            await page.clock.fastForward(55_100);
            await expect(dialog.getByRole('alert')).toContainText('timed out');
            await expect(confirmAction).toHaveCount(0);
            assert.equal(attempts.length,0);
            await dialog.getByRole('button',{name:'Retry market check'}).click();
        }
        releaseQuote.resolve();
        if(crossGroup){
            await expect(confirmAction).toHaveCount(0);
            await dialog.getByRole('button',{name:'Check AAPL · Stocks',exact:true}).click();
            await expect(dialog).toHaveCount(0);
            await expect(page.locator('#research-branch')).toHaveValue(publicDomain?'economic':'equities');
            await expect(selector).toHaveValue('AAPL');
            await expect(windowChoice).toBeFocused();
            await selectWindow();
            assert.equal(quotes,1);
            await paidAction.click();
            await expect(dialog).toHaveAccessibleName(/Reserve 1 regular copper for Apple/);
            await expect(confirmAction).toBeEnabled();
            assert.equal(quotes,2);
            assert.equal(attempts.length,0);
            return;
        }
        if(scenario==='alternative'){
            await expect(dialog.getByRole('status')).toContainText('Your copper is still available');
            await expect(confirmAction).toHaveCount(0);
            const quoteCount=quotes;
            await dialog.getByRole('button',{name:'Check BTC',exact:true}).click();
            await expect(dialog).toHaveCount(0);
            await expect(windowChoice).toBeFocused();
            await selectWindow();
            assert.equal(quotes,quoteCount,'Changing the market and selecting its window must not request a quote');
            await paidAction.click();
            await expect(dialog).toHaveAccessibleName('Reserve 1 regular copper for Bitcoin?');
            await expect(confirmAction).toBeEnabled();
            assert.equal(attempts.length,0,'Checking a measured alternative must never reserve a token');
            await dialog.getByRole('button',{name:'Back',exact:true}).click();
            await expect(page.locator('#market-selector')).toHaveValue('BTC');
            await page.locator('#market-selector').selectOption('ETH');
            await selectWindow();
            await paidAction.click();
        }
        if(scenario==='expiredNegative'){
            await expect(dialog).toContainText('Historical confidence score · 32.74%');
            await expect(dialog).toContainText('Success rate across 300 dated checks · 50.00%');
            await expect(dialog).toContainText('The success rate across dated checks must be higher. No copper was reserved.');
            await expect(confirmAction).toHaveCount(0);
            await expect(dialog.getByRole('button',{name:'Check BTC',exact:true})).toBeVisible();
            await dialog.getByRole('button',{name:'Choose another market',exact:true}).click();
            await expect(page.locator('#market-selector')).toBeFocused();
            await page.locator('#market-selector').selectOption('ETH');
            await selectWindow();
            await paidAction.click();
        }
        if(scenario==='expiredOpen'){
            await expect(confirmAction).toBeEnabled();
            await expect(dialog).toContainText('This check expired');
            await expect(confirmAction).toHaveCount(0);
            await expect(dialog).not.toContainText('Target close');
            await dialog.getByRole('button',{name:'Retry market check',exact:true}).click();
        }
        await expect(confirmAction).toBeEnabled();
        if(cancelWhileLoading){
            const late=page.waitForResponse(response=>response.request().method()==='POST'&&response.request().postDataJSON()?.instrument==='BTC');
            releaseLateQuote.resolve();
            await (await late).finished();
            await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
            await expect(dialog).toHaveAccessibleName('Reserve 1 regular copper for Ethereum?');
            await expect(dialog.getByRole('alert')).toHaveCount(0);
        }
        await expect(dialog).toContainText('from '+initial.available+' to '+confirmed.available);
        await expect(dialog).toContainText('cannot undo');
        await expect(dialog.locator('.copper-outcome-date strong time')).toHaveAttribute('datetime',new Date(quote.maturesAt).toISOString());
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
        await dialog.getByRole('button', { name: 'Confirm reservation', exact: true }).click();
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
            await dialog.getByRole('button', { name: 'Confirm reservation', exact: true }).click();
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
            await expect(notice.locator('.copper-outcome-date strong time')).toHaveAttribute('datetime',new Date(quote.maturesAt).toISOString());
            await expect(notice).toContainText('Below 70%, it returns');
            await expect(notice).toContainText('Target close');
            await expect(notice).toContainText('until the closing-price verification cutoff');
            await checkModal();
            await notice.getByRole('button',{name:'View my predictions'}).click();
            await expectBalances(confirmed.available, confirmed.held);
            const ethResearch = page.getByRole('article', { name: 'Ethereum copper research' });
            await expect(ethResearch).toContainText('Research in progress');
            if (scenario === 'lostResponse') assert.equal(recoveryReads, 1, 'A wallet read must recover the committed reservation');
            if (scenario === 'accepted') {
                await checkHeldUpdate(page,ethResearch,observation,next=>{observation=next;});
                await expectBalances(confirmed.available,confirmed.held);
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
        const confirm = { action: 'confirm', funding:'regular', id: quote.id, accepted: true, delivery: 'wallet', policyVersion: quote.policyVersion };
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

async function exercisePriceResult(browser,bundle,css,width){
    const page=await browser.newPage({viewport:{width,height:width===320?568:width===375?667:800}});
    const day=86_400_000, referenceAt=Math.floor(Date.now()/day)*day;
    const score={count:20,rangeHits:14,toleranceHits:15,mape:2,intervalLoss:1};
    const forecast={id:'included-eth',model:'ent-market-regimes-v6',instrument:'ETH',days:15,priceDays:500,
        issuedAt:Date.now(),maturesAt:referenceAt+15*day,referenceAt,referencePrice:100,estimate:104,lower:98,upper:110,
        historyProvider:'Kraken',historyUrl:'https://api.kraken.com/0/public/OHLC?pair=ETHUSD&interval=1440',
        backtest:{ent:score,standard:score,noChange:score},fit:{protocol:'rolling-origin'},
        state:{tau:1,threshold:1.2,support:.5,disruption:.45},scenarios:[],sources:[],
        comparison:{standard:{estimate:101}},confidence:{status:'no-added-skill'}};
    const wallet={email:'member@example.test',enrolled:true,granted:2,available:2,held:0,consumed:0,
        returned:0,returnedBeforeIssue:0,jobs:[],forecasts:[],mailReady:false};
    let used=false,observation=marketObservation(Date.now());
    const quotes=[];
    await page.route('**/*',route=>{
        const req=route.request(),url=new URL(req.url());
        const json=data=>route.fulfill({json:data});
        switch(url.pathname){
            case '/':return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="en" class="dark"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="app"></div><script src="/ui.js"></script></html>'});
            case '/app.css':return route.fulfill({contentType:'text/css',body:css});
            case '/ui.js':return route.fulfill({contentType:'application/javascript',body:bundle});
            case '/api/demo/preview':return json(url.searchParams.has('status')?{used,canOpenPrevious:used}:{preview:used?{selection:'/api/trial/explore',issuedAt:forecast.issuedAt,result:{forecast}}:null});
            case '/api/trial/explore':assert.deepEqual(req.postDataJSON(),{instrument:'ETH',days:15});used=true;return json({forecast});
            case '/api/research':return json({research:[]});
            case '/api/market-monitor':return json({observation});
            case '/api/demo/preferences':return json({ready:false,refund:false,result:false,daily:false,weekly:false,legacy:false,progressTime:null,progressZone:null,hasLegacy:false});
            case '/api/demo':
                if(req.method()==='GET')return json(wallet);
                if(req.postDataJSON().action==='settle')return json({...wallet,asOf:Date.now()});
                assert.equal(req.postDataJSON().action,'quote');
                assert.equal(req.postDataJSON().days,15);
                quotes.push(req.postDataJSON().instrument);
                return json({id:'quote',instrument:'ETH',...quoteEvidence(),rangeCoverage:95,toleranceCoverage:95,
                    referenceAt,maturesAt:referenceAt+15*day,expiresAt:Date.now()+600_000,policyVersion:'fixture'});
            default:return route.fulfill({status:404,json:{error:'Unsupported fixture route'}});
        }
    });
    try{
        await page.goto('http://test.invalid/');
        await page.locator('#market-selector').selectOption('ETH');
        const preview=page.getByRole('button',{name:'Run my quick preview'});
        await expect(preview).toBeDisabled();
        await expect(page.locator('#copper-window')).toHaveValue('');
        await page.locator('#copper-window').selectOption('15');
        await preview.click();
        const metadata=page.getByRole('region',{name:'Market and forecast details'});
        await expect(metadata).toContainText('ETH/USD · Kraken · 15 calendar days');
        await expect(metadata).toContainText('Reference close');
        await expect(metadata).toContainText('2 regular available · 0 reserved · 0 used');
        await expect(metadata).toContainText('check this market’s eligibility for free');
        await expect(page.getByText('Your copper wallet',{exact:true})).toHaveCount(1);
        assert.ok(await metadata.evaluate(el=>el.previousElementSibling?.classList.contains('plain-reading')));
        assert.ok(await metadata.evaluate(el=>el.nextElementSibling?.classList.contains('price-outlook-confidence')));
        for(const dark of [true,false]){
            const colors=await metadata.evaluate((el,night)=>{
                document.documentElement.classList.toggle('dark',night);
                return ['.market-window-line','.copper-available'].map(s=>getComputedStyle(el.querySelector(s)).color)
                    .concat(getComputedStyle(el.closest('.price-outlook')).backgroundColor);
            },dark);
            assert.equal(colors[0],colors[1]);
            const light=color=>color.match(/\d+(?:\.\d+)?/g).slice(0,3).map(Number)
                .map(n=>n/255).map(n=>n<=0.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((sum,n,i)=>sum+n*[.2126,.7152,.0722][i],0);
            const [l1,l2]=[light(colors[0]),light(colors[2])].sort((a,b)=>b-a);
            assert.ok((l1+.05)/(l2+.05)>=4.5,'Metadata and balance must have readable text contrast');
        }
        const paid=page.getByRole('button',{name:'Check copper eligibility',exact:true});
        const windowChoice=page.locator('#copper-window');
        await expect(windowChoice).toHaveValue('');
        await expect(paid).toBeDisabled();
        await windowChoice.selectOption('15');
        await page.evaluate(()=>window.scrollTo(0,0));
        const box=await paid.boundingBox();
        assert.ok(box&&box.y>=0&&box.y+box.height<=page.viewportSize().height,'Fresh result retains a visible reservation action');
        await paid.click();
        await expect(page.getByRole('dialog')).toContainText('expected outcome or copper return');
        await page.getByRole('button',{name:'Back',exact:true}).click();
        await page.getByRole('button',{name:'Back to Markets'}).click();
        await page.locator('#market-selector').selectOption('BTC');
        await page.getByRole('tab',{name:'Previous predictions'}).click();
        await expect(metadata).toContainText('ETH/USD · Kraken · 15 calendar days');
        await expect(metadata).toContainText('2 regular available · 0 reserved · 0 used');
        await expect(metadata).not.toContainText('eligibility');
        await expect(paid).toHaveCount(0);
        assert.deepEqual(quotes,['ETH']);
        if(width===1280){
            const issued={...forecast,id:'held-copper',referenceAt:referenceAt-3*day,maturesAt:referenceAt+12*day};
            Object.assign(wallet,{held:1,available:1,forecasts:[{id:issued.id,instrument:'ETH',status:'held',
                maturesAt:issued.maturesAt,confirmedAt:issued.referenceAt,usesScoreTerms:true,forecast:issued,emailStatus:'wallet_only'}]});
            await page.getByRole('button',{name:'Refresh wallet'}).click();
            const card=page.getByRole('article').filter({has:page.getByRole('button',{name:'Ethereum forecast'})});
            await checkHeldUpdate(page,card,observation,next=>{observation=next;});
            await card.getByRole('button',{name:'Ethereum forecast'}).click();
            await expect(page.getByText('The model expects Ethereum to close around',{exact:false})).toContainText('$104.00');
            await expect(page.getByRole('region',{name:'Copper settlement'})).toContainText('Forecast ready · copper held');
            await expect(paid).toHaveCount(0);
        }
    }finally{await page.close();}
}

async function main() {
    const source = "import React from 'react';import {createRoot} from 'react-dom/client';import Workspace from './app/workspace';createRoot(document.getElementById('app')).render(<Workspace initialField='markets' initialBranch='crypto'/>);";
    const {js, css} = await buildWorkspaceFixture(root, source);
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, headless: true });
    try {
        for(const width of [320,375,1280]){
            await exercisePriceResult(browser,js,css,width);
            console.log('Passed signed-in price metadata at '+width+'px');
        }
        for (const scenario of ['crossGroupPicker','crossGroupDomain','economicWallet','emailOutage', 'timeout','alternative','accepted', 'lateQuote', 'lateError', 'expiredNegative', 'expiredOpen', 'lostResponse', 'retry', 'sameOwner', 'otherOwner', 'signedOut']) {
            await exercise(browser, js, css, scenario);
            console.log('Passed copper reservation scenario '+scenario);
        }
    } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
