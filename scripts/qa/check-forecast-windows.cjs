// Run with Playwright and Chromium installed. CHROMIUM_PATH selects an existing browser.
const assert = require('node:assert/strict');
const {createRequire} = require('node:module');
const {join,resolve} = require('node:path');
const {chromium,expect} = require('playwright/test');
const root=resolve(__dirname,'../..');
const appRequire=createRequire(join(root,'package.json'));
const esbuild=createRequire(appRequire.resolve('vite'))('esbuild');

async function main(){
    const source=`import React from 'react';import {createRoot} from 'react-dom/client';
        import Workspace from './app/workspace';
        const q=new URLSearchParams(location.search);
        createRoot(document.getElementById('app')).render(<Workspace initialField={q.get('field')} initialBranch={q.get('branch')}/>);`;
    const built=await esbuild.build({stdin:{contents:source,resolveDir:root,loader:'tsx'},bundle:true,jsx:'automatic',
        write:false,outfile:'ui.js',format:'iife',tsconfig:join(root,'tsconfig.json'),loader:{'.module.css':'local-css'},
        define:{'process.env.NODE_ENV':'"production"'}});
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
    try{
        const page=await browser.newPage({viewport:{width:375,height:667}});
        let signedIn=false;
        const errors=[],writes=[],readings=[];
        const wallet={email:'fixture@example.test',enrolled:true,available:2,granted:2,held:0,consumed:0,
            returned:0,returnedBeforeIssue:0,trialCopper:{granted:1,available:1,held:0,used:0},forecasts:[],jobs:[]};
        page.on('pageerror',error=>errors.push(error.message));
        await page.clock.install({time:new Date('2026-11-29T19:00:00Z')});
        await page.route('**/*',route=>{
            const request=route.request(),path=new URL(request.url()).pathname;
            if(request.method()!=='GET')writes.push(path);
            if(path==='/')return route.fulfill({contentType:'text/html',body:'<html class="dark"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/ui.css"><div id="app"></div><script src="/ui.js"></script></html>'});
            if(path==='/ui.js'||path==='/ui.css')return route.fulfill({contentType:path.endsWith('.css')?'text/css':'application/javascript',body:built.outputFiles.find(f=>f.path.endsWith(path)).text});
            if(path==='/api/demo')return signedIn?route.fulfill({json:wallet}):route.fulfill({status:401,json:{error:'Sign in.'}});
            if(path==='/api/research/ticker'){
                const params=new URL(request.url()).searchParams;
                const selection=params.get('kind')+'/'+params.get('target');
                readings.push(selection);
                return route.fulfill({json:{checkedAt:'2026-11-29T19:00:00Z',readings:[{
                    label:'Source observation',value:selection,period:'2026-11-29',source:'QA fixture',url:'https://fixture.test/'}]}});
            }
            return route.fulfill({json:{preview:null,used:false,markets:[],options:[]}});
        });
        for(const [field,branch,id,value,expected] of [
            ['markets','crypto','market-selector','ETH','2026-12-14T00:00:00.000Z'],
            ['markets','equities','market-selector','MSFT','2026-12-19T00:00:00.000Z'],
            ['markets','etfs','market-selector','2800.HK','2026-12-19T00:00:00.000Z'],
            ['markets','commodities','commodity-target','gold','2027-01-01T00:00:00.000Z'],
            ['events','politics','event-target','epa-proposals','2026-12-07T00:00:00.000Z'],
            ['events','geophysics','event-target','japan-m50','2026-12-07T00:00:00.000Z'],
            ['events','geopolitics','shipping-route','panama','2026-12-07T00:00:00.000Z'],
            ['events','economic','economic-country','SAU','2028-01-01T00:00:00.000Z'],
            ['events','weather','weather-place','sydney','2026-12-07T13:00:00.000Z'],
            ['events','sky','sky-target','sunspots','2027-01-01T00:00:00.000Z'],
            ['events','sky','sky-target','moon','2026-12-24T01:28:00.000Z'],
        ]){
            await page.goto('http://fixture.test/?field='+field+'&branch='+branch);
            await page.locator('#'+id).selectOption(value);
            if (id==='market-selector') {
                const window=page.getByLabel('Choose your forecast window');
                await expect(window).toHaveValue('');
                await expect(page.getByRole('button',{name:'Make my forecast'})).toBeDisabled();
                await window.selectOption('15');
                await expect(page.getByRole('button',{name:'Make my forecast'})).toBeEnabled();
            }
            const time=page.locator('time[datetime="'+expected+'"]');
            await expect(time).toBeVisible();
            const zone=branch==='weather'?'Australia/Sydney':field==='markets'&&branch!=='commodities'?'Asia/Riyadh':'UTC';
            const weekday=new Intl.DateTimeFormat('en-GB',{weekday:'long',timeZone:zone}).format(new Date(expected));
            await expect(time).toContainText(weekday);
            await expect(time).toHaveCSS('color','rgb(255, 173, 101)');
            const rect=await time.boundingBox();
            assert.ok(rect.x>=0&&rect.x+rect.width<=376);
            if(branch==='weather'){
                await expect(time.locator('..')).toContainText('UTC weather feed');
                await page.locator('#weather-place').selectOption('chicago');
                await expect(page.locator('time')).toHaveAttribute('datetime','2026-12-07T06:00:00.000Z');
            }
        }
        assert.deepEqual(readings,[], 'Guest selections must not issue ticker reads');
        signedIn=true;
        const ticker=page.getByRole('region',{name:'Live evidence'});
        for(const [field,branch,id,value,kind] of [
            ['markets','commodities','commodity-target','gold','commodity'],
            ['events','politics','event-target','epa-proposals','events'],
            ['events','geophysics','event-target','japan-m50','events'],
            ['events','geopolitics','shipping-route','panama','shipping'],
            ['events','economic','economic-country','SAU','economic'],
            ['events','weather','weather-place','sydney','weather'],
            ['events','sky','sky-target','moon','sky'],
        ]){
            await page.goto('http://fixture.test/?field='+field+'&branch='+branch);
            await page.locator('#'+id).selectOption(value);
            await expect(ticker).toContainText(kind+'/'+value);
            await expect(ticker.getByRole('link',{name:'QA fixture'})).toHaveAttribute('href','https://fixture.test/');
        }
        assert.deepEqual(writes,[]);
        const {verifyPublicOutlooks}=await import('./public-outlooks-browser.mjs');
        await verifyPublicOutlooks(page,expect);
        assert.deepEqual(errors,[]);
        console.log('All ten Explore branches, both sky questions and changed weather selections showed the exact orange cutoff without issuing a forecast. A verified wallet with one copper reran earthquake outlooks, opened all six public geopolitical outlooks and inspected the ENT method. Its saved guest preview and balance were preserved.');
    }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
