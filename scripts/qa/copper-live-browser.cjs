// A signed-in market selection may refresh freely. Spending requires the user's explicit confirmation.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { chromium, expect } = require('playwright/test');
const { buildWorkspaceFixture,quoteEvidence } = require('./workspace-browser-fixture.cjs');

const root = resolve(__dirname, '../..');
const time = Date.UTC(2026, 10, 30, 12);
const day = 86_400_000;
const source = `import {createRoot} from 'react-dom/client';
import Workspace from './app/workspace';
createRoot(document.getElementById('app')).render(<Workspace initialField="markets" initialBranch="crypto" />);`;
const trial = {granted:1, available:1, held:0, used:0};
const fresh = {email:'member@example.test', enrolled:true, mailReady:false,
    granted:2, available:2, held:0, consumed:0, returned:0, returnedBeforeIssue:0,
    trialCopper:trial, jobs:[], forecasts:[]};

function reading(symbol, count) {
    return {checkedAt:new Date(time).toISOString(), readings:[{
        label:'Latest trade', value:symbol+' observation '+count, period:new Date(time-20_000).toISOString(),
        source:'Kraken', url:'https://www.kraken.com/',
    }]};
}

async function setHidden(page, hidden) {
    await page.evaluate(hidden => {
        Object.defineProperty(document,'hidden',{configurable:true,value:hidden});
        Object.defineProperty(document,'visibilityState',{configurable:true,value:hidden?'hidden':'visible'});
        document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
}

async function run(browser, fixture, width) {
    const page = await browser.newPage({ viewport:{width,height:width===320?568:740} });
    const ticker = page.getByRole('region',{name:'Live evidence'});
    const quotes = [], confirmations = [], requests = [], errors = [];
    const waitForSecond = Promise.withResolvers(), releaseStale = Promise.withResolvers();
    const walletResponse = Promise.withResolvers();
    let walletRead='normal',manualReads=0;
    let signedIn = false, failNext = false, repeatReading = '', wallet = structuredClone(fresh);
    page.on('pageerror', error => errors.push(error.message));
    await page.clock.install({time:new Date(time)});
    await page.clock.pauseAt(new Date(time+1000));
    await page.route('**/*', async route => {
        const request = route.request(), url = new URL(request.url());
        const reply = (json,status=200) => route.fulfill({json,status});
        switch (url.pathname) {
            case '/': return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="en" class="dark"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="app"></div><script src="/ui.js"></script></html>'});
            case '/app.css': return route.fulfill({contentType:'text/css',body:fixture.css});
            case '/ui.js': return route.fulfill({contentType:'application/javascript',body:fixture.js});
            case '/api/demo/preview': return reply({used:true,canOpenPrevious:false,preview:null});
            case '/api/research': return reply({research:[]});
            case '/api/demo/preferences': return reply({ready:false,refund:false,result:false,daily:false,weekly:false});
            case '/api/research/ticker': {
                assert.equal(request.method(),'GET');
                assert.ok(signedIn, 'Guest must never start a research ticker');
                assert.equal(url.searchParams.get('kind'),'market');
                const symbol=url.searchParams.get('target');
                requests.push(symbol);
                const count=requests.filter(s=>s===symbol).length;
                if(symbol==='ETH' && count===2) await waitForSecond.promise;
                if(symbol==='ETH' && count===4) await releaseStale.promise;
                if(failNext){failNext=false;return reply({error:'Source temporarily unavailable.'},503);}
                if(repeatReading){
                    const result=reading(symbol,3);
                    if(repeatReading==='unchanged')result.checkedAt=new Date(time+30_000).toISOString();
                    repeatReading='';
                    return reply(result);
                }
                return reply(reading(symbol,count));
            }
            case '/api/trial/history-check': {
                assert.equal(request.method(),'POST');
                const {instrument}=request.postDataJSON();
                const all={ent:6,standard:6.3,noChange:5.7,count:20,jointHits:15};
                return reply({instrument,historyProvider:'Coinbase Exchange',referenceAt:time-day,holdoutFrom:time-350*day,
                    indicators:[{domain:'Household expectations',provider:'Survey',latest:time-9*day,group:'households',sourceUrl:'https://fixture.test/series'}],
                    excluded:[{domain:'Energy',reason:'Source unavailable'}],backtest:{ent:{count:20}},review:{all,same:all,other:null,
                    groups:1,series:1,ratio:.8,boundary:1.2,run:3,above:false,transition:true,singleFlips:0,pairs:0,pairFlips:0,largest:{groups:['households'],delta:.1}}});
            }
            case '/api/demo': {
                if(request.method()==='GET'){
                    if(!signedIn)return reply({error:'Sign in.',guestView:'guest-view'},401);
                    return reply({...wallet,asOf:time});
                }
                const body=request.postDataJSON();
                if(body.action==='advance') return reply(wallet);
                if(body.action==='settle'){
                    assert.ok(signedIn);
                    manualReads++;
                    if(walletRead==='slow')await walletResponse.promise;
                    if(walletRead==='fail')return reply({error:'Temporary read failure'},503);
                    return reply({...wallet,asOf:time});
                }
                if(body.action==='quote'){
                    assert.equal(body.days,15);
                    assert.ok(['regular','trial'].includes(body.funding||'regular'));
                    const funding=body.funding||'regular';
                    const quote={funding,id:'94a03608-f214-4db2-87a3-00000000000'+(quotes.length+1),
                        instrument:body.instrument,...quoteEvidence(),rangeCoverage:95,toleranceCoverage:95,
                        expiresAt:time+60*60_000,referenceAt:time-day/2,maturesAt:time-day/2+15*day,
                        policyVersion:funding==='trial'?'demo-copper-research-trial-v1':'demo-copper-research-v5'};
                    quotes.push(quote);
                    return reply(quote);
                }
                assert.equal(body.action,'confirm');
                const quote=quotes.find(q=>q.id===body.id);
                assert.ok(quote);
                assert.equal(body.funding,quote.funding);
                assert.equal(body.policyVersion,quote.policyVersion);
                assert.equal(body.accepted,true);
                assert.equal(body.delivery,'wallet');
                assert.equal(confirmations.length,0);
                confirmations.push(body);
                assert.equal(quote.funding,'trial');
                const job={id:quote.id,funding:'trial',instrument:quote.instrument,status:'researching',delivery:'wallet',
                    startedAt:time,referenceAt:quote.referenceAt,referencePrice:100,venue:'Kraken',maturesAt:quote.maturesAt,
                    releasedAt:null,reason:null,completedChecks:3,activeResearchMs:12000,minimumResearchMs:600000};
                wallet={...wallet,trialCopper:{...trial,available:0,held:1},jobs:[job]};
                return reply(wallet);
            }
            default: return reply({error:'No fixture for this optional source.'},404);
        }
    });
    try {
        await page.goto('https://fixture.test/');
        const market=page.locator('#market-selector');
        await market.selectOption('ETH');
        await expect(ticker).toHaveCount(0);
        const comparison=page.getByRole('region',{name:'Past performance'});
        await comparison.getByRole('button',{name:'Compare historical forecasts'}).click();
        await expect(comparison).toContainText('Keeping the last price did as well or better');
        await comparison.getByText('Which sources counted?').click();
        await expect(comparison.getByText(/Energy · excluded/)).toBeVisible();
        await comparison.getByText(/How stable was/).click();
        await expect(comparison).toContainText('last 3 consecutive readings');
        assert.equal(quotes.length+confirmations.length,0);
        await market.selectOption('BTC');
        await expect(comparison).not.toContainText('Keeping the last price');
        await expect(page.locator('#copper-window')).toHaveCount(1);
        await page.clock.runFor(31_000);
        assert.deepEqual(requests,[]);

        signedIn=true;
        await page.reload();
        await market.selectOption('ETH');
        await expect(ticker).toContainText('ETH observation 1');
        const trialAction=page.getByRole('button',{name:'Check demo trial copper',exact:true});
        const regularAction=page.getByRole('button',{name:'Check regular copper',exact:true});
        const windowChoice=page.locator('#copper-window');
        await expect(windowChoice).toHaveValue('');
        await expect(trialAction).toBeDisabled();
        await expect(regularAction).toBeDisabled();
        await windowChoice.selectOption('15');
        await expect(trialAction).toBeEnabled();
        await expect(regularAction).toBeEnabled();
        for(const button of [trialAction,regularAction]){
            await expect(button).toHaveAttribute('aria-haspopup','dialog');
            await expect(button).toHaveAccessibleDescription(/check is free/i);
            const box=await button.boundingBox();
            assert.ok(box && box.height>=44 && box.x>=0 && box.x+box.width<=width+1,
                'Each copper choice should be a touch-sized button within the page at '+width+'px');
        }
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Page overflows horizontally');
        await page.clock.runFor(24_000);
        assert.deepEqual(requests,['ETH']);
        await page.clock.runFor(1000);
        await expect.poll(()=>requests).toEqual(['ETH','ETH']);
        await expect(ticker.getByRole('timer')).toHaveText('5s');
        await expect(ticker.getByRole('status')).toContainText('Checking source updates');
        await page.clock.runFor(2000);
        assert.deepEqual(requests,['ETH','ETH'], 'A slow refresh cannot launch another');
        waitForSecond.resolve();
        await expect(ticker).toContainText('ETH observation 2');

        await setHidden(page,true);
        const hiddenChecks=requests.length;
        await page.clock.runFor(65_000);
        assert.equal(requests.length,hiddenChecks);
        await setHidden(page,false);
        await expect(ticker).toContainText('ETH observation 3');

        await ticker.getByRole('button',{name:'Refresh now'}).click();
        await expect.poll(()=>requests.filter(s=>s==='ETH').length).toBe(4);
        await market.selectOption('BTC');
        await expect(windowChoice).toHaveValue('');
        await expect(regularAction).toBeDisabled();
        await expect(ticker).toContainText('BTC observation 1');
        releaseStale.resolve();
        await page.clock.runFor(1000);
        await expect(ticker).not.toContainText('ETH observation');
        failNext=true;
        await ticker.getByRole('button',{name:'Refresh now'}).click();
        await expect(ticker).toContainText('Last check failed');
        await expect(ticker).toContainText('BTC observation 1');
        await ticker.getByRole('button',{name:'Retry now'}).click();
        await expect(ticker).toContainText('BTC observation 3');
        repeatReading='cached';
        await ticker.getByRole('button',{name:'Refresh now'}).click();
        await expect(ticker.getByRole('status')).toHaveText('Showing the latest saved source check.');
        repeatReading='unchanged';
        await ticker.getByRole('button',{name:'Refresh now'}).click();
        await expect(ticker.getByRole('status')).toHaveText('Checked again. The source readings are unchanged.');
        assert.equal(quotes.length,0);
        assert.equal(confirmations.length,0);

        const dialog=page.getByRole('dialog');
        await windowChoice.selectOption('15');
        await regularAction.click();
        const confirm=dialog.getByRole('button',{name:'Confirm reservation',exact:true});
        await expect(confirm).toBeEnabled();
        assert.equal(quotes.at(-1).funding,'regular');
        await dialog.getByRole('button',{name:'Back',exact:true}).click();
        assert.equal(confirmations.length,0);

        await trialAction.click();
        await expect(confirm).toBeEnabled();
        assert.equal(quotes.at(-1).funding,'trial');
        await expect(dialog).toContainText(/trial/i);
        // Even a refresh interval spent reading terms must never press Confirm.
        await page.clock.runFor(31_000);
        assert.equal(confirmations.length,0);
        const box=await confirm.boundingBox();
        assert.ok(box && box.x>=0 && box.y>=0 && box.x+box.width<=width+1 && box.y+box.height<=page.viewportSize().height+1,
            'The confirm action must remain reachable in the viewport at '+width+'px');
        await confirm.click();
        await expect.poll(()=>confirmations.length).toBe(1);
        await expect(page.getByRole('dialog')).toContainText(/trial/i);
        assert.equal(wallet.available,2);
        assert.deepEqual(wallet.trialCopper,{granted:1,available:0,held:1,used:0});
        await dialog.getByRole('button',{name:'View my predictions'}).click();
        await expect(page.getByRole('heading',{name:'Previous predictions'})).toBeVisible();
        await expect(page.getByRole('region',{name:'Free demo trial copper'})).toContainText('1 trial copper reserved');
        await expect(ticker).toContainText('3 completed checks');
        await expect(ticker).toContainText('0m 12s of recorded work');
        await expect(ticker).toContainText('BTC observation');
        const refreshWallet=page.getByRole('button',{name:'Refresh wallet',exact:true});
        walletRead='slow';
        await refreshWallet.click();
        await expect(page.getByRole('button',{name:'Refreshing wallet…'})).toBeDisabled();
        await expect(page.getByText('Checking your balance, research and any due closing prices…')).toBeVisible();
        await page.clock.runFor(3_000);
        assert.equal(manualReads,1,'The active research worker must not replace an in-flight wallet check');
        walletResponse.resolve();
        await expect(page.getByText(/Wallet checked at .*Balance unchanged/)).toBeVisible();
        walletRead='fail';
        await refreshWallet.click();
        await expect(page.getByText(/Wallet refresh did not finish/)).toBeVisible();
        await expect(page.getByRole('region',{name:'Free demo trial copper'})).toBeVisible();
        walletRead='normal';wallet={...wallet,available:1,held:1};
        await refreshWallet.click();
        await expect(page.getByText(/Balance updated\. 1 regular copper available/)).toBeVisible();
        assert.equal(confirmations.length,1);
        assert.deepEqual(errors,[]);
        console.log('Passed wallet refresh, evidence freshness, trial funding, hidden tab, retry and explicit spend at '+width+'px');
    } finally {waitForSecond.resolve();releaseStale.resolve();walletResponse.resolve();await page.close();}
}

async function main() {
    const fixture=await buildWorkspaceFixture(root,source);
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
    try {for(const width of [320,375,1280]) await run(browser,fixture,width);}
    finally {await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
