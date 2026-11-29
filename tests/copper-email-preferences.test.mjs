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
        assert.deepEqual(initial,{ready:false,result:false,refund:false,weekly:false,daily:false,progressTime:null,progressZone:null,legacy:true,hasLegacy:false});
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
    },send:async()=>{throw Object.assign(Error('simulated rejection'),{definitelyRejected:true,retryAfterMs:3600000});}},50);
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
    now+=60000;await Promise.all([deliver(),deliver()]);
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

test('preferred wall-clock minutes honor the chosen zone, skipped clocks and the first repeated minute',async()=>{
    const {nextProgressSlot}=await import('../lib/server/progress-schedule.ts');
    const iso=s=>Date.parse(s+'Z');
    const spring=iso('2026-03-07T00:00');
    assert.equal(nextProgressSlot('daily',spring,spring,'02:30','America/New_York'),iso('2026-03-07T07:30'));
    assert.equal(nextProgressSlot('daily',spring,iso('2026-03-07T07:31'),'02:30','America/New_York'),iso('2026-03-09T06:30'));
    const autumn=iso('2026-10-30T00:00');
    assert.equal(nextProgressSlot('daily',autumn,iso('2026-11-01T04:00'),'01:30','America/New_York'),iso('2026-11-01T05:30'));
    assert.equal(nextProgressSlot('daily',autumn,iso('2026-11-01T05:31'),'01:30','America/New_York'),iso('2026-11-02T06:30'));
    assert.equal(nextProgressSlot('weekly',spring,spring,'16:45','Asia/Kathmandu'),iso('2026-03-14T11:00'));
});

test('timed daily consent schedules exact slots, skips missed/capped slots and stops when copper is no longer held',async t=>{
    const owner='daily-choice',email='daily-choice@example.invalid',start=Date.UTC(2029,0,1);
    const session=randomBytes(32).toString('hex'),visitor={id:owner,cookie:SESSION_COOKIE+'='+session};
    const {addressKey,contact}=await prepareAccountEmail(email,owner),{nextProgressWake}=await import('../lib/server/progress-schedule.ts');
    let now=start;Date.now=()=>now;t.after(()=>{Date.now=originalNow;});
    const run=(sql,...args)=>DB.prepare(sql).bind(...args).run(),row=(sql,...args)=>DB.prepare(sql).bind(...args).first();
    run("INSERT INTO accounts VALUES(?,0,'test',?)",owner,start);
    run("INSERT INTO demo_accounts VALUES(?,?,'test',?)",owner,addressKey,start);await contact.run();
    run("INSERT INTO email_sessions VALUES(?,?,'',?)",await digest('session/'+session),owner,start+80*DAY);
    for(const [id,delivery] of [['daily-job','email'],['private-job','wallet']]){
        const close=start+(delivery==='email'?3:4)*DAY;
        run(`INSERT INTO demo_forecasts(id,user_id,instrument,matures_at,confirmed_at,policy,payload) VALUES(?,?,'BTC',?,?,?,?)`,
            id,owner,close,start,COPPER_RESEARCH_POLICY+'/'+delivery,'{"estimate":100}');
        run(`INSERT INTO demo_research_jobs(id,user_id,instrument,delivery,reference_at,matures_at,started_at,state) VALUES(?,?,'BTC',?,?,?,?,'researching')`,
            id,owner,delivery,start,close,start);
    }
    const setTime=(time,zone)=>as(visitor,()=>prefs.POST(new Request('https://beta.test/api/demo/preferences',{method:'POST',
        headers:{Origin:'https://beta.test','Content-Type':'application/json'},body:JSON.stringify({kind:'progressTime',time,zone})})));
    const captured=[];
    const dispatch=()=>processDueNotices({db:DB,now:Date.now,recipient:accountEmail,
        send:async(to,subject,text,key)=>{assert.equal(to,email);captured.push({subject,text,key,stamp:now});}},10);
    assert.equal((await setTime('25:01','Asia/Riyadh')).status,400);
    assert.equal((await setTime('09:00','Mars/Olympus')).status,400);
    assert.equal((await setTime('09:00','Asia/Riyadh')).status,200);
    assert.equal(row('SELECT count(*) n FROM copper_progress_schedule WHERE job_id=?','daily-job').n,0);
    await change(visitor,'daily',true);await change(visitor,'daily',true);
    const due=start+6*3600000;
    assert.equal(row("SELECT daily_due n FROM copper_progress_schedule WHERE job_id='daily-job'").n,due);
    assert.equal(row("SELECT count(*) n FROM copper_progress_schedule WHERE job_id='private-job'").n,0);
    assert.equal(await nextProgressWake(DB,now,due),due);
    now=due-1;assert.equal((await dispatch()).accepted,0);
    now+=1;await Promise.all([dispatch(),dispatch()]);
    assert.equal(captured.length,1);assert.match(captured[0].subject,/daily copper update/);
    assert.match(captured[0].text,/first checks are pending/);
    now=due+DAY+60000;assert.equal((await dispatch()).accepted,0); // timed slot fully missed.
    run("UPDATE demo_research_jobs SET state='ready' WHERE id='daily-job'");
    now=due+2*DAY;assert.equal((await dispatch()).accepted,1);
    assert.match(captured.at(-1).text,/forecast is ready/);
    // A different accepted forecast message occupies the next selected minute.
    run("UPDATE request_limits SET until=? WHERE key=?",now+DAY+120000,'forecast-email:'+owner);
    now+=DAY;assert.equal((await dispatch()).accepted,0);
    now+=120000;assert.equal((await dispatch()).accepted,0);
    now=due+4*DAY;assert.equal((await dispatch()).accepted,1); // forecast still held beyond its target.
    assert.match(captured.at(-1).text,/waiting for a verified outcome/);
    assert.equal((await change(visitor,'daily',false,{mail:false})).status,200);
    now+=DAY;assert.equal((await dispatch()).accepted,0);
    assert.equal(row("SELECT daily_due n FROM copper_progress_schedule WHERE job_id='daily-job'").n,null);
    await setTime('10:00','Asia/Riyadh');await change(visitor,'daily',true);
    now+=3600000;assert.equal((await dispatch()).accepted,1);
    run("UPDATE demo_forecasts SET status='consumed',observed='100',source_url='https://example.invalid/close',settled_at=? WHERE id='daily-job'",now);
    now+=DAY;assert.equal((await dispatch()).accepted,0);
    assert.equal(new Set(captured.map(m=>m.key)).size,4);
    assert.equal((await setTime(null,null)).status,200);
});

