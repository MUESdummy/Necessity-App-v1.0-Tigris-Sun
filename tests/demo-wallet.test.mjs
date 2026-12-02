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
import { DEMO_POLICY as version, COPPER_RESEARCH_POLICY as researchVersion, evidenceGate } from '../lib/core/demo-policy.ts';
import { COPPER_TRIAL_POLICY } from '../lib/core/copper-funding.ts';
const root=fileURLToPath(new URL('../',import.meta.url));
const db=new DatabaseSync(':memory:'); db.exec('PRAGMA foreign_keys=ON');
for(const f of readdirSync(root+'drizzle').filter(x=>x.endsWith('.sql')).sort())db.exec(readFileSync(root+'drizzle/'+f,'utf8'));
const harness={user:null,score:18,cases:20,actual:112,feedWorks:true,env:{EMAIL_PRIVACY_KEY:"11".repeat(32)}};
globalThis.__walletTest=harness;
function model(instrument){
    const day=86400000,ref=Math.floor(Date.now()/day)*day;
    return {id:crypto.randomUUID(),instrument,sources:[{family:'rates'}],evidenceHash:'public-input-fixture',issuedAt:Date.now(),referenceAt:ref,days:15,maturesAt:ref+15*day,model:'test-data',estimate:100,lower:80,upper:120,
        historyProvider:'Coinbase Exchange',historyUrl:'https://api.exchange.coinbase.com/products/'+instrument+'-USD/candles?granularity=86400',
        backtest:{rollingOrigins:{count:200,jointHits:10*harness.score,firstOrigin:ref-214*day,lastOrigin:ref-15*day},ent:{count:harness.cases,rangeHits:harness.score,toleranceHits:harness.score},cases:Array.from({length:harness.cases},(_,i)=>({at:ref-(harness.cases-i)*15*day,resolvesAt:ref-(harness.cases-i-1)*15*day,actual:i<harness.score?100:150,ent:{estimate:100,lower:80,upper:120}}))},confidence:{status:'no-added-skill'},comparison:{standard:{estimate:95},noChange:{estimate:90}}};
}
harness.model=model;
harness.gather=m=>({receipt:model(m),rows:[[1]]});
harness.check=(p,i)=>{
    if(harness.clock!=null)harness.clock+=1200;
    const ent=p.receipt.backtest.ent;
    return {family:i%2===0?null:'rates',center:100,threshold:1.5,rangeHits:harness.retestHits??ent.rangeHits,jointHits:harness.retestHits??ent.rangeHits,toleranceHits:ent.toleranceHits,cases:ent.count};
};
harness.feed=url=>{
    const u=new URL(url),t=Date.parse(u.searchParams.get('start'))/1000;
    if(!harness.feedWorks)return [];
    return [[t,Math.min(99,harness.actual),Math.max(101,harness.actual),100,harness.actual,20]];
};
function statement(sql,args=[]){
    const execute=()=>/^\s*SELECT\b/i.test(sql)
        ?{results:db.prepare(sql).all(...args),meta:{changes:0}}
        :{results:[],meta:db.prepare(sql).run(...args)};
    return {execute,bind:(...a)=>statement(sql,a),first:async()=>db.prepare(sql).get(...args)??null,
        all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>execute()};
}
harness.env.DB={prepare:statement,batch:async ss=>{db.exec('BEGIN');try{const results=ss.map(s=>s.execute());db.exec('COMMIT');return results;}catch(e){db.exec('ROLLBACK');throw e;}}};
const mock=(s)=>({url:'data:text/javascript,'+encodeURIComponent(s),shortCircuit:true});
const hook=registerHooks({resolve(spec,ctx,next){
    if(spec==='cloudflare:workers')return mock('export const env=globalThis.__walletTest.env');
    if(spec==='@/app/email-auth')return mock('export const getEmailUser=async()=>globalThis.__walletTest.user;');
    if(spec==='@/lib/server/trial')return mock('export const session=async()=>({row:globalThis.__walletTest.legacy});');
    if(spec==='@/lib/server/ent-trial')return mock('export const trialRun=async()=>globalThis.__walletTest.legacyEnt;');
    if(spec==='./ent-trial')return mock('export const computeEntForecast=async m=>globalThis.__walletTest.model(m); export const gatherCopperPanel=async m=>globalThis.__walletTest.gather(m);');
    // The transaction fixtures supply invented model rows. The audit's full numerical replay is exercised in ent-forecast.test.mjs.
    if(spec==='../core/copper-audit'&&ctx.parentURL?.endsWith('/lib/server/demo-research.ts'))return mock(`export {abstainCopperAudit} from ${JSON.stringify(pathToFileURL(root+'lib/core/copper-audit.ts').href)};
        import {auditCopperSources as realSources} from ${JSON.stringify(pathToFileURL(root+'lib/core/copper-audit.ts').href)};
        export const auditCopperSources=async(...args)=>globalThis.__walletTest.realAuditSources?realSources(...args):({stage:'sources',status:'pass',detail:'Synthetic source fixture.'});
        export const auditCopperReading=async(panel,lock,window,groups)=>({version:1,status:'pass',lock,reason:'Transaction fixture.',stages:[]});`);
    if(spec==='../core/copper-research')return mock(`export {MIN_COPPER_RESEARCH_MS,recordCopperCheck} from ${JSON.stringify(pathToFileURL(root+'lib/core/copper-research.ts').href)};export const runCopperCheck=(p,i)=>globalThis.__walletTest.check(p,i);`);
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
const commit={...accept,policyVersion:researchVersion};
const post=async(obj,ip,extra)=>{let r=await api.POST(req(obj,ip,extra));return [r.status,await r.json()]};
const tickQuote=async instrument=>{db.prepare('DELETE FROM request_limits').run();return post({action:'quote',days:15,instrument})};
const enableMail=()=>Object.assign(harness.env,{MAIL_FROM:'demo@example.test',RESEND_API_KEY:'test-fixture'});
const dateNow=Date.now.bind(Date);
test('legacy marginal evidence gate retains its original inclusive threshold',()=>{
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
    assert.equal((await post({action:'enroll',...accept}))[1].available,2);
    harness.user={userId:'duplicate',email:'trial@example.org'};assert.equal((await post({action:'enroll',...accept},'1.1.1.1'))[0],409);
    assert.equal(db.prepare("select count(*) n from accounts where user_id='duplicate'").get().n,0);
    harness.user=alice;
    for(const days of [undefined,12,30,'15']){
        const [status,error]=await post({action:'quote',instrument:'BTC',days});
        assert.equal(status,400);assert.match(error.error,/date window/);
    }
    harness.score=13;let [,rejected]=await tickQuote('BTC');assert.equal(rejected.eligible,false);assert.equal(rejected.estimate,undefined);
    // Provider must also be configured even if the calculation passed.
    harness.score=18;let [,q0]=await tickQuote('SOL');assert.equal(q0.eligible,true);assert.equal((await post({action:'confirm',id:q0.id,...commit}))[0],503);
    assert.equal((await post({action:'confirm',id:q0.id,...commit,delivery:null}))[0],400);
    harness.score=13;[,rejected]=await tickQuote('BTC');assert.equal((await post({action:'confirm',id:rejected.id,...commit,delivery:'wallet'}))[0],409);
    harness.score=18;let [,q1]=await tickQuote('SOL');assert.equal(q1.eligible,true);assert.equal((await post({action:'confirm',id:q1.id,...commit,accepted:false}))[0],400);
    // A quote issued under the former rule must be checked again before a new reservation.
    db.prepare(`INSERT INTO demo_quotes(user_id,id,instrument,matures_at,expires_at,eligible,policy,payload)
        SELECT user_id,id,instrument,matures_at,expires_at,eligible,policy,json_extract(payload,'$.receipt') FROM demo_pending_quotes WHERE id=?`).run(q1.id);
    db.prepare('DELETE FROM demo_pending_quotes WHERE id=?').run(q1.id);
    assert.equal((await post({action:'confirm',id:q1.id,...commit,delivery:'wallet'}))[0],409);
    assert.equal((await (await readWallet()).json()).available,2);
    [,q1]=await tickQuote('SOL');
    [status,state]=await post({action:'confirm',id:q1.id,...commit,delivery:'wallet'});assert.equal(status,200);assert.equal(state.held,1);assert.equal(state.available,1);
    assert.equal(state.forecasts.length,0);assert.equal(state.jobs[0].status,'researching');assert.equal(state.jobs[0].activeResearchMs,0);
    enableMail();
    assert.equal((await post({action:'confirm',id:q1.id,...commit}))[1].held,1);
    harness.user={userId:'other',email:'other@example.org'};
    assert.equal((await post({action:'confirm',id:q1.id,...commit}))[0],409);
    const otherState=await (await readWallet()).json();assert.equal(otherState.available,2);assert.deepEqual(otherState.forecasts,[]);
    harness.user=alice;
    assert.equal((await tickQuote('SOL'))[0],409);
    const prefs=await import('../app/api/demo/preferences/route.ts');
    for(const kind of ['ready','refund','result'])assert.equal((await prefs.POST(req({kind,enabled:true}))).status,200);
    let [,q2]=await tickQuote('ETH');[status,state]=await post({action:'confirm',id:q2.id,...commit});assert.equal(status,200);assert.equal(state.held,2);assert.equal(state.available,0);
    assert.equal((await tickQuote('LTC'))[0],409);
    assert.equal((await settleDue()).checked,0);
    const target=q1.maturesAt;
    try{
        harness.clock=dateNow();Date.now=()=>harness.clock;
        const advance=()=>post({action:'advance'});
        harness.clock+=660000; // Queue time alone earns no research credit.
        let progress=(await advance())[1];assert.equal(progress.forecasts.length,0);
        assert.ok(progress.jobs.every(j=>j.activeResearchMs<600000));
        for(let i=0;i<150&&progress.jobs.length;i++)progress=(await advance())[1];
        assert.equal(progress.forecasts.length,2);assert.deepEqual(progress.jobs,[]);
        assert.ok(progress.forecasts.every(item=>item.forecast.copperResearch.activeResearchMs>=600000));
        assert.ok(progress.forecasts.every(item=>item.forecast.id===item.id));
        const {sha256}=await import('../lib/core/analysis.ts');
        for(const {forecast:{evidenceHash,...signedFields}} of progress.forecasts){
            assert.equal(evidenceHash,await sha256(signedFields));
            assert.equal(signedFields.copperResearch.audit.lock.sourceHash,signedFields.copperResearch.sourceEvidenceHash);
        }
        assert.equal(progress.forecasts.find(f=>f.id===q1.id).emailStatus,'wallet_only');
        assert.equal(db.prepare("select count(*) n from demo_research_mail").get().n,1);
        harness.clock=null;
        Date.now=()=>target+1;harness.feedWorks=false;assert.equal((await settleDue()).deferred,2);
        assert.equal((await settleDue()).checked,0);harness.feedWorks=true;Date.now=()=>target+16*60000;
        harness.actual=112;assert.equal((await settleDue(1)).verified,1);
        harness.actual=150;assert.equal((await settleDue(1)).verified,1);assert.equal((await settleDue()).checked,0);
        state=await (await readWallet()).json();assert.equal(state.held,0);assert.equal(state.consumed,1);assert.equal(state.available,1);
        for(const receipt of state.forecasts){
            const [,replay]=await post({action:'confirm',id:receipt.id,...commit,delivery:'wallet'});
            assert.equal(replay.available,1);assert.equal(replay.consumed,1);assert.equal(replay.returned,1);
        }
        const compatibility=await import('../app/api/account/route.ts');
        const reported=await (await compatibility.GET()).json();
        assert.equal(reported.account.trial_copper,0);assert.equal(reported.demoBalance.available,state.available);
        assert.ok(state.forecasts.every(f=>f.settledAt>=target&&f.sourceUrl.startsWith('https://api.exchange.coinbase.com/')));
        assert.deepEqual(db.prepare('select kind,count(*) n from demo_mail group by kind order by kind').all().map(x=>[x.kind,x.n]),[['result',1]]);
        assert.equal(db.prepare('select count(*) n from demo_grants').get().n,0);
    }finally{harness.clock=null;Date.now=dateNow;}
});

test('only a deliberate confirmation of an emailed link can delete its wallet',async t=>{
    const deletion=await import('../app/api/account/delete/route.ts');
    const remove=async input=>{
        const response=await deletion.POST(req({understood:true,...input}));
        return [response.status,await response.json()];
    };
    const alice={userId:'first',email:'trial@example.org'},bob={userId:'other',email:'other@example.org'};
    let token;
    const mail=t.mock.method(globalThis,'fetch',async(url,options)=>{
        assert.equal(url,'https://api.resend.com/emails');
        const message=JSON.parse(options.body);
        assert.deepEqual(message.to,[alice.email]);
        const link=new URL(message.text.split('\n').find(line=>line.startsWith('https://')));
        assert.equal(link.pathname,'/delete-account');assert.equal(link.search,'');
        assert.ok(message.html.includes('href="'+link.href+'"'));
        token=link.hash.slice('#confirm='.length);assert.match(token,/^[a-f0-9]{64}$/);
        return Response.json({id:crypto.randomUUID()});
    });
    harness.user=alice;
    delete harness.env.RESEND_API_KEY;
    assert.equal((await remove({action:'request'}))[0],503);
    assert.equal(mail.mock.callCount(),0);
    enableMail();
    assert.equal((await remove({action:'request',understood:false}))[0],400);
    assert.deepEqual(await remove({action:'request',userId:bob.userId,email:bob.email}),[200,{sent:true,expiresInSeconds:600}]);
    assert.equal(mail.mock.callCount(),1);
    const issued=token, confirmation={action:'confirm-link',token};
    assert.equal((await remove({action:'request'}))[0],429);
    assert.equal((await remove({...confirmation,understood:false}))[0],400);
    assert.equal((await remove({...confirmation,token:'0'.repeat(64)}))[0],400);
    assert.deepEqual(await remove({action:'inspect-link',token}),[200,{email:alice.email}]);
    harness.user=bob;
    assert.equal((await remove(confirmation))[0],409);
    harness.user=alice;
    assert.equal((await (await readWallet()).json()).forecasts.length,2);
    // Failed resend preserves the first link and frees the reservation for a retry.
    const now=dateNow();
    try {
        Date.now=()=>now+60001;
        mail.mock.mockImplementationOnce(async()=>new Response('',{status:502}));
        assert.equal((await remove({action:'request'}))[0],503);
        assert.equal((await remove({action:'inspect-link',token:issued}))[0],200);
        assert.equal((await remove({action:'request'}))[0],200);
        assert.notEqual(token,issued);
        assert.equal((await remove(confirmation))[0],400);
        Date.now=()=>now+660002;
        assert.equal((await remove({action:'confirm-link',token}))[0],400);
        assert.equal((await (await readWallet()).json()).forecasts.length,2);
        assert.equal((await remove({action:'request'}))[0],200);
        harness.user=null;
        delete harness.env.RESEND_API_KEY; // An accepted link still works during a subsequent delivery outage.
        assert.equal((await remove({action:'request'}))[0],401);
        const results=await Promise.all([remove({action:'confirm-link',token}),remove({action:'confirm-link',token})]);
        assert.deepEqual(results.map(x=>x[0]).sort(),[200,400]);
        assert.deepEqual(results.find(x=>x[0]===200)[1],{deleted:true});
        assert.equal((await remove({action:'inspect-link',token}))[0],400);
    } finally {Date.now=dateNow;}
    harness.user=alice;
    assert.equal((await post({action:'enroll',...accept}))[0],409);
    assert.equal(db.prepare("select count(*) n from demo_mail").get().n,0);
    harness.user=bob;
    assert.equal((await (await readWallet()).json()).available,2);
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
    const {withDemoPrediction,previousPreview,previewStatus}=await import('../lib/server/demo-preview.ts');
    harness.user=null;
    const bootstrap=await readWallet();
    const cookies=bootstrap.headers.getSetCookie().map(x=>x.split(';')[0]);
    assert.equal(cookies.length,2);
    assert.ok(!bootstrap.headers.getSetCookie().find(x=>x.startsWith('__Host-necessity-receipt=')).includes('Max-Age'));
    const viewTag=(await bootstrap.json()).guestView;
    const lookup=async cookie=>await (await api.GET(new Request('https://site.test/api/demo?identity=1',{headers:{cookie}}))).json();
    assert.match(viewTag??'',/^[0-9a-f]{64}$/);
    assert.ok(cookies.every(cookie=>!cookie.includes(viewTag)));
    assert.equal((await lookup(cookies.join('; '))).guestView,viewTag);
    for(const oneCookie of cookies)assert.notEqual((await lookup(oneCookie)).guestView,viewTag);
    const request=(cookie=cookies.join('; '))=>new Request('https://site.test/api/events',{method:'POST',headers:{origin:'https://site.test','Content-Type':'application/json',cookie},body:'{}'});
    assert.deepEqual(await previewStatus(request()),{used:false,canOpenPrevious:false});
    await assert.rejects(withDemoPrediction(request(),async()=>{throw Error('source offline')},'japan-m50'),/source offline/);
    assert.deepEqual(await previewStatus(request()),{used:false,canOpenPrevious:false});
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
    assert.deepEqual(await previewStatus(request()),{used:true,canOpenPrevious:true});
    assert.deepEqual(await previewStatus(request(otherSession)),{used:true,canOpenPrevious:false});
    assert.equal(await previousPreview(request(otherSession)),null);
    assert.equal((await withDemoPrediction(request(otherSession),async()=>{throw Error('must not compute');},'japan-m50')).status,409);
});

test('email links bind saved-preview consent and recover the same account across visits',async()=>{
    const login=await import('../app/api/auth/email/route.ts');
    const {emailUser,emailOwnerKey}=await import('../lib/server/email-session.ts');
    const {withDemoPrediction,previousPreview,previewStatus}=await import('../lib/server/demo-preview.ts');
    const {enroll,wallet,quote,confirm}=await import('../lib/server/demo-wallet.ts');
    const original=globalThis.fetch;
    const transport=new Map();
    globalThis.fetch=async(url,opts)=>{
        assert.equal(String(url),'https://api.resend.com/emails');
        const msg=JSON.parse(opts.body);assert.ok(msg.to[0].endsWith('@example.invalid'));
        const linked=new URL(msg.text.split('\n').find(line=>line.startsWith('https://')));
        const fragment=new URLSearchParams(linked.hash.slice(1));
        if(msg.subject==='Confirm deletion of your Necessity wallet'){
            transport.set(msg.to[0],fragment.values().next().value);
        }else{
            assert.equal(msg.subject,'Your Necessity sign-in link');
            transport.set(msg.to[0],fragment.get('confirm'));
        }
        return Response.json({id:crypto.randomUUID()});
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
        return {input:{action:'confirm-link',token:transport.get(email)},proof:cookieJoin(cookie,set(start))};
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
        const countWallet=async email=>db.prepare('SELECT count(*) n FROM demo_accounts WHERE email=?').get(await emailOwnerKey(email)).n;
        const a=await prepare(first,g1,true);
        assert.equal(await countWallet(first),0);
        assert.deepEqual(await (await call({action:'inspect-link',token:a.input.token},await guest())).json(),{email:first});
        assert.equal((await call({...a.input,token:'f'.repeat(64)},a.proof)).status,400);
        assert.equal(await countWallet(first),0);
        const valid=await call({...a.input,savePreview:false},a.proof);assert.equal(valid.status,200);
        assert.equal((await call(a.input,a.proof)).status,400);
        const session=set(valid), user=await emailUser(session);assert.equal(user.email,first);
        assert.deepEqual((await previousPreview(simulateRequest(session))).result,{estimate:42});
        assert.equal(await previousPreview(simulateRequest(g1)),null);
        const opened=await wallet(user);assert.equal(opened.enrolled,true);assert.equal(opened.granted,2);assert.equal(opened.available,2);
        await enroll(user);assert.equal((await wallet(user)).available,2);assert.equal(await countWallet(first),1);
        assert.equal((await call({action:'logout'},session)).status,200);assert.equal(await emailUser(session),null);
        // Explicit opt-out leaves the anonymous receipt on its own session.
        const g2=await guest(),second='second@example.invalid';
        await withDemoPrediction(simulateRequest(g2),async()=>({estimate:13}),'ETH');
        const b=await prepare(second,g2),other=await call(b.input,b.proof);
        assert.equal(await previousPreview(simulateRequest(set(other))),null);
        assert.deepEqual((await previousPreview(simulateRequest(g2))).result,{estimate:13});
        // Independent valid quotes on different devices compete against a single atomic balance.
        const secondUser=await emailUser(set(other));assert.equal((await wallet(secondUser)).available,2);
        const quotes=[];
        for(const instrument of ['BTC','ETH','SOL']){
            db.prepare('DELETE FROM request_limits').run();
            quotes.push(await quote(secondUser,instrument));
        }
        assert.equal(new Set(quotes.map(q=>q.id)).size,3);
        const submissions=await Promise.allSettled(quotes.map(q=>confirm(secondUser,q.id,'wallet')));
        assert.equal(submissions.filter(r=>r.status==='fulfilled').length,2);
        assert.equal(submissions.find(r=>r.status==='rejected').reason.status,409);
        const locked=await wallet(secondUser);assert.equal(locked.available,0);assert.equal(locked.held,2);
        const replays=await Promise.allSettled(Array.from({length:4},()=>confirm(secondUser,locked.jobs[0].id,'wallet')));
        assert.ok(replays.every(r=>r.status==='fulfilled'));assert.equal((await wallet(secondUser)).held,2);
        const afterPaid=await withDemoPrediction(simulateRequest(set(other)),async()=>({estimate:7}),'BTC');
        assert.deepEqual(await previewStatus(simulateRequest(set(other))),{used:true,canOpenPrevious:false});
        assert.deepEqual(await previewStatus(simulateRequest(g2)),{used:true,canOpenPrevious:true});
        assert.equal(afterPaid.status,409);assert.equal((await afterPaid.json()).canOpenPrevious,false);
        assert.equal(await previousPreview(simulateRequest(set(other))),null);
        assert.deepEqual((await previousPreview(simulateRequest(g2))).result,{estimate:13});
        assert.equal((await wallet(secondUser)).held,2);
        const pendingGuest=await guest();
        const raceEmail='in-progress-signup@example.invalid';
        const raceLink=await prepare(raceEmail,pendingGuest);
        let startGuest,finishGuest;
        const guestStarted=new Promise(resolve=>{startGuest=resolve;});
        const inputReady=new Promise(resolve=>{finishGuest=resolve;});
        const pending=withDemoPrediction(simulateRequest(pendingGuest),async()=>{
            startGuest();await inputReady;return {estimate:99};
        },'ETH');
        await guestStarted;
        const member=await call(raceLink.input,raceLink.proof);
        finishGuest();
        await assert.rejects(pending,/session changed/i);
        assert.equal(member.status,200);
        assert.deepEqual(await previewStatus(simulateRequest(set(member))),{used:false,canOpenPrevious:false});
        assert.equal((await withDemoPrediction(simulateRequest(set(member)),async()=>({estimate:11}),'ETH')).status,200);
        const deletion=await import('../app/api/account/delete/route.ts');
        harness.user=secondUser;
        const del=await deletion.POST(req({action:'request',understood:true}));assert.equal(del.status,200);
        assert.equal((await del.json()).sent,true);
        const gone=await deletion.POST(req({action:'confirm-link',understood:true,token:transport.get(second)}));
        assert.equal(gone.status,200);assert.equal(await countWallet(second),0);
        const retrySignup=await prepare(second,await guest());
        assert.equal((await call(retrySignup.input,retrySignup.proof)).status,403);
        assert.equal(await countWallet(second),0);assert.equal(await emailUser(set(other)),null);

        // A verified legacy email still points at its old identity, and an
        // already-issued v3 contract, even if refunded, cannot lose a credit.
        const refund='returning@example.invalid',legacyId='pre-email-user',now=Date.now();
        db.prepare('INSERT INTO accounts(user_id,trial_copper,accepted_version,created_at) VALUES (?,0,?,?)').run(legacyId,version,now);
        db.prepare('INSERT INTO demo_accounts(user_id,email,policy,created_at) VALUES (?,?,?,?)').run(legacyId,refund,'demo-copper-single-v3',now);
        db.prepare(`INSERT INTO demo_forecasts(id,user_id,instrument,matures_at,confirmed_at,policy,payload,status,settled_at,observed,source_url)
            VALUES ('refund-fixture',?,'BTC',2,1,?,'{}','refunded',3,'100','https://site.test/close')`).run(legacyId,version);
        const c=await prepare(refund,g2,true),back=await call(c.input,c.proof);
        assert.equal(back.status,200);assert.equal((await back.json()).guestCopy,null);
        const returning=await emailUser(set(back));assert.equal(returning.userId,legacyId);
        const toppedUp=await wallet(returning);assert.equal(toppedUp.available,2);assert.equal(toppedUp.returned,1);
        assert.equal((await previousPreview(simulateRequest(set(back)))).result.estimate,13);
        assert.equal(await previousPreview(simulateRequest(g2)),null);
        db.prepare(`INSERT INTO demo_forecasts(id,user_id,instrument,matures_at,confirmed_at,policy,payload,status,settled_at,observed,source_url)
            VALUES ('consumed-fixture',?,'ETH',2,1,'demo-copper-single-v3/wallet','{}','consumed',3,'100','https://site.test/close')`).run(legacyId);
        const repeat=await prepare(refund,await guest()),again=await call(repeat.input,repeat.proof);
        const repeatUser=await emailUser(set(again));await enroll(repeatUser);
        const accounted=await wallet(repeatUser);assert.equal(accounted.available,1);assert.equal(accounted.consumed,1);
        assert.equal(accounted.returned,1);assert.equal(await countWallet(refund),1);
        assert.notEqual(legacyId,await emailOwnerKey(refund));
        // Multiple verified sessions can recover the same original demo.
        const d=await prepare(first,await guest()),newDevice=await call(d.input,d.proof);
        assert.deepEqual((await previousPreview(simulateRequest(set(newDevice)))).result,{estimate:42});
        const g3=await guest();await withDemoPrediction(simulateRequest(g3),async()=>({estimate:31}),'ETH');
        const e=await prepare(first,g3,true),occupied=await call(e.input,e.proof);
        assert.equal((await occupied.json()).guestCopy.result.estimate,31);
        assert.equal((await previousPreview(simulateRequest(g3))).result.estimate,31);
        assert.equal((await previousPreview(simulateRequest(set(occupied)))).result.estimate,42);
    }finally{globalThis.fetch=original;}
});

test('research gate releases a reserved copper, keeps the exact rejected target closed and never queues a notification', async()=>{
    harness.user={userId:'gate-study',email:'study@example.invalid'};
    const [status]=await post({action:'enroll',...accept});
    assert.equal(status,200);
    harness.score=18;
    const [quoted,q]=await tickQuote('BTC');
    assert.equal(quoted,200);assert.equal(q.jointHits,18);
    assert.equal((await post({action:'confirm',id:q.id,...accept}))[0],400);
    assert.equal((await post({action:'confirm',id:q.id,...commit,delivery:'wallet'}))[1].available,1);
    try {
        harness.clock=dateNow();Date.now=()=>harness.clock;harness.retestHits=13;
        let state;
        for(let i=0;i<80;i++){
            [,state]=await post({action:'advance'});
            if(state.jobs[0].status==='released')break;
        }
        assert.equal(state.jobs[0].status,'released');assert.ok(state.jobs[0].releasedAt>=state.jobs[0].startedAt);
        assert.equal(state.available,2);assert.equal(state.held,0);assert.equal(state.returnedBeforeIssue,1);assert.equal(state.returned,1);
        assert.deepEqual(state.forecasts,[]);
        assert.equal((await tickQuote('BTC'))[0],409);
        assert.equal((await post({action:'confirm',id:q.id,...commit,delivery:'wallet'}))[1].available,2);
        assert.equal(db.prepare('SELECT count(*) n FROM demo_research_mail WHERE forecast_id=?').get(q.id).n,0);
    }finally{harness.retestHits=null;harness.clock=null;Date.now=dateNow;}
});

test('confirm fails closed on missing, stale or insufficient frozen confidence for either funding source',async()=>{
    harness.user={userId:'confidence-wallet',email:'confidence@example.invalid'};harness.score=18;
    assert.equal((await post({action:'enroll',...accept}))[0],200);
    for(const funding of ['regular','trial']){
        for(const corrupt of [
            p=>delete p.authorization,
            p=>{p.receipt.days=12;},
            p=>{p.receipt.backtest.rollingOrigins.count=199;},
            p=>{p.receipt.backtest.rollingOrigins.jointHits=140;},
            p=>{p.authorization.jointHits=17;p.authorization.confidenceScore=99;},
            p=>{p.authorization.confidenceScore=70;},
        ]){
            db.prepare('DELETE FROM request_limits').run();
            const [status,q]=await post({action:'quote',days:15,instrument:'BTC',funding});
            assert.equal(status,200);assert.equal(q.eligible,true);assert.ok(q.confidenceScore>70);
            const payload=JSON.parse(db.prepare('SELECT payload FROM demo_pending_quotes WHERE id=?').get(q.id).payload);
            corrupt(payload);
            db.prepare('UPDATE demo_pending_quotes SET payload=? WHERE id=?').run(JSON.stringify(payload),q.id);
            const [code]=await post({action:'confirm',id:q.id,...commit,policyVersion:q.policyVersion,delivery:'wallet',funding});
            assert.equal(code,409);
            const wallet=await (await readWallet()).json();
            assert.deepEqual([wallet.available,wallet.held,wallet.trialCopper.available,wallet.trialCopper.held],[2,0,1,0]);
            db.prepare('DELETE FROM demo_pending_quotes WHERE id=?').run(q.id);
        }
    }
    db.prepare('DELETE FROM demo_accounts WHERE user_id=?').run(harness.user.userId);
});

test('open eligible quotes are bounded per wallet while rejected or expired checks free capacity',async()=>{
    harness.user={userId:'quote-limits',email:'limits@example.invalid'};
    assert.equal((await post({action:'enroll',...accept}))[0],200);
    const open=()=>db.prepare('SELECT count(*) n FROM demo_pending_quotes WHERE user_id=?').get(harness.user.userId).n;
    harness.score=13;
    for(let i=0;i<9;i++)assert.equal((await tickQuote('BTC'))[1].eligible,false);
    assert.equal(open(),0);
    harness.score=18;
    for(let i=0;i<8;i++)assert.equal((await tickQuote('BTC'))[1].eligible,true);
    assert.equal((await tickQuote('SOL'))[0],429);
    assert.equal(open(),8);assert.equal((await (await readWallet()).json()).available,2);
    try{
        const later=dateNow()+601000;Date.now=()=>later;
        assert.equal((await tickQuote('ETH'))[1].eligible,true);assert.equal(open(),1);
    }finally{Date.now=dateNow;}
});

test('unattended research requires a fresh owner ticket and cannot replay one or change the full settlement clock',async()=>{
    const maintenance=await import('../app/api/demo/maintenance/route.ts');
    const send=async input=>maintenance.POST(req(input));
    const initial=await send({action:'prepare'});assert.equal(initial.status,200);
    const row=db.prepare('SELECT ticket,last_run FROM demo_ticks WHERE id=1').get();
    const valid=await send({action:'research',ticket:row.ticket});assert.equal(valid.status,200);
    const report=await valid.json();assert.equal(report.completed,true);assert.equal(report.research.pending,0);
    assert.equal((await send({action:'research',ticket:row.ticket})).status,403);
    assert.equal(db.prepare('SELECT last_run FROM demo_ticks WHERE id=1').get().last_run,row.last_run);
});

test('a scheduled maintenance run advances a closed-tab wallet and returns aggregate status',async t=>{
    const maintenance=await import('../app/api/demo/maintenance/route.ts');
    const {workerStatus}=await import('../lib/server/demo-worker-status.ts');
    const send=input=>maintenance.POST(req(input));
    const user={userId:'offline-wallet-fixture',email:'offline-wallet@example.invalid'};
    harness.user=user;harness.score=18;
    assert.equal((await post({action:'enroll',...accept}))[0],200);
    const [status,q]=await tickQuote('BTC');assert.equal(status,200);
    assert.equal((await post({action:'confirm',id:q.id,...commit,delivery:'wallet'}))[0],200);
    harness.user=null;
    const transport=t.mock.method(globalThis,'fetch',async()=>{throw Error('Unexpected network request');});
    try{
        assert.equal((await send({action:'prepare'})).status,200);
        const {ticket}=db.prepare('SELECT ticket FROM demo_ticks WHERE id=1').get();
        const response=await send({action:'run',ticket});
        assert.equal(response.status,200);
        const report=await response.json();
        assert.deepEqual(Object.keys(report).sort(),['completed','mail','privacyMigration','research','settlement']);
        assert.equal(report.completed,true);
        assert.ok(report.research.advanced>=1);assert.equal(report.research.pending,1);
        assert.equal(report.settlement.verified,0);assert.equal(report.mail.accepted,0);
        assert.equal(transport.mock.callCount(),0);
        assert.ok(!JSON.stringify(report).includes(user.userId)&&!JSON.stringify(report).includes(q.id));
        const status=await workerStatus();assert.equal(status.recent,true);
        assert.equal(status.expectedIntervalMs,12*3600000);
        const clock=t.mock.method(Date,'now',()=>status.lastAttemptAt+12*3600000);
        assert.equal((await workerStatus()).recent,true);
        clock.mock.mockImplementation(()=>status.lastAttemptAt+13*3600000);
        assert.equal((await workerStatus()).recent,false);
        clock.mock.restore();
        assert.equal((await send({action:'run',ticket})).status,403);
        harness.user=user;
        const resumed=await (await readWallet()).json();
        assert.equal(resumed.available,1);assert.equal(resumed.held,1);assert.equal(resumed.jobs[0].id,q.id);
    }finally{
        db.prepare('DELETE FROM accounts WHERE user_id=?').run(user.userId);
    }
});

test('older private receipt and research pages remain reachable after twenty-four newer items',async()=>{
    const archive={userId:'archive-example',email:'archive@example.invalid'};
    const other={userId:'separate-example',email:'separate@example.invalid'};
    const base=1_790_000_000_000;
    for(const [visitor,size] of [[archive,27],[other,1]]){
        harness.user=visitor;
        assert.equal((await post({action:'enroll',...accept}))[0],200);
        for(let i=0;i<size;i++){
            const id=visitor.userId+'-'+i, stamp=base+i*1000;
            const f={...model('BTC'),id,maturesAt:stamp+2};
            db.prepare(`INSERT INTO demo_forecasts(id,user_id,instrument,matures_at,confirmed_at,policy,payload,status,settled_at,observed,source_url)
                VALUES (?,?,'BTC',?,?,'demo-copper-single-v3/wallet',?,'refunded',?,'125','https://example.invalid/close')`)
                .run(id,visitor.userId,stamp+2,stamp,JSON.stringify(f),stamp+3);
            db.prepare(`INSERT INTO demo_research_jobs(id,user_id,instrument,reference_at,matures_at,delivery,started_at,state,released_at)
                VALUES (?,?,'ETH',?,?,'wallet',?,'released',?)`).run('job-'+id,visitor.userId,stamp,stamp+2,stamp-1,stamp);
        }
    }
    const page=async n=>await (await api.GET(new Request('https://site.test/api/demo?page='+n))).json();
    harness.user=archive;
    const first=await page(0),second=await page(1);
    assert.equal(first.hasOlder,true);assert.equal(second.hasOlder,false);assert.equal(first.forecasts.length,24);assert.equal(second.forecasts.length,3);
    for(const kind of ['forecasts','jobs']){
        const ids=[...first[kind],...second[kind]].map(r=>r.id);assert.equal(new Set(ids).size,27);
        assert.ok(ids.every(id=>id.includes('archive-example')));
    }
    harness.user=other;
    assert.deepEqual((await page(1)).forecasts,[]);
    assert.equal((await page(0)).forecasts[0].id,other.userId+'-0');
});

test('the same observed close settles an old research reservation and a new one under their own accepted terms',async()=>{
    const user={userId:'versioned-reservations',email:'terms@example.invalid'};
    harness.user=user;assert.equal((await post({action:'enroll',...accept}))[0],200);
    const day=86400000,maturity=Math.floor(Date.now()/day)*day;
    for(const [policy,symbol] of [['demo-copper-research-v4','BTC'],[researchVersion,'ETH'],[COPPER_TRIAL_POLICY,'SOL']]){
        const f={...model(symbol),maturesAt:maturity};
        db.prepare(`INSERT INTO demo_forecasts(id,user_id,instrument,matures_at,confirmed_at,policy,payload)
            VALUES(?,?,?,?,?,?,?)`).run(f.id,user.userId,symbol,maturity,maturity-12*day,policy+'/wallet',JSON.stringify(f));
        db.prepare(`INSERT INTO demo_research_jobs(id,user_id,instrument,reference_at,matures_at,delivery,started_at)
            VALUES(?,?,?,?,?,'wallet',?)`).run(f.id,user.userId,symbol,maturity-12*day,maturity,maturity-12*day);
    }
    assert.equal((await settleDue(3,user.userId)).checked,0);
    const before=await (await readWallet()).json();assert.equal(before.held,2);assert.equal(before.forecasts.length,0);
    db.prepare("UPDATE demo_research_jobs SET state='ready' WHERE user_id=?").run(user.userId);
    const oldActual=harness.actual;harness.actual=115;
    try{
        assert.equal((await settleDue(3,user.userId)).verified,3);
        const after=await (await readWallet()).json();
        assert.deepEqual([after.available,after.held,after.consumed,after.returned],[1,0,1,1]);
        const old=after.forecasts.find(r=>r.instrument==='BTC'),current=after.forecasts.find(r=>r.instrument==='ETH');
        assert.equal(old.status,'refunded');assert.equal(old.usesScoreTerms,false);assert.equal(old.settlementReason,'outside_tolerance');
        assert.equal(current.status,'consumed');assert.equal(current.usesScoreTerms,true);
        assert.equal(current.realizedScore.exactFraction,'2000/23%');assert.equal(current.settlementReason,'met_terms');
        const trial=after.forecasts.find(r=>r.instrument==='SOL');
        assert.deepEqual([trial.funding,trial.status,trial.settlementReason,trial.realizedScore.met],['trial','consumed','met_terms',true]);
        assert.deepEqual(after.trialCopper,{granted:1,available:0,held:0,used:1});
        assert.equal((await settleDue(2,user.userId)).checked,0);
    }finally{harness.actual=oldActual;}
});

test('an overnight first wallet wake researches the original quote and accrues only completed work',async()=>{
    const user={userId:'overnight-wallet',email:'overnight-wallet@example.invalid'};
    const originalGather=harness.gather,day=86_400_000;
    const start=Math.floor(dateNow()/day)*day+18*3_600_000;
    try{
        harness.user=user;harness.score=18;harness.clock=start;Date.now=()=>harness.clock;
        assert.equal((await post({action:'enroll',...accept}))[0],200);
        const [status,q]=await tickQuote('BTC');assert.equal(status,200);
        const pending=db.prepare('SELECT payload FROM demo_pending_quotes WHERE id=?').get(q.id);
        const panel=JSON.parse(pending.payload);
        assert.equal(panel.receipt.referenceAt,q.referenceAt);assert.ok(panel.rows.length>0);
        assert.equal(q.rows,undefined);assert.equal(q.estimate,undefined);
        assert.equal((await post({action:'confirm',id:q.id,...commit,delivery:'wallet'}))[0],200);
        const held=db.prepare('SELECT active_ms,inputs FROM demo_research_jobs WHERE id=?').get(q.id);
        assert.equal(held.active_ms,0);assert.equal(held.inputs,pending.payload);
        // The replacement quote would use a different reference close after midnight.
        harness.gather=()=>{throw Error('A frozen job must not refetch a new market date');};
        harness.clock+=day;
        let [,wallet]=await post({action:'advance'});
        assert.equal(wallet.forecasts.length,0);assert.equal(wallet.jobs[0].status,'researching');
        assert.ok(wallet.jobs[0].activeResearchMs>0&&wallet.jobs[0].activeResearchMs<600000);
        for(let i=0;i<100&&wallet.jobs.length;i++)[,wallet]=await post({action:'advance'});
        assert.equal(wallet.forecasts.length,1);
        const f=wallet.forecasts[0].forecast;
        assert.equal(f.referenceAt,q.referenceAt);assert.equal(f.maturesAt,q.maturesAt);
        assert.equal(f.copperResearch.evidenceAt,panel.receipt.issuedAt);
        assert.ok(f.copperResearch.activeResearchMs>=600000);
        assert.equal(wallet.available,1);assert.equal(wallet.held,1);
    }finally{
        Date.now=dateNow;harness.clock=null;harness.gather=originalGather;
        db.prepare('DELETE FROM accounts WHERE user_id=?').run(user.userId);
    }
});

test('a research tick gathers one legacy job alone and later ticks fairly replay frozen jobs',async()=>{
    const {advanceCopperResearch}=await import('../lib/server/demo-research.ts');
    const user={userId:'research-slice-budget',email:'slice-budget@example.invalid'};
    harness.user=user;
    harness.score=18;
    const gather=harness.gather,check=harness.check;
    let clock=dateNow(),gathers=0;
    const rows=()=>db.prepare('SELECT id,inputs IS NOT NULL AS frozen,checks FROM demo_research_jobs WHERE user_id=?').all(user.userId);
    try{
        Date.now=()=>clock;
        harness.gather=m=>{gathers++;return gather(m);};
        harness.check=(panel,index)=>{clock+=10;return check(panel,index);};
        assert.equal((await post({action:'enroll',...accept}))[0],200);
        for(const instrument of ['BTC','ETH']){
            const [status,q]=await tickQuote(instrument);
            assert.equal(status,200);
            assert.equal((await post({action:'confirm',id:q.id,...commit,delivery:'wallet'}))[0],200);
        }
        // Older reservations predate the ability to keep the original market panel.
        db.prepare('UPDATE demo_research_jobs SET inputs=NULL,progress=NULL WHERE user_id=?').run(user.userId);
        gathers=0;
        const first=await advanceCopperResearch(user.userId);
        assert.deepEqual([first.advanced,first.pending,first.runnable,gathers],[1,2,2,1]);
        assert.deepEqual(rows().map(r=>r.checks),[0,0]);
        const frozen=rows().find(r=>r.frozen),waiting=rows().find(r=>!r.frozen);
        // A due retry can come just after a previously frozen job in the queue.
        db.prepare('UPDATE demo_research_jobs SET next_at=CASE WHEN id=? THEN 0 ELSE ? END WHERE user_id=?').run(frozen.id,clock-1,user.userId);
        await advanceCopperResearch(user.userId);
        const warmChecks=rows().find(r=>r.id===frozen.id).checks;
        assert.ok(warmChecks>=24);assert.equal(gathers,1);
        assert.equal(rows().find(r=>r.id===waiting.id).frozen,0);

        const next=await advanceCopperResearch(user.userId);
        assert.deepEqual([next.advanced,next.pending,gathers],[1,2,2]);
        assert.equal(rows().find(r=>r.id===frozen.id).checks,warmChecks);
        assert.equal(rows().find(r=>r.id===waiting.id).frozen,1);
        await advanceCopperResearch(user.userId);
        assert.ok(rows().every(r=>r.checks>0));assert.equal(gathers,2);
    }finally{
        Date.now=dateNow;harness.gather=gather;harness.check=check;
        db.prepare('DELETE FROM demo_accounts WHERE user_id=?').run(user.userId);
    }
});

test('failed copper source audit returns the token and keeps the four-stage abstention after deleting frozen inputs',async()=>{
    const user={userId:'audit-release',email:'audit-release@example.invalid'};
    harness.user=user;harness.score=18;harness.realAuditSources=true;
    try{
        await post({action:'enroll',...accept});
        const [status,q]=await tickQuote('BTC');assert.equal(status,200);
        assert.equal((await post({action:'confirm',id:q.id,...commit,delivery:'wallet'}))[0],200);
        const result=(await post({action:'advance'}))[1];
        assert.deepEqual([result.available,result.held,result.returnedBeforeIssue,result.forecasts.length],[2,0,1,0]);
        const job=result.jobs.find(j=>j.id===q.id);
        assert.equal(job.audit.status,'abstain');
        assert.deepEqual(job.audit.stages.map(s=>s.status),['abstain','not-run','not-run','not-run']);
        assert.match(job.audit.stages[0].detail,/frozen source receipt/);
        assert.match(job.audit.lock.panelHash,/^[a-f0-9]{64}$/);
        assert.equal(db.prepare('SELECT inputs FROM demo_research_jobs WHERE id=?').get(q.id).inputs,null);
        assert.deepEqual((await (await readWallet()).json()).jobs[0].audit,job.audit);
    }finally{
        delete harness.realAuditSources;
        db.prepare('DELETE FROM demo_accounts WHERE user_id=?').run(user.userId);
    }
});

test('loss of a new research checkpoint cannot silently downgrade a confirmed hold to an older unaudited job',async()=>{
    const user={userId:'audit-checkpoint',email:'audit-checkpoint@example.invalid'};
    harness.user=user;harness.score=18;
    try{
        await post({action:'enroll',...accept});
        const [status,q]=await tickQuote('BTC');assert.equal(status,200);
        assert.equal((await post({action:'confirm',id:q.id,...commit,delivery:'wallet'}))[0],200);
        db.prepare('UPDATE demo_research_jobs SET progress=NULL WHERE id=?').run(q.id);
        const result=(await post({action:'advance'}))[1];
        assert.deepEqual([result.available,result.held,result.forecasts.length],[2,0,0]);
        assert.match(result.jobs[0].audit.reason,/checkpoint/);
        assert.deepEqual(result.jobs[0].audit.stages.map(s=>s.status),['abstain','not-run','not-run','not-run']);
    }finally{
        db.prepare('DELETE FROM demo_accounts WHERE user_id=?').run(user.userId);
    }
});

test('the signed-in trial needs its own accepted quote, runs copper research and expires after a verified miss',async()=>{
    const user={userId:'trial-funding-wallet',email:'trial-funding@example.invalid'};
    harness.user=user;
    const previousActual=harness.actual;
    const trialCommit={action:'confirm',accepted:true,delivery:'wallet',funding:'trial',policyVersion:COPPER_TRIAL_POLICY};
    try{
        harness.clock=Math.floor(dateNow()/86400000)*86400000+3600000;
        Date.now=()=>harness.clock;
        const enrolled=await post({action:'enroll',...accept});
        assert.equal(enrolled[0],200);
        assert.deepEqual(enrolled[1].trialCopper,{granted:1,available:1,held:0,used:0});
        assert.equal(enrolled[1].available,2);
        const trialQuote=async(instrument)=>{
            db.prepare('DELETE FROM request_limits WHERE key=?').run(user.userId);
            harness.clock+=61000;
            const [code,review]=await post({action:'quote',days:15,instrument,funding:'trial'});
            assert.equal(code,200);
            assert.equal(review.policyVersion,COPPER_TRIAL_POLICY);
            assert.equal(review.funding,'trial');
            return review;
        };
        harness.score=13;
        const rejected=await trialQuote('BTC');
        assert.equal(rejected.eligible,false);
        assert.equal((await post({...trialCommit,id:rejected.id}))[0],409);
        harness.score=18;
        const q=await trialQuote('ETH');
        assert.equal(q.eligible,true);
        assert.equal((await post({...trialCommit,id:q.id,accepted:false}))[0],400);
        assert.equal((await post({action:'confirm',id:q.id,...commit,delivery:'wallet'}))[0],409);
        let [code,wallet]=await post({...trialCommit,id:q.id});
        assert.equal(code,200);
        assert.deepEqual(wallet.trialCopper,{granted:1,available:0,held:1,used:0});
        assert.deepEqual([wallet.available,wallet.held,wallet.jobs[0].funding,wallet.forecasts.length],[2,0,'trial',0]);
        assert.equal((await post({...trialCommit,id:q.id}))[0],200);
        assert.equal((await post({action:'confirm',id:q.id,...commit,delivery:'wallet'}))[0],409);
        assert.equal((await post({action:'quote',days:15,funding:'trial',instrument:'SOL'}))[0],409);
        harness.clock+=61000;
        assert.equal((await post({action:'quote',days:15,instrument:'ETH'}))[0],409);
        for(let i=0;i<80&&!wallet.forecasts.length;i++)[,wallet]=await post({action:'advance'});
        assert.equal(wallet.forecasts.length,1);
        assert.equal(wallet.forecasts[0].forecast.id,q.id);
        assert.equal(wallet.forecasts[0].funding,'trial');
        assert.equal(wallet.forecasts[0].forecast.copperResearch.funding,'trial');
        assert.ok(wallet.forecasts[0].forecast.copperResearch.activeResearchMs>=600000);
        assert.deepEqual(wallet.trialCopper,{granted:1,available:0,held:1,used:0});
        harness.clock=q.maturesAt+3600000;
        harness.actual=160; // An estimate of 100 scores below 70%.
        assert.equal((await settleDue(1,user.userId)).verified,1);
        wallet=await (await readWallet()).json();
        assert.deepEqual([wallet.forecasts[0].status,wallet.forecasts[0].settlementReason,wallet.forecasts[0].realizedScore.met],['consumed','below_score',false]);
        assert.deepEqual(wallet.trialCopper,{granted:1,available:0,held:0,used:1});
        assert.deepEqual([wallet.available,wallet.held,wallet.consumed,wallet.returned],[2,0,0,0]);
        assert.equal((await post({action:'enroll',...accept}))[1].trialCopper.available,0);
        assert.equal((await post({action:'quote',days:15,funding:'trial',instrument:'BTC'}))[0],409);
        assert.equal((await settleDue(1,user.userId)).verified,0);
    }finally{
        harness.actual=previousActual;harness.clock=null;Date.now=dateNow;
        db.prepare('DELETE FROM demo_accounts WHERE user_id=?').run(user.userId);
    }
});

test('failed pre-issue trial work restores that trial only and keeps the funding on its release record',async()=>{
    const user={userId:'trial-release-wallet',email:'trial-release@example.invalid'};
    harness.user=user;harness.score=18;harness.realAuditSources=true;
    try{
        await post({action:'enroll',...accept});
        const [quoted,q]=await post({action:'quote',days:15,instrument:'BTC',funding:'trial'});
        assert.equal(quoted,200);
        const terms={action:'confirm',id:q.id,accepted:true,delivery:'wallet',funding:'trial',policyVersion:q.policyVersion};
        assert.equal((await post(terms))[0],200);
        const [status,wallet]=await post({action:'advance'});
        assert.equal(status,200);
        assert.deepEqual(wallet.trialCopper,{granted:1,available:1,held:0,used:0});
        assert.deepEqual([wallet.available,wallet.returnedBeforeIssue,wallet.returned,wallet.forecasts.length],[2,0,0,0]);
        assert.deepEqual([wallet.jobs[0].status,wallet.jobs[0].funding],['released','trial']);
        assert.equal((await post(terms))[0],200);
        assert.equal((await post({action:'confirm',id:q.id,...commit,delivery:'wallet'}))[0],409);
    }finally{
        delete harness.realAuditSources;
        db.prepare('DELETE FROM demo_accounts WHERE user_id=?').run(user.userId);
    }
});
