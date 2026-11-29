import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { context } from '../scripts/qa/isolated-runtime.mjs';
import { DAY } from '../lib/core/trial.ts';
import { COPPER_RESEARCH_POLICY } from '../lib/core/demo-policy.ts';
import { researchReadyMailSQL, reminderSQL, resultMailSQL } from '../lib/server/demo-sql.ts';
import { releaseMailSQL } from '../lib/server/job-notices.ts';
import { brandedMail } from '../lib/server/mail-template.ts';

const {env}=await import('cloudflare:workers'), {DB}=env;
if(!env.EMAIL_PRIVACY_KEY)env.EMAIL_PRIVACY_KEY=randomBytes(32).toString('hex');
const {digest, prepareAccountEmail, accountEmail, SESSION_COOKIE}=await import('../lib/server/email-session.ts');
const prefs=await import('../app/api/demo/preferences/route.ts');
const {deliverDue}=await import('../lib/server/demo-notifications.ts');
const {processDueNotices}=await import('../lib/server/demo-notice-processor.ts');
const originalNow=Date.now,originalFetch=globalThis.fetch;
const as=(visitor,func,mail=true)=>context.run({mail,headers:new Headers({cookie:visitor?.cookie??''})},func);
const get=v=>as(v,()=>prefs.GET());
const change=(v,kind,enabled,opts={})=>as(v,()=>prefs.POST(new Request('https://beta.test/api/demo/preferences',{
    method:'POST',headers:{Origin:opts.origin??'https://beta.test','Content-Type':'application/json'},
    body:JSON.stringify({kind,enabled,userId:opts.other??v?.id}),
})),opts.mail??true);

