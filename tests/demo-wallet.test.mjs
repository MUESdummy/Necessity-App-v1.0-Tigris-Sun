// Drive the actual HTTP handlers and D1 statements with SQLite. Stub only
// platform identity/bindings, provider observations and model output. The model
// and real exchange parsers have independent test suites.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks,stripTypeScriptTypes } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync,readdirSync } from 'node:fs';
import { pathToFileURL,fileURLToPath } from 'node:url';
import { resolve,dirname } from 'node:path';
import { DEMO_POLICY as version, evidenceGate } from '../lib/core/demo-policy.ts';
const root=fileURLToPath(new URL('../',import.meta.url));
const db=new DatabaseSync(':memory:'); db.exec('PRAGMA foreign_keys=ON');
for(const f of readdirSync(root+'drizzle').filter(x=>x.endsWith('.sql')).sort())db.exec(readFileSync(root+'drizzle/'+f,'utf8'));
const harness={user:null,score:14,cases:20,actual:112,feedWorks:true,env:{}};
globalThis.__walletTest=harness;
function model(instrument){
    const day=86400000,ref=Math.floor(Date.now()/day)*day;
    return {id:crypto.randomUUID(),instrument,issuedAt:Date.now(),referenceAt:ref,maturesAt:ref+12*day,model:'test-data',estimate:100,lower:80,upper:120,
        historyProvider:'Coinbase Exchange',historyUrl:'https://api.exchange.coinbase.com/products/'+instrument+'-USD/candles?granularity=86400',
        backtest:{ent:{count:harness.cases,rangeHits:harness.score,toleranceHits:harness.score}},confidence:{status:'no-added-skill'},comparison:{standard:{estimate:95},noChange:{estimate:90}}};
}
harness.model=model;
harness.feed=url=>{
    const u=new URL(url),t=Date.parse(u.searchParams.get('start'))/1000;
    if(!harness.feedWorks)return [];
    return [[t,Math.min(99,harness.actual),Math.max(101,harness.actual),100,harness.actual,20]];
};
function statement(sql,args=[]){
    return {bind:(...a)=>statement(sql,a),first:async()=>db.prepare(sql).get(...args)??null,
        all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>({meta:db.prepare(sql).run(...args)})};
}
harness.env.DB={prepare:statement,batch:async ss=>{db.exec('BEGIN');try{let r=[];for(const s of ss)r.push(await s.run());db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}}};
const mock=(s)=>({url:'data:text/javascript,'+encodeURIComponent(s),shortCircuit:true});
const hook=registerHooks({resolve(spec,ctx,next){
    if(spec==='cloudflare:workers')return mock('export const env=globalThis.__walletTest.env');
    if(spec==='@/app/email-auth')return mock('export const getEmailUser=async()=>globalThis.__walletTest.user;');
    if(spec==='@/lib/server/trial')return mock('export const session=async()=>({row:globalThis.__walletTest.legacy});');
    if(spec==='@/lib/server/ent-trial')return mock('export const trialRun=async()=>globalThis.__walletTest.legacyEnt;');
    if(spec==='./ent-trial')return mock('export const computeEntForecast=async m=>globalThis.__walletTest.model(m);');
    if(spec==='./ent-data')return mock('export const getJSON=async url=>globalThis.__walletTest.feed(url);');
    if(spec==='./http'||spec==='@/lib/server/http')return {url:pathToFileURL(root+'lib/server/http.ts').href,shortCircuit:true};
    if(spec.startsWith('@/'))return {url:pathToFileURL(root+spec.slice(2)+'.ts').href,shortCircuit:true};
    if(spec.startsWith('.')&&!/\.[a-z]+$/.test(spec)&&ctx.parentURL?.startsWith('file:'))return {url:pathToFileURL(resolve(dirname(fileURLToPath(ctx.parentURL)),spec+'.ts')).href,shortCircuit:true};
    return next(spec,ctx);
},load(url,ctx,next){
    if(url.endsWith('/lib/server/http.ts')){
        // The app compiles arbitrary TS; Node's strip-only loader does not
        // transform TypeScript parameter properties used by HttpError.
        const source=stripTypeScriptTypes(readFileSync(fileURLToPath(url),'utf8'),{mode:'transform'});
        return {format:'module',source,shortCircuit:true};
    }
    return next(url,ctx);
}});
const api=await import('../app/api/demo/route.ts'),{settleDue}=await import('../lib/server/demo-wallet.ts');
after(()=>{hook.deregister();db.close();delete globalThis.__walletTest;});
const readWallet=()=>api.GET(new Request('https://site.test/api/demo'));
const req=(obj,ip='8.8.8.8',extra={})=>new Request('https://site.test/api/demo',{method:'POST',headers:{Origin:'https://site.test','Content-Type':'application/json',...(ip?{'CF-Connecting-IP':ip}:{}),...extra},body:JSON.stringify(obj)});
const accept={accepted:true,policyVersion:version,delivery:'email'};
const post=async(obj,ip,extra)=>{let r=await api.POST(req(obj,ip,extra));return [r.status,await r.json()]};
const tickQuote=async instrument=>{db.prepare('DELETE FROM request_limits').run();return post({action:'quote',instrument})};
const enableMail=()=>Object.assign(harness.env,{MAIL_FROM:'demo@example.test',RESEND_API_KEY:'test-fixture'});
const dateNow=Date.now.bind(Date);
test('strict confidence and floating-point boundary',()=>{
    assert.equal(evidenceGate({count:1000,rangeHits:699,toleranceHits:900}).eligible,false);
    assert.equal(evidenceGate({count:20,rangeHits:18,toleranceHits:14}).eligible,true);
    assert.throws(()=>evidenceGate({count:1,rangeHits:2,toleranceHits:1}));
});
test('authenticated transactions across enroll, abstain, hold, mature, return and notify',async()=>{
    const alice={userId:'first',email:' Trial@Example.org '};
    assert.equal((await readWallet()).status,401);harness.user=alice;
    // Existing users keep the original terms after the move to email codes.
    db.prepare("INSERT INTO accounts (user_id,trial_copper,accepted_version,created_at) VALUES ('first',0,'legacy',0)").run();
    db.prepare("INSERT INTO demo_accounts (user_id,email,policy,created_at) VALUES ('first','trial@example.org','demo-copper-choice-v2',0)").run();

    assert.equal((await post({action:'enroll',...accept,accepted:false}))[0],400);
    let [status,state]=await post({action:'enroll',...accept},null);assert.equal(status,200);assert.equal(state.available,2);assert.equal(state.email,'trial@example.org');
    assert.equal((await post({action:'enroll',...accept}))[1].available,2);
    harness.user={userId:'other',email:'OTHER@example.org'};
    assert.equal((await post({action:'enroll',...accept}))[1].available,1);
    harness.user={userId:'duplicate',email:'trial@example.org'};assert.equal((await post({action:'enroll',...accept},'1.1.1.1'))[0],409);
    assert.equal(db.prepare("select count(*) n from accounts where user_id='duplicate'").get().n,0);
    harness.user=alice;
    harness.score=13;let [,rejected]=await tickQuote('BTC');assert.equal(rejected.eligible,false);assert.equal(rejected.estimate,undefined);
    // Provider must also be configured even if the calculation passed.
    harness.score=14;let [,q0]=await tickQuote('SOL');assert.equal(q0.eligible,true);assert.equal((await post({action:'confirm',id:q0.id,...accept}))[0],503);
    assert.equal((await post({action:'confirm',id:q0.id,...accept,delivery:null}))[0],400);
    harness.score=13;[,rejected]=await tickQuote('BTC');assert.equal((await post({action:'confirm',id:rejected.id,...accept,delivery:'wallet'}))[0],409);
    harness.score=14;let [,q1]=await tickQuote('SOL');assert.equal(q1.eligible,true);assert.equal((await post({action:'confirm',id:q1.id,...accept,accepted:false}))[0],400);
    [status,state]=await post({action:'confirm',id:q1.id,...accept,delivery:'wallet'});assert.equal(status,200);assert.equal(state.held,1);assert.equal(state.available,1);
    assert.equal(state.forecasts[0].emailStatus,'wallet_only');
    enableMail();
    assert.equal((await post({action:'confirm',id:q1.id,...accept}))[1].held,1);
    harness.user={userId:'other',email:'other@example.org'};
    assert.equal((await post({action:'confirm',id:q1.id,...accept}))[0],409);
    const otherState=await (await readWallet()).json();assert.equal(otherState.available,1);assert.deepEqual(otherState.forecasts,[]);
    harness.user=alice;
    assert.equal((await tickQuote('SOL'))[0],409);
    let [,q2]=await tickQuote('ETH');[status,state]=await post({action:'confirm',id:q2.id,...accept});assert.equal(status,200);assert.equal(state.held,2);assert.equal(state.available,0);
    assert.equal((await tickQuote('LTC'))[0],409);
    assert.equal((await settleDue()).checked,0);
    const target=q1.maturesAt;
    try{
        Date.now=()=>target+1;harness.feedWorks=false;assert.equal((await settleDue()).deferred,2);
        assert.equal((await settleDue()).checked,0);harness.feedWorks=true;Date.now=()=>target+16*60000;
        harness.actual=112;assert.equal((await settleDue(1)).verified,1);
        harness.actual=112.00001;assert.equal((await settleDue(1)).verified,1);assert.equal((await settleDue()).checked,0);
        state=await (await readWallet()).json();assert.equal(state.held,0);assert.equal(state.consumed,1);assert.equal(state.available,1);
        assert.ok(state.forecasts.every(f=>f.settledAt>=target&&f.sourceUrl.startsWith('https://api.exchange.coinbase.com/')));
        assert.deepEqual(db.prepare('select kind,count(*) n from demo_mail group by kind order by kind').all().map(x=>[x.kind,x.n]),[['reminder',1],['result',1]]);
        assert.equal(db.prepare('select count(*) n from demo_grants').get().n,0);
    }finally{Date.now=dateNow;}
});

