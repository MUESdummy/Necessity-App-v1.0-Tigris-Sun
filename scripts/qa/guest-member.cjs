// Browser regression for the forecast and account UI. Network responses are isolated fixtures.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const { join, resolve } = require('node:path');
const { chromium, expect } = require('playwright/test');

const root = resolve(__dirname, '../..');
const fromApp = createRequire(join(root, 'package.json'));
const esbuild = createRequire(fromApp.resolve('vite'))('esbuild');
const css = readFileSync(join(root, 'app/globals.css'), 'utf8').replace(/^@import .*$/gm, '');
const source = `import {createRoot} from 'react-dom/client';
import Workspace from './app/workspace';
createRoot(document.getElementById('app')).render(<Workspace initialField="events" initialBranch="sky"/>);`;

function luminance(cssColor) {
    const rgb = cssColor.match(/\d+/g).slice(0,3).map(value=>Number(value)/255);
    const linear = rgb.map(channel=>channel<=.04045?channel/12.92:((channel+.055)/1.055)**2.4);
    return .2126*linear[0]+.7152*linear[1]+.0722*linear[2];
}

async function exercise(browser, bundle, width) {
    const page = await browser.newPage({viewport:{width,height:667}});
    let member=false, used=false, saved=true, issues=0;
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const phases=['New Moon','First Quarter','Full Moon','Last Quarter'].map((phase,index)=>({
        phase,at:new Date(Date.now()+(index+1)*7*86400000).toISOString(),
    }));
    const result={kind:'moon',phases};
    const wallet={email:'alpha@example.test',enrolled:true,granted:2,available:2,held:0,consumed:0,returned:0,returnedBeforeIssue:0,jobs:[],forecasts:[]};
    await page.route('**/*',route=>{
        const url=new URL(route.request().url());
        switch(url.pathname){
            case '/':return route.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="app"></div><script src="/app.js"></script>'});
            case '/app.css':return route.fulfill({contentType:'text/css',body:css});
            case '/app.js':return route.fulfill({contentType:'application/javascript',body:bundle});
            case '/api/demo':return route.fulfill({status:member?200:401,json:member?wallet:{error:'Sign in.'}});
            case '/api/demo/preview':return route.fulfill({json:url.searchParams.has('status')?{used,canOpenPrevious:used&&saved}:
                {preview:used&&saved?{selection:'/api/sky?moon',issuedAt:Date.now(),result}:null}});
            case '/api/research':return route.fulfill({json:{research:[]}});
            case '/api/sky':
                if(route.request().method()==='GET')return route.fulfill({json:{refreshAt:Date.parse(phases[0].at),endsAt:Date.parse(phases[3].at)}});
                issues++;used=true;return route.fulfill({json:result});
            default:return route.fulfill({status:404,json:{error:'Unsupported fixture request'}});
        }
    });
    try {
        await page.goto('http://test.invalid/');
        await page.locator('#sky-target').selectOption('moon');
        await page.getByRole('button',{name:'Check the lunar calendar'}).click();
        const notice=page.getByText('Free demo used',{exact:true});
        await expect(notice).toBeInViewport();
        await expect(page.getByRole('link',{name:'Sign up with email for two copper tokens'})).toHaveAttribute('href','/sign-in');
        await expect(page.getByText('Your forecast used no copper.',{exact:false})).toBeVisible();
        await expect(page.getByRole('button',{name:'Check the lunar calendar'})).toHaveCount(0);
        await expect(page.getByRole('heading',{name:'The next four Moon phases'})).toBeVisible();

        member=true;
        await page.reload();
        const header=page.getByRole('button',{name:'My wallet, 2 copper available'});
        await expect(header).toBeInViewport();
        await expect(page.getByRole('button',{name:'Signed in',exact:true})).toBeInViewport();
        await expect(notice).toHaveCount(0);
        await expect(page.getByText('Included forecast used.',{exact:false})).toBeVisible();
        await expect(page.getByRole('button',{name:'Check the outlook'})).toHaveCount(0);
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
        await expect(page.getByText('Your account includes one forecast',{exact:false})).toBeVisible();
        await page.getByRole('button',{name:'Check the lunar calendar'}).click();
        await expect(page.getByText('Included forecast used.',{exact:false})).toBeVisible();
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
    } finally {await page.close();}
}

async function main(){
    const built=await esbuild.build({stdin:{contents:source,resolveDir:root,loader:'tsx'},bundle:true,jsx:'automatic',write:false,
        outfile:'ui.js',format:'iife',tsconfig:join(root,'tsconfig.json'),loader:{'.css':'empty'},define:{'process.env.NODE_ENV':'"production"'}});
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
    try {for(const width of [320,375,1280]){await exercise(browser,built.outputFiles[0].text,width);console.log('Passed guest-to-member forecast journey at '+width+'px');}}
    finally {await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
