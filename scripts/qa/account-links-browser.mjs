// Run with Node 24, Playwright and its Chromium executable. CHROMIUM_PATH is optional.
// A loopback HTTPS server exercises real Secure/HttpOnly cookies, React pages and route handlers.
// The database is in memory. Only the three synthetic mailboxes below can receive a message.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:https';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { captureMail, context } from './isolated-runtime.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const require=createRequire(import.meta.url);
const {chromium,expect}=require('playwright/test');
const esbuild=createRequire(require.resolve('vite'))('esbuild');
const addresses=['first@example.invalid','second@example.invalid','third@example.invalid'];
const inboxes=new Map(addresses.map(email=>[email,{}]));
const routes=new Map();
for(const path of ['auth/email','account/delete','demo','demo/preview','demo/preferences','research']){
    routes.set('/api/'+path,await import(new URL('../../app/api/'+path+'/route.ts',import.meta.url)));
}
const {emailUser,findEmailAccount}=await import('../../lib/server/email-session.ts');
const db=globalThis.__necessitySimulation.environment.DB;
globalThis.fetch=async(input,options)=>{
    const mail=captureMail(input,options);
    assert.ok(mail,'The isolated account journey attempted a network request');
    return mail;
};

async function assets(){
    const contents=`
        import {createRoot} from 'react-dom/client';
        import SignIn from './app/sign-in/page';
        import DeleteAccount from './app/delete-account/page';
        import Workspace from './app/workspace';
        const view=new URLSearchParams(location.search).get('view');
        const app=location.pathname==='/sign-in' ? <SignIn/> :
            location.pathname==='/delete-account' ? <DeleteAccount/> :
            <Workspace initialView={view==='settings'||view==='previous'?view:'predict'}/>;
        createRoot(document.getElementById('app')).render(app);
    `;
    const build=await esbuild.build({stdin:{contents,resolveDir:root,loader:'tsx'},bundle:true,
        jsx:'automatic',write:false,outfile:'site.js',format:'iife',tsconfig:join(root,'tsconfig.json'),
        define:{'process.env.NODE_ENV':'"production"'}});
    const css=readFileSync(join(root,'app/globals.css'),'utf8').replace(/^@import .*$/gm,'');
    return {
        '/site.js':['application/javascript',build.outputFiles.find(file=>file.path.endsWith('.js')).text],
        '/site.css':['text/css',css+'\n'+(build.outputFiles.find(file=>file.path.endsWith('.css'))?.text||'')],
        '/favicon.svg':['image/svg+xml',readFileSync(join(root,'public/favicon.svg'))],
    };
}

async function fixture(){
    const files=await assets(),dir=mkdtempSync(join(tmpdir(),'necessity-link-qa-'));
    let server,origin;
    try{
        const key=join(dir,'key.pem'),cert=join(dir,'cert.pem');
        execFileSync('openssl',['req','-x509','-nodes','-newkey','rsa:2048','-keyout',key,'-out',cert,
            '-days','1','-subj','/CN=localhost'],{stdio:'ignore'});
        server=createServer({key:readFileSync(key),cert:readFileSync(cert)},async(incoming,out)=>{
            try{
                const url=new URL(incoming.url,origin);
                if(files[url.pathname]){
                    const [type,content]=files[url.pathname];out.writeHead(200,{'Content-Type':type}).end(content);return;
                }
                if(['/','/sign-in','/delete-account'].includes(url.pathname)){
                    out.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'}).end(
                        '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/site.css"><div id="app"></div><script src="/site.js"></script></html>');return;
                }
                const route=routes.get(url.pathname),method=incoming.method;
                if(!route?.[method]){out.writeHead(404).end();return;}
                const data=[];for await(const chunk of incoming)data.push(chunk);
                const body=method==='POST'?Buffer.concat(data).toString('utf8'):undefined;
                const headers=new Headers(incoming.headers);
                headers.set('CF-Connecting-IP','192.0.2.20');
                const request=new Request(url,{method,headers,body});
                let mailTo;
                if(body){
                    const input=JSON.parse(body);
                    if(input.action==='request')mailTo=url.pathname==='/api/auth/email'?input.email:(await emailUser(headers.get('cookie')))?.email;
                }
                const response=await context.run({headers,mail:true,mailTo,visitor:inboxes.get(mailTo)},()=>route[method](request));
                const result=new Headers(response.headers);
                result.delete('set-cookie');const outgoing=Object.fromEntries(result);
                outgoing['Set-Cookie']=response.headers.getSetCookie();
                out.writeHead(response.status,outgoing).end(await response.text());
            }catch(error){console.error(error);out.writeHead(500).end();}
        });
        server.listen(0,'127.0.0.1');await once(server,'listening');
        origin='https://127.0.0.1:'+server.address().port;
        return {origin,close:()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));}};
    }finally{rmSync(dir,{recursive:true,force:true});}
}