test('coincident daily and weekly slots deliver one weekly message and changing the time cannot replay that week',async t=>{
    const id='both-cadences',job='weekly-and-daily',start=Date.UTC(2030,0,1),end=start+21*DAY;
    const email=id+'@example.invalid',session=randomBytes(32).toString('hex'),visitor={id,cookie:SESSION_COOKIE+'='+session};
    const {addressKey,contact}=await prepareAccountEmail(email,id);
    const run=(sql,...args)=>DB.prepare(sql).bind(...args).run();
    run("INSERT INTO accounts VALUES(?,0,'test',?)",id,start);
    run("INSERT INTO demo_accounts VALUES(?,?,'test',?)",id,addressKey,start);await contact.run();
    run("INSERT INTO email_sessions VALUES(?,?,'',?)",await digest('session/'+session),id,end);
    run(`INSERT INTO demo_forecasts(id,user_id,instrument,matures_at,confirmed_at,policy,payload) VALUES(?,?,'ETH',?,?,?,?)`,
        job,id,end,start,COPPER_RESEARCH_POLICY+'/email','{"estimate":100}');
    run(`INSERT INTO demo_research_jobs(id,user_id,instrument,delivery,reference_at,matures_at,started_at,state) VALUES(?,?,'ETH','email',?,?,?,'ready')`,
        job,id,start,end,start);
    let now=start;Date.now=()=>now;t.after(()=>{Date.now=originalNow;});
    await change(visitor,'daily',true);await change(visitor,'weekly',true);
    const setup=await import('../lib/server/notice-preferences.ts');
    await setup.setProgressTime(id,'08:30','Asia/Riyadh');
    const first=start+(5*60+30)*60000, sent=[];
    const dispatch=()=>processDueNotices({db:DB,now:Date.now,recipient:accountEmail,send:async(to,subject,text,key)=>{
        assert.equal(to,email);sent.push({subject,key,stamp:now});}},10);
    for(let day=0;day<=7;day++){
        now=first+day*DAY;assert.equal((await dispatch()).accepted,1);
        assert.equal((await dispatch()).accepted,0);
    }
    assert.equal(sent.filter(m=>m.subject.includes('daily')).length,7);
    assert.equal(sent[7].subject,'Necessity · ETH weekly copper update');
    assert.ok(sent[7].key.endsWith(':weekly:'+(start+7*DAY)));
    await change(visitor,'daily',false);
    await setup.setProgressTime(id,null,null);
    now+=DAY;
    assert.equal((await dispatch()).accepted,0);
    now=start+14*DAY;assert.equal((await dispatch()).accepted,1);
    assert.equal(sent.at(-1).key,'demo-notice-'+job+':weekly:'+now);
});

test('untimed daily progress starts 24 hours after late opt-in and recovers only the current period after downtime',async t=>{
    const id='untimed-daily',job='daily-no-clock',start=Date.UTC(2032,1,1),end=start+20*DAY;
    const email=id+'@example.invalid',session=randomBytes(32).toString('hex'),visitor={id,cookie:SESSION_COOKIE+'='+session};
    const {addressKey,contact}=await prepareAccountEmail(email,id);
    const run=(sql,...args)=>DB.prepare(sql).bind(...args).run();
    run("INSERT INTO accounts VALUES(?,0,'test',?)",id,start);
    run("INSERT INTO demo_accounts VALUES(?,?,'test',?)",id,addressKey,start);await contact.run();
    run("INSERT INTO email_sessions VALUES(?,?,'',?)",await digest('session/'+session),id,end);
    run("INSERT INTO demo_forecasts(id,user_id,instrument,matures_at,confirmed_at,policy,payload) VALUES(?,?,'BTC',?,?,?,'{}')",
        job,id,end,start,COPPER_RESEARCH_POLICY+'/email');
    run("INSERT INTO demo_research_jobs(id,user_id,instrument,delivery,reference_at,matures_at,started_at,state) VALUES(?,?,'BTC','email',?,?,?,'researching')",
        job,id,start,end,start);
    let now=start+2*DAY;Date.now=()=>now;t.after(()=>{Date.now=originalNow;});
    await change(visitor,'daily',true);
    const first=now+DAY,events=[];
    const deliver=()=>processDueNotices({db:DB,now:Date.now,recipient:accountEmail,send:async(to,subject,text,key)=>{
        assert.equal(to,email);assert.match(subject,/daily/);events.push(key);}},10);
    now=first-1;assert.equal((await deliver()).accepted,0);
    now=first;assert.equal((await deliver()).accepted,1);
    now=first+4.5*DAY;assert.equal((await deliver()).accepted,1);assert.equal((await deliver()).accepted,0);
    assert.deepEqual(events,[first,first+4*DAY].map(slot=>'demo-notice-'+job+':daily:'+slot));
    await change(visitor,'daily',false);
    now+=DAY;assert.equal((await deliver()).accepted,0);
});