test('50 isolated wallets receive only their own opted-in ready, weekly, result and refund messages',async t=>{
    let now=Date.UTC(2026,0,1),failOne=false;
    const start=now,closing=start+17*DAY,messages=[],attempted=[],visitors=[];
    Date.now=()=>now;
    t.after(()=>{Date.now=originalNow;globalThis.fetch=originalFetch;});
    globalThis.fetch=async(url,options)=>{
        assert.equal(url,'https://api.resend.com/emails');
        const message=JSON.parse(options.body),key=options.headers['Idempotency-Key'];
        assert.match(message.to[0],/@example\.invalid$/);assert.ok(message.html.includes('necessity<span'));
        const capture={key,...message};attempted.push(capture);
        if(failOne){failOne=false;return new Response(null,{status:503});}
        messages.push(capture);return Response.json({id:crypto.randomUUID()});
    };
    const read=(sql,...args)=>DB.prepare(sql).bind(...args).all().results;
    const run=(sql,...args)=>DB.prepare(sql).bind(...args).run();
    const deliver=()=>as(null,()=>deliverDue(50));
    const checkMessages=(expected,slice)=>{
        for(const message of slice){
            const match=/^demo-notice-job-(\d+):/.exec(message.key);
            assert.ok(match);assert.equal(message.to.length,1);
            assert.equal(message.to[0],visitors[+match[1]].email);
        }
        assert.deepEqual(slice.map(m=>m.key).sort(),expected.sort());
    };
    assert.equal((await get(null)).status,401);
    for(let i=0;i<50;i++){
        const id='u'+i,email=id+'@example.invalid',session=randomBytes(32).toString('hex');
        const {addressKey,contact}=await prepareAccountEmail(email,id);
        const visitor={id,email,cookie:SESSION_COOKIE+'='+session,ready:i%2===0,refund:i%3===0,result:i%4===0,weekly:i%5<=1,
            delivery:i%7===0?'wallet':'email',released:i%6===0,i};
        visitors.push(visitor);
        DB.batch([
            DB.prepare("INSERT INTO accounts VALUES(?,0,'test',?)").bind(id,start),
            DB.prepare("INSERT INTO demo_accounts VALUES(?,?,'test',?)").bind(id,addressKey,start),contact,
            DB.prepare("INSERT INTO email_sessions VALUES(?,?,'',?)").bind(await digest('session/'+session),id,closing+DAY),
        ]);
        const initial=await (await get(visitor)).json();
        assert.deepEqual(initial,{ready:false,result:false,refund:false,weekly:false,legacy:true,hasLegacy:false});
        for(const kind of ['ready','refund','result','weekly'].filter(k=>visitor[k]))assert.equal((await change(visitor,kind,true)).status,200);
        const job='job-'+i,status=visitor.released?'researching':'ready';
        run(`INSERT INTO demo_forecasts(id,user_id,instrument,matures_at,confirmed_at,policy,payload)
            VALUES(?,?,'BTC',?,?,?,?)`,job,id,closing,start,COPPER_RESEARCH_POLICY+'/'+visitor.delivery,JSON.stringify({issuedAt:now,estimate:100}));
        run(`INSERT INTO demo_research_jobs(id,user_id,instrument,delivery,reference_at,matures_at,started_at,state,checks,active_ms)
            VALUES(?,?,'BTC',?,?,?,?,?,36,630000)`,job,id,visitor.delivery,start,closing,start,status);
        run(researchReadyMailSQL,job);run(reminderSQL,job,id);
        if(visitor.released){
            run("UPDATE demo_research_jobs SET state='released',released_at=? WHERE id=?",now,job);
            run(releaseMailSQL,job);run(releaseMailSQL,job);
            run('DELETE FROM demo_forecasts WHERE id=?',job);
        }
    }
    const opt=visitors.find(v=>v.ready&&!v.released&&v.delivery==='email');
    const denied=await change(visitors[1],'ready',true,{other:opt.id,origin:'https://elsewhere.test'});
    assert.equal(denied.status,403);
    assert.equal((await change(visitors[1],'ready','1')).status,400);
    assert.equal((await change(visitors[1],'ready',true,{mail:false})).status,503);

    const queued=read('SELECT count(*) n FROM demo_research_mail')[0].n;
    // Consent changes after selection/decryption but before provider dispatch.
    const withheld=await processDueNotices({db:DB,now:Date.now,recipient:async user=>{
        if(user===opt.id)assert.equal((await change(opt,'ready',false,{mail:false})).status,200);
        return accountEmail(user);
    },send:async()=>{throw Error('simulated mail outage');}},50);
    assert.ok(queued>1); assert.equal(withheld.accepted,0);
    assert.equal((await change(opt,'ready',true)).status,200);
    now+=60_000;
    assert.equal((await deliver()).accepted,0);
    now+=DAY;
    const before=read('SELECT id,status,observed FROM demo_forecasts ORDER BY id');
    await Promise.all([deliver(),deliver()]);
    const expected=[];
    for(const v of visitors.filter(v=>v.delivery==='email')){
        if(!v.released&&v.ready&&v!==opt)expected.push('demo-notice-job-'+v.i+':ready');
        if(v.released&&v.refund)expected.push('demo-notice-job-'+v.i+':release');
    }
    checkMessages(expected,messages);assert.ok(messages.some(m=>m.text.includes('before a forecast could be issued')));
    assert.deepEqual(read('SELECT id,status,observed FROM demo_forecasts ORDER BY id'),before);
    assert.equal((await deliver()).accepted,0);
    let last=messages.length;
    now=start+7*DAY-1;assert.equal((await deliver()).accepted,0);
    now+=1;failOne=true;
    await deliver();assert.equal((await deliver()).accepted,0);
    now+=DAY+60000;await Promise.all([deliver(),deliver()]);
    const weekMsgs=messages.slice(last);
    const weekly=visitors.filter(v=>v.delivery==='email'&&v.weekly&&!v.released);
    checkMessages(weekly.map(v=>'demo-notice-job-'+v.i+':weekly:'+(start+7*DAY)),weekMsgs);
    assert.ok(weekMsgs.every(m=>m.text.includes('Your copper is reserved')&&m.text.includes('2026-01-18')&&!m.text.includes('research log')));
    const retries=attempted.filter(m=>m.key===weekMsgs.at(-1).key);
    assert.equal(retries.length,2);assert.deepEqual(retries[0],retries[1]);
    last=messages.length; now=start+15*DAY;
    const stopped=weekly[0];await change(stopped,'weekly',false);
    await deliver();await deliver();
    checkMessages(weekly.filter(v=>v!==stopped).map(v=>'demo-notice-job-'+v.i+':weekly:'+(start+14*DAY)),messages.slice(last));
    last=messages.length;now=closing;
    for(const v of visitors.filter(v=>!v.released)){
        const status=v.i%2?'refunded':'consumed';
        run("UPDATE demo_forecasts SET status=?,observed=?,source_url='https://example.invalid/close',settled_at=? WHERE id=?",
            status,status==='refunded'?'50':'100',now,'job-'+v.i);
        run(resultMailSQL,'job-'+v.i);run(resultMailSQL,'job-'+v.i);
    }
    await Promise.all([deliver(),deliver()]);now+=8*DAY;assert.equal((await deliver()).accepted,0);
    const settled=messages.slice(last);
    checkMessages(visitors.filter(v=>!v.released&&v.delivery==='email'&&(v.i%2?v.refund:v.result)).map(v=>'demo-notice-job-'+v.i+':result'),settled);
    assert.ok(settled.some(m=>m.text.includes('scored 0%')&&m.text.includes('returned')));
    assert.ok(settled.some(m=>m.text.includes('scored 100%')&&m.text.includes('was used')));
    assert.equal(new Set(messages.map(m=>m.key)).size,messages.length);
    assert.equal(read("SELECT count(*) n FROM demo_accounts WHERE instr(email,'@')>0")[0].n,0);
    assert.equal(read('SELECT count(*) n FROM private_email_contacts')[0].n,50);
});

