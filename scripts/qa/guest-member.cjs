// Browser regression for the forecast and account UI. Network responses are isolated fixtures.
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { buildWorkspaceFixture } = require('./workspace-browser-fixture.cjs');
const { chromium, expect } = require('playwright/test');

const root = resolve(__dirname, '../..');
const source = `import {createRoot} from 'react-dom/client';
import Workspace from './app/workspace';
createRoot(document.getElementById('app')).render(<Workspace initialField="events" initialBranch="sky"/>);`;

function luminance(cssColor) {
    const rgb = cssColor.match(/\d+/g).slice(0,3).map(value=>Number(value)/255);
    const linear = rgb.map(channel=>channel<=.04045?channel/12.92:((channel+.055)/1.055)**2.4);
    return .2126*linear[0]+.7152*linear[1]+.0722*linear[2];
}

async function exercise(browser, bundle, css, width) {
    const context=await browser.newContext({viewport:{width,height:667}});
    if(width===375)await context.addInitScript(()=>{
        const original=Storage.prototype.setItem;
        Storage.prototype.setItem=function(key,value){
            if(key==='necessity-preview-changed')throw new DOMException('Storage unavailable','SecurityError');
            return original.call(this,key,value);
        };
    });
    const page=await context.newPage();
    let member=false, used=false, saved=true, issues=0, guestView='first-view';
    const errors=[], historyReads=new Map();
    const started=Promise.withResolvers(), release=Promise.withResolvers();
    page.on('pageerror',error=>errors.push(error.message));
    const phases=['New Moon','First Quarter','Full Moon','Last Quarter'].map((phase,index)=>({
        phase,at:new Date(Date.now()+(index+1)*7*86400000).toISOString(),
    }));
    const result={kind:'moon',phases};
    const wallet={email:'alpha@example.test',enrolled:true,granted:2,available:2,held:0,consumed:0,returned:0,returnedBeforeIssue:0,jobs:[],forecasts:[]};
    await page.context().route('**/*',async route=>{
        const url=new URL(route.request().url());
        switch(url.pathname){
            case '/':return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="en" class="dark"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="app"></div><script src="/app.js"></script></html>'});
            case '/app.css':return route.fulfill({contentType:'text/css',body:css});
            case '/app.js':return route.fulfill({contentType:'application/javascript',body:bundle});
            case '/api/demo':return route.fulfill({status:member?200:401,json:member?wallet:{error:'Sign in.',guestView}});
            case '/api/demo/preview': {
                if(url.searchParams.has('status'))return route.fulfill({json:{used,canOpenPrevious:used&&saved}});
                const reader=route.request().frame().page();
                historyReads.set(reader,1+(historyReads.get(reader)??0));
                return route.fulfill({json:{preview:used&&saved?{selection:'/api/sky?moon',issuedAt:Date.now(),result}:null}});
            }
            case '/api/research':return route.fulfill({json:{research:[]}});
            case '/api/sky':
                if(route.request().method()==='GET')return route.fulfill({json:{refreshAt:Date.parse(phases[0].at),endsAt:Date.parse(phases[3].at)}});
                issues++;
                if(width<500&&issues===1){started.resolve();await release.promise;}
                if(!member)used=true;
                return route.fulfill({json:result});
            default:return route.fulfill({status:404,json:{error:'Unsupported fixture request'}});
        }
    });
    try {
        await page.goto('https://test.invalid/');
        await page.locator('#sky-target').selectOption('moon');
        if(width<500){
            const second=await page.context().newPage();
            try{
                await second.goto('https://test.invalid/');
                await second.getByRole('tab',{name:'Previous predictions'}).click();
                await expect(second.getByText('Your free forecast will appear here after you run it.')).toBeVisible();
                await page.getByRole('button',{name:'Check the lunar calendar'}).click();
                await started.promise;
                await page.getByRole('tab',{name:'Previous predictions'}).click();
                await expect(page.getByText('Your free forecast will appear here after you run it.')).toBeVisible();
                release.resolve();
                for(const reader of [page,second]){
                    await reader.bringToFront();
                    if(width===375&&reader===second)await reader.evaluate(()=>window.dispatchEvent(new Event('focus')));
                    await expect(reader.getByRole('heading',{name:'Your saved forecast'})).toBeVisible();
                    await expect(reader.getByRole('heading',{name:'The next four Moon phases'})).toBeVisible();
                    assert.equal(historyReads.get(reader),1);
                    const checked=reader.waitForResponse(response=>response.url().includes('/api/demo/preview?status=1'));
                    await reader.evaluate(()=>window.dispatchEvent(new Event('focus')));
                    await checked;
                    assert.equal(historyReads.get(reader),1);
                }
            } finally {release.resolve();await second.close();}
            await page.getByRole('tab',{name:'Explore'}).click();
        }else await page.getByRole('button',{name:'Check the lunar calendar'}).click();
        const notice=page.getByText('Free preview used',{exact:true});
        await expect(notice).toBeInViewport();
        await expect(page.getByRole('link',{name:'Sign up for trial copper and two regular copper tokens'})).toHaveAttribute('href','/sign-in');
        await expect(page.getByText('Your forecast used no copper.',{exact:false})).toBeVisible();
        await expect(page.getByRole('button',{name:'Check the lunar calendar'})).toHaveCount(0);
        await expect(page.getByRole('heading',{name:'The next four Moon phases'})).toBeVisible();

        // Another tab signs in and out while this page is suspended. Both identity
        // checks say guest, but the original session's receipt is no longer readable.
        await page.evaluate(()=>{
            Object.defineProperty(document,'hidden',{configurable:true,value:true});
            document.dispatchEvent(new Event('visibilitychange'));
        });
        guestView='after-sign-out';saved=false;
        await page.evaluate(()=>{
            Object.defineProperty(document,'hidden',{configurable:true,value:false});
            document.dispatchEvent(new Event('visibilitychange'));
        });
        await expect(notice).toBeInViewport();
        await expect(page.getByRole('heading',{name:'The next four Moon phases'})).toHaveCount(0);
        await expect(page.getByRole('button',{name:'Open saved forecast'})).toHaveCount(0);

        member=true;saved=true;
        await page.reload();
        await expect(page.getByRole('link',{name:'necessity. home',exact:true})).toBeVisible();
        const header=page.getByRole('button',{name:'My wallet 2 copper available',exact:true});
        await expect(header).toBeInViewport();
        await expect(page.getByRole('button',{name:'Signed in',exact:true})).toBeInViewport();
        await expect(notice).toHaveCount(0);
        await expect(page.getByRole('region',{name:'Forecast options'})).toBeVisible();
        await expect(page.getByRole('button',{name:'Check the outlook'})).toBeDisabled();
        for(const dark of [false,true]){
            const colors=await header.evaluate((button,night)=>{
                document.documentElement.classList.toggle('dark',night);
                return [getComputedStyle(button.querySelector('strong')).color,getComputedStyle(document.body).backgroundColor];
            },dark);
            const [front,back]=colors.map(luminance).sort((a,b)=>b-a);
            assert.ok((front+.05)/(back+.05)>=4.5,'Available copper contrast must meet 4.5:1');
        }
        await header.click();
        await expect(page.getByRole('heading',{name:'Your saved forecast'})).toBeVisible();
        await expect(page.getByRole('heading',{name:'The next four Moon phases'})).toBeVisible();

        // A clean verified account keeps its unused included forecast without guest prompts.
        used=false;saved=false;
        await page.reload();
        await page.locator('#sky-target').selectOption('moon');
        await expect(page.getByRole('button',{name:'Check the lunar calendar'})).toBeEnabled();
        await expect(page.getByRole('region',{name:'Forecast options'})).toBeVisible();
        await page.getByRole('button',{name:'Check the lunar calendar'}).click();
        await expect(page.getByRole('heading',{name:'The next four Moon phases'})).toBeVisible();
        await expect(page.getByRole('button',{name:'Check the lunar calendar'})).toBeEnabled();
        assert.equal(used,false);
        await expect(notice).toHaveCount(0);
        await expect(header).toBeVisible();
        await page.getByRole('button',{name:'Signed in',exact:true}).click();
        await expect(page.getByText('Signed in as alpha@example.test')).toBeVisible();
        member=false;used=false;
        await page.evaluate(()=>window.dispatchEvent(new StorageEvent('storage',{key:'necessity-account-deleted',newValue:'1'})));
        await expect(page.getByRole('link',{name:'Sign up or sign in with email'}).first()).toBeVisible();
        await expect(header).toHaveCount(0);
        await expect(page.getByText('Signed in as alpha@example.test')).toHaveCount(0);
        assert.equal(issues,2);
        assert.deepEqual(errors,[]);
    } finally {await context.close();}
}

async function main(){
    const {js, css} = await buildWorkspaceFixture(root, source);
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
    try {for(const width of [320,375,1280]){await exercise(browser,js,css,width);console.log('Passed guest-to-member forecast journey at '+width+'px');}}
    finally {await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