test('wallet deletion binds a short-lived confirmation to the signed-in wallet without mail',async()=>{
    const deletion=await import('../app/api/account/delete/route.ts');
    const remove=async input=>{
        const response=await deletion.POST(req({understood:true,...input}));
        return [response.status,await response.json()];
    };
    const alice={userId:'first',email:'trial@example.org'},bob={userId:'other',email:'other@example.org'};
    harness.user=alice;
    const [status,settings]=await remove({action:'request'});assert.equal(status,200);
    assert.equal(settings.mode,'session');
    const confirmation={action:'confirm',email:alice.email,phrase:'DELETE',challenge:settings.challenge};
    harness.user=bob;
    assert.equal((await remove({...confirmation,email:bob.email}))[0],400);
    harness.user=alice;
    assert.equal((await remove({...confirmation,challenge:'0'.repeat(72)}))[0],400);
    assert.equal((await remove({...confirmation,email:bob.email}))[0],400);
    assert.equal((await remove({...confirmation,phrase:''}))[0],400);
    assert.equal((await (await readWallet()).json()).forecasts.length,2);
    assert.equal((await remove(confirmation))[1].deleted,true);
    assert.equal((await remove(confirmation))[0],404);
    assert.equal((await post({action:'enroll',...accept}))[0],409);
    assert.equal(db.prepare("select count(*) n from demo_mail").get().n,0);
    harness.user=bob;
    assert.equal((await (await readWallet()).json()).available,1);
});