test('email branding escapes untrusted content and uses a self-contained wordmark',()=>{
    const html=brandedMail('A <market>','Line <one> & more\n\nEnd.');
    assert.ok(html.includes('&lt;market&gt;')&&html.includes('Line &lt;one&gt; &amp; more'));
    assert.ok(!html.includes('<market>')&&!html.includes('<img'));assert.match(html,/eN<\/span>/);
    const url='https://beta.test/sign-in#confirm='+'a'.repeat(64),action={actionUrl:url,actionLabel:'Confirm <email>'};
    const linked=brandedMail('Sign in','Open this link.\n\n'+url,action);
    assert.ok(linked.includes('href="'+url+'"')&&linked.includes('Confirm &lt;email&gt;'));
    assert.equal(linked.split(url).length,2);
    assert.throws(()=>brandedMail('Sign in','', {...action,actionUrl:'javascript:void(0)'}));
});

test('an earlier receipt retains its schedule until withdrawn, and late weekly opt-in waits seven days',async t=>{
    const start=Date.UTC(2027,0,1),maturity=start+50*DAY,id='legacy-owner',job='legacy-active';
    const session=randomBytes(32).toString('hex'),v={id,email:'legacy@example.invalid',cookie:SESSION_COOKIE+'='+session};
    const {addressKey,contact}=await prepareAccountEmail(v.email,id);
    DB.batch([
        DB.prepare("INSERT INTO accounts VALUES(?,0,'legacy',?)").bind(id,start),
        DB.prepare("INSERT INTO demo_accounts VALUES(?,?,'legacy',?)").bind(id,addressKey,start),contact,
        DB.prepare("INSERT INTO email_sessions VALUES(?,?,'',?)").bind(await digest('session/'+session),id,maturity+DAY),
        DB.prepare(`INSERT INTO demo_forecasts(id,user_id,instrument,matures_at,confirmed_at,policy,payload)
            VALUES(?,?,'ETH',?,?,'demo-copper-research-v4/email',?)`).bind(job,id,maturity,start,JSON.stringify({issuedAt:start})),
        DB.prepare(`INSERT INTO demo_research_jobs(id,user_id,instrument,delivery,reference_at,matures_at,started_at,state)
            VALUES(?,?,'ETH','email',?,?,?,'ready')`).bind(job,id,start,maturity,start),
        DB.prepare(researchReadyMailSQL).bind(job),
        DB.prepare(reminderSQL).bind(job,id),
    ]);
    const captured=[];
    let now=start+3*DAY;Date.now=()=>now;t.after(()=>{Date.now=originalNow;});
    const run=()=>processDueNotices({db:DB,now:Date.now,recipient:accountEmail,
        send:async(to,subject,text,key)=>{assert.equal(to,v.email);captured.push({subject,text,key});}},10);
    const prefsBefore=await (await get(v)).json();assert.equal(prefsBefore.hasLegacy,true);assert.equal(prefsBefore.legacy,true);
    await change(v,'legacy',false);await change(v,'weekly',true);
    now+=6*DAY;await change(v,'weekly',true);assert.equal((await run()).accepted,0);
    now+=DAY;assert.equal((await run()).accepted,1);
    assert.ok(captured[0].text.includes(new Date(maturity).toISOString().slice(0,10)));
    now=start+40*DAY;assert.equal((await run()).accepted,1);assert.equal((await run()).accepted,0);
    assert.match(captured[1].text,/copper is reserved/);
    await change(v,'legacy',true);now=maturity-DAY;await run();
    assert.ok(captured.every(m=>m.subject.includes('weekly')));
});
