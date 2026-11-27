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
    if(spec==='@/app/chatgpt-auth')return mock('export const getChatGPTUser=async()=>globalThis.__walletTest.user;');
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
    assert.equal((await api.GET()).status,401);harness.user=alice;

    assert.equal((await post({action:'enroll',...accept,accepted:false}))[0],400);
    let [status,state]=await post({action:'enroll',...accept},null);assert.equal(status,200);assert.equal(state.available,2);assert.equal(state.email,'trial@example.org');
    assert.equal((await post({action:'enroll',...accept}))[1].available,2);
    harness.user={userId:'other',email:'OTHER@example.org'};
    assert.equal((await post({action:'enroll',...accept}))[1].available,2);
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
    const otherState=await (await api.GET()).json();assert.equal(otherState.available,2);assert.deepEqual(otherState.forecasts,[]);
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
        state=await (await api.GET()).json();assert.equal(state.held,0);assert.equal(state.consumed,1);assert.equal(state.available,1);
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
    assert.equal((await (await api.GET()).json()).forecasts.length,2);
    assert.equal((await remove(confirmation))[1].deleted,true);
    assert.equal((await remove(confirmation))[0],404);
    assert.equal((await post({action:'enroll',...accept}))[0],409);
    assert.equal(db.prepare("select count(*) n from demo_mail").get().n,0);
    harness.user=bob;
    assert.equal((await (await api.GET()).json()).available,2);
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