test('a carried-over guest cookie cannot open another visitor’s receipts',async()=>{
    const oldTrial=await import('../app/api/trial/route.ts');
    const visit=async()=>await (await oldTrial.GET(new Request('https://site.test/api/trial',{headers:{Cookie:'necessity-trial=shared-device'}}))).json();
    harness.legacy={token_hash:'same-cookie',user_id:'first',payload:JSON.stringify({id:'saved-to-first'})};
    harness.legacyEnt={user_id:'other',payload:JSON.stringify({id:'saved-to-other'})};
    harness.user=null;
    assert.equal((await visit()).previous,null);
    harness.user={userId:'first',email:'trial@example.org'};
    const first=await visit();assert.equal(first.previous.id,'saved-to-first');assert.equal(first.forecast,null);
    harness.user={userId:'other',email:'other@example.org'};
    const other=await visit();assert.equal(other.previous,null);assert.equal(other.forecast.id,'saved-to-other');
});

test('one anonymous forecast survives retry and concurrent submissions; session-only receipt access',async()=>{
    const {withDemoPrediction,previousPreview}=await import('../lib/server/demo-preview.ts');
    const bootstrap=await readWallet();
    const cookies=bootstrap.headers.getSetCookie().map(x=>x.split(';')[0]);
    assert.equal(cookies.length,2);
    assert.ok(!bootstrap.headers.getSetCookie().find(x=>x.startsWith('__Host-necessity-receipt=')).includes('Max-Age'));
    const request=(cookie=cookies.join('; '))=>new Request('https://site.test/api/events',{method:'POST',headers:{origin:'https://site.test','Content-Type':'application/json',cookie},body:'{}'});
    await assert.rejects(withDemoPrediction(request(),async()=>{throw Error('source offline')},'japan-m50'),/source offline/);
    let release,started;
    const ready=new Promise(r=>started=r), hold=new Promise(r=>release=r);
    const one=withDemoPrediction(request(),async()=>{started();await hold;return {estimate:2};},'japan-m50');
    await ready;
    assert.equal((await (await withDemoPrediction(request(),async()=>({estimate:9}),'world-m55')).json()).code,'DEMO_BUSY');
    release();assert.deepEqual(await (await one).json(),{estimate:2});
    const same=await withDemoPrediction(request(),async()=>{throw Error('must replay from storage');},'japan-m50');
    assert.deepEqual(await same.json(),{estimate:2});
    assert.equal((await (await withDemoPrediction(request(),async()=>({estimate:9}),'world-m55')).json()).code,'DEMO_USED');
    assert.deepEqual((await previousPreview(request())).result,{estimate:2});
    const otherSession=cookies[0]+'; __Host-necessity-receipt='+'f'.repeat(64);
    assert.equal(await previousPreview(request(otherSession)),null);
    assert.equal((await withDemoPrediction(request(otherSession),async()=>{throw Error('must not compute');},'japan-m50')).status,409);
});