const fixtureSite=await fixture();
let browser;
try{
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true});
    const {origin}=fixtureSite, errors=[];
    const first=addresses[0], second=addresses[1], third=addresses[2];
    const pageFor=async(mobile=false)=>{
        const ctx=await browser.newContext({ignoreHTTPSErrors:true,serviceWorkers:'block',
            viewport:mobile?{width:390,height:844}:{width:1280,height:800},isMobile:mobile,hasTouch:mobile});
        await ctx.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
        const page=await ctx.newPage();page.on('pageerror',err=>errors.push(err.message));return page;
    };
    const signedIn=async(page,email)=>expect(page.getByText('Signed in as '+email,{exact:true})).toBeVisible();
    const signInMail=async(page,email)=>{
        await page.goto(origin+'/sign-in?view=settings');
        await page.getByLabel('Email address').fill(email);
        await page.getByRole('button',{name:'Send sign-in link',exact:true}).click();
        await expect(page.getByRole('heading',{name:'Check your email'})).toBeVisible();
        await expect(page.getByRole('button',{name:'Resend sign-in link'})).toBeDisabled();
        assert.equal(await page.locator('input').count(),0);
        return inboxes.get(email).confirmationLink.href;
    };
    const openAccount=async(page,link,email)=>{
        await page.goto(link);
        await expect(page.getByText(email,{exact:true})).toBeVisible();
        assert.equal(new URL(page.url()).hash,'');
        await page.getByRole('button',{name:'Confirm and open my wallet'}).click();
        await expect(page).toHaveURL(origin+'/?view=settings');await signedIn(page,email);
    };
    const sessionCount=()=>db.prepare('SELECT count(*) n FROM email_sessions').first().n;
    const accountSignal=page=>page.evaluate(()=>localStorage.getItem('necessity-account-changed'));
    const desktop=await pageFor(),phone=await pageFor(true);

    const firstLink=await signInMail(desktop,first);
    await phone.goto(firstLink);
    await expect(phone.getByRole('button',{name:'Confirm and open my wallet'})).toBeVisible();
    assert.equal(sessionCount(),0);assert.equal(await findEmailAccount(first),null);
    // A mail client may target the same tab while a different link is still open.
    const secondLink=await signInMail(desktop,second);
    await phone.goto(secondLink);await expect(phone.getByText(second,{exact:true})).toBeVisible();
    await phone.goto(firstLink);await expect(phone.getByText(first,{exact:true})).toBeVisible();
    assert.equal(sessionCount(),0);
    await phone.getByRole('button',{name:'Confirm and open my wallet'}).click();
    await expect(phone).toHaveURL(origin+'/?view=settings');await signedIn(phone,first);
    assert.equal(sessionCount(),1);
    const firstSignal=await accountSignal(phone);assert.match(firstSignal,/^[0-9a-f-]{36}$/);
    const otherTab=await phone.context().newPage();await otherTab.goto(origin+'/?view=settings');await signedIn(otherTab,first);
    await phone.goto(secondLink);
    await expect(phone.getByRole('heading',{name:'Switch accounts?'})).toBeVisible();
    await expect(phone.locator('main')).toContainText(first);await expect(phone.locator('main')).toContainText(second);
    await phone.getByRole('link',{name:'Keep current account'}).click();await signedIn(phone,first);
    assert.equal(await findEmailAccount(second),null);assert.equal(await accountSignal(phone),firstSignal);
    await phone.goto(secondLink);await phone.getByRole('button',{name:'Switch account',exact:true}).click();
    await signedIn(phone,second);assert.equal(sessionCount(),1);
    assert.notEqual(await accountSignal(phone),firstSignal);
    await expect(otherTab.getByText('Signed in as '+first,{exact:true})).toBeHidden();
    await otherTab.close();
    await openAccount(desktop,await signInMail(desktop,first),first);
    console.log('Passed cross-browser sign-in, shared-network wallets, keep and switch, and settings return');

    const remove=phone.getByRole('button',{name:'Delete Necessity account'});
    await remove.click();await expect(phone.getByRole('alertdialog')).toContainText(second);
    await phone.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(inboxes.get(second).deletionLink,undefined);
    await remove.click();await phone.getByRole('button',{name:'Send deletion email'}).click();
    await expect(phone.getByRole('alertdialog')).toContainText('Check your email');
    const deletion=inboxes.get(second).deletionLink.href;
    await desktop.goto(deletion);
    await expect(desktop.getByRole('alert')).toContainText('different account');
    await expect(desktop.getByRole('button',{name:'Permanently delete my account'})).toHaveCount(0);
    const clean=await pageFor(true);
    await clean.goto(deletion);
    await expect(clean.getByRole('button',{name:'Permanently delete my account'})).toBeVisible();
    assert.ok(await findEmailAccount(second));assert.equal(sessionCount(),2);
    const wrongLink=new URL(deletion);wrongLink.hash='confirm='+'0'.repeat(64);
    await clean.goto(wrongLink.href);
    await expect(clean.getByRole('alert')).toContainText('invalid');
    await expect(clean.getByRole('button',{name:'Permanently delete my account'})).toHaveCount(0);
    assert.ok(await findEmailAccount(second));await clean.goto(deletion);
    await clean.getByRole('button',{name:'Keep my account'}).click();await expect(clean).toHaveURL(origin+'/');
    assert.ok(await findEmailAccount(second));
    await clean.goto(deletion);await clean.getByRole('button',{name:'Permanently delete my account'}).click();
    await expect(clean.getByRole('heading',{name:'Your account has been deleted'})).toBeVisible();
    assert.equal(await findEmailAccount(second),null);assert.equal(sessionCount(),1);
    await clean.getByRole('link',{name:'Return to the main page'}).click();await expect(clean).toHaveURL(origin+'/');
    await phone.goto(origin+'/?view=settings');
    await expect(phone.getByRole('link',{name:'Sign in to delete your account'})).toBeVisible();
    await desktop.goto(origin+'/?view=settings');await signedIn(desktop,first);
    await clean.goto(deletion);await expect(clean.getByRole('alert')).toContainText('already been used');
    console.log('Passed deletion cancellation, different-account protection, fresh mobile confirmation, replay and session revocation');

    await clean.goto(await signInMail(phone,second));await clean.getByRole('button',{name:'Confirm and open my wallet'}).click();
    await expect(clean.getByRole('alert')).toContainText('different verified email');
    await openAccount(clean,await signInMail(phone,third),third);
    assert.ok(await findEmailAccount(first));assert.ok(await findEmailAccount(third));assert.equal(sessionCount(),2);
    await clean.setViewportSize({width:320,height:568});
    await clean.goto(origin+'/?view=previous');
    const daily=clean.getByRole('checkbox',{name:'Daily progress while my copper is reserved'});
    const weekly=clean.getByRole('checkbox',{name:'Weekly reminder about my copper and its closing date'});
    await expect(daily).not.toBeChecked();await expect(weekly).not.toBeChecked();
    await daily.check();await expect(daily).toBeChecked();await weekly.check();await expect(weekly).toBeChecked();
    const time=clean.getByLabel('Preferred progress email time (optional)'),zone=clean.getByLabel('Time zone',{exact:true});
    await time.fill('09:00');await zone.fill('Asia/Kathmandu');
    await clean.getByRole('button',{name:'Save preferred time'}).click();
    await expect(clean.getByRole('button',{name:'Use default timing'})).toBeVisible();
    await clean.reload();await expect(daily).toBeChecked();await expect(weekly).toBeChecked();
    await expect(time).toHaveValue('09:00');await expect(zone).toHaveValue('Asia/Kathmandu');
    const fit=await time.evaluate(el=>{const field=el.closest('fieldset');return field.scrollWidth<=field.clientWidth+1;});assert.equal(fit,true);
    await clean.getByRole('button',{name:'Use default timing'}).click();await expect(time).toHaveValue('');
    await weekly.uncheck();await expect(weekly).not.toBeChecked();await daily.uncheck();await expect(daily).not.toBeChecked();
    await clean.reload();await expect(daily).not.toBeChecked();await expect(weekly).not.toBeChecked();await expect(time).toHaveCount(0);
    console.log('Passed 320px daily/weekly preference consent, local-time save, reload and withdrawal');
    assert.deepEqual(errors,[]);console.log('Passed closed-address rejection and a different signup on the same network');
}finally{await browser?.close();await fixtureSite.close();}