test('email codes bind the requester, save consent and account; prior balances and other visits stay separate',async()=>{
    const login=await import('../app/api/auth/email/route.ts');
    const {emailUser,emailOwnerKey}=await import('../lib/server/email-session.ts');
    const {withDemoPrediction,previousPreview}=await import('../lib/server/demo-preview.ts');
    const {enroll,wallet}=await import('../lib/server/demo-wallet.ts');
    const original=globalThis.fetch;
    const transport=new Map();
    globalThis.fetch=async(url,opts)=>{
        assert.equal(String(url),'https://api.resend.com/emails');
        const msg=JSON.parse(opts.body);assert.ok(msg.to[0].endsWith('@example.invalid'));
        transport.set(msg.to[0],/Enter (\d{8})/.exec(msg.text)[1]);
        return Response.json({id:'local-test'});
    };
    const path='https://site.test/api/auth/email';
    const make=(value,cookie='',origin='https://site.test')=>new Request(path,{method:'POST',headers:{origin,'Content-Type':'application/json',cookie},body:JSON.stringify(value)});
    const set=res=>res.headers.getSetCookie().filter(x=>!x.includes('Max-Age=0')).map(x=>x.split(';')[0]).join('; ');
    const guest=async()=>set(await readWallet());
    const call=(v,c)=>login.POST(make(v,c));
    const cookieJoin=(...c)=>c.filter(Boolean).join('; ');
    const prepare=async(email,cookie,savePreview=false)=>{
        const start=await call({action:'request',email,savePreview},cookie);
        assert.equal(start.status,200);assert.deepEqual(await start.json(),{sent:true});
        return {input:{action:'verify',email,code:transport.get(email),savePreview},proof:cookieJoin(cookie,set(start))};
    };
    function simulateRequest(cookie){return make({},cookie);}
    try{
        delete harness.env.RESEND_API_KEY;
        const first='email-owner@example.invalid',g1=await guest();
        assert.equal((await call({action:'request',email:first},g1)).status,503);
        assert.equal(transport.size,0);enableMail();
        assert.equal((await login.POST(make({action:'request',email:first},g1,'https://other.test'))).status,403);
        const made=await withDemoPrediction(simulateRequest(g1),async()=>({estimate:42}),'BTC');
        assert.equal(made.status,200);
        const a=await prepare(first,g1,true);
        assert.equal((await call(a.input,await guest())).status,400);
        assert.equal((await call({...a.input,savePreview:false},a.proof)).status,400);
        const valid=await call(a.input,a.proof);assert.equal(valid.status,200);
        assert.equal((await call(a.input,a.proof)).status,400);
        const session=set(valid), user=await emailUser(session);assert.equal(user.email,first);
        assert.deepEqual((await previousPreview(simulateRequest(session))).result,{estimate:42});
        assert.equal(await previousPreview(simulateRequest(g1)),null);
        await enroll(user);assert.equal((await wallet(user)).available,0);
        assert.equal((await call({action:'logout'},session)).status,200);assert.equal(await emailUser(session),null);
        // Explicit opt-out leaves the anonymous receipt on its own session.
        const g2=await guest(),second='second@example.invalid';
        await withDemoPrediction(simulateRequest(g2),async()=>({estimate:13}),'ETH');
        const b=await prepare(second,g2),other=await call(b.input,b.proof);
        assert.equal(await previousPreview(simulateRequest(set(other))),null);
        assert.deepEqual((await previousPreview(simulateRequest(g2))).result,{estimate:13});
        // A verified legacy email still points at its old identity, and an
        // already-issued v3 contract, even if refunded, cannot lose a credit.
        const refund='returning@example.invalid',legacyId='pre-email-user',now=Date.now();
        db.prepare('INSERT INTO accounts(user_id,trial_copper,accepted_version,created_at) VALUES (?,0,?,?)').run(legacyId,version,now);
        db.prepare('INSERT INTO demo_accounts(user_id,email,policy,created_at) VALUES (?,?,?,?)').run(legacyId,refund,version,now);
        db.prepare(`INSERT INTO demo_forecasts(id,user_id,instrument,matures_at,confirmed_at,policy,payload,status,settled_at,observed,source_url)
            VALUES ('refund-fixture',?,'BTC',2,1,?,'{}','refunded',3,'100','https://site.test/close')`).run(legacyId,version);
        const c=await prepare(refund,g2,true),back=await call(c.input,c.proof);
        const conflict=await back.json();assert.equal(conflict.guestCopy.result.estimate,13);
        const returning=await emailUser(set(back));assert.equal(returning.userId,legacyId);
        assert.equal((await wallet(returning)).available,1);assert.equal(await previousPreview(simulateRequest(set(back))),null);
        assert.deepEqual((await previousPreview(simulateRequest(g2))).result,{estimate:13});
        assert.notEqual(legacyId,await emailOwnerKey(refund));
        // Multiple verified sessions can recover the same original demo.
        const d=await prepare(first,await guest()),newDevice=await call(d.input,d.proof);
        assert.deepEqual((await previousPreview(simulateRequest(set(newDevice)))).result,{estimate:42});
        const e=await prepare(first,g2,true),occupied=await call(e.input,e.proof);
        assert.equal((await occupied.json()).guestCopy.result.estimate,13);
        assert.equal((await previousPreview(simulateRequest(set(occupied)))).result.estimate,42);
    }finally{globalThis.fetch=original;}
});
