// SQLite and the real provider adapter, with every outbound request intercepted.
import assert from 'node:assert/strict';
import test from 'node:test';
import {context} from '../scripts/qa/isolated-runtime.mjs';
import {DAY} from '../lib/core/trial.ts';
import {nextQueuedNoticeWake,processDueNotices} from '../lib/server/demo-notice-processor.ts';
const {env:{DB}}=await import('cloudflare:workers');
const {sendMail}=await import('../lib/server/mail.ts');
const {setProgressTime}=await import('../lib/server/notice-preferences.ts');
const {enqueueProgress}=await import('../lib/server/progress-schedule.ts');
const sql=(query,...values)=>DB.prepare(query).bind(...values);
const start=Date.UTC(2027,0,4,12);

function fixture(t,id){
    let now=start;
    sql('INSERT INTO accounts VALUES(?,0,?,?)',id,'fixture',start).run();
    sql('INSERT INTO demo_accounts VALUES(?,?,?,?)',id,id+'@example.invalid','fixture',start).run();
    t.after(()=>{sql('DELETE FROM accounts WHERE user_id=?',id).run();sql('DELETE FROM request_limits WHERE key=?','forecast-email:'+id).run();});
    function add(suffix,delay=0){
        const event=id+'-'+suffix;
        sql(`INSERT INTO demo_forecasts(id,user_id,instrument,matures_at,confirmed_at,policy,payload,status,observed,settled_at,source_url)
            VALUES(?,?,?, ?,?,'demo-copper-2026-11-27','{"estimate":100}','consumed','100',?,'https://observation.invalid/close')`,
            event,id,suffix,start-1000,start-DAY,start-900).run();
        sql(`INSERT INTO demo_mail(id,forecast_id,kind,created_at,available_at) VALUES(?,?,'result',?,?)`,
            event+':result',event,start,start+delay).run();
        return event+':result';
    }
    return {add,time:stamp=>{now=stamp;},
        run:(budget,recipient=async userId=>userId+'@example.invalid')=>context.run({mail:true,headers:new Headers()},
            ()=>processDueNotices({db:DB,now:()=>now,recipient,send:sendMail},5,budget)),
        wake:span=>nextQueuedNoticeWake(DB,now,now+span)};
}

for(const replacement of ['unclaimed','in-flight','ambiguous then recreated','accepted','accepted after recreation']){
    test('weekly timing change during a reservation with replacement '+replacement,async t=>{
        const id='rescheduled-'+replacement.replaceAll(' ','-'),job=id+'-job',week=start+7*DAY;
        fixture(t,id);
        const event=job+':weekly:'+week,address=id+'@example.invalid',end=start+21*DAY;
        sql("INSERT INTO demo_forecasts(id,user_id,instrument,matures_at,confirmed_at,policy,payload) VALUES(?,?,'BTC',?,?,'demo-copper-2026-11-27','{}')",job,id,end,start).run();
        sql("INSERT INTO demo_research_jobs(id,user_id,instrument,delivery,reference_at,matures_at,started_at,state) VALUES(?,?,'BTC','email',?,?,?,'ready')",job,id,start,end,start).run();
        sql("INSERT INTO copper_mail_preferences(user_id,weekly,weekly_since) VALUES(?,1,?)",id,start).run();
        const setTime=(time,zone,now)=>context.run({now},()=>setProgressTime(id,time,zone));
        await setTime('12:00','UTC',start);
        const marked=Promise.withResolvers(),resume=Promise.withResolvers();
        const pausedDB={...DB,async batch(statements){
            const results=await DB.batch(statements);
            if(results[0]?.results?.[0]?.notice_id===event){marked.resolve();await resume.promise;}
            return results;
        }};
        const senders=[];
        let now=week;
        const dispatch=(db,send)=>processDueNotices({db,now:()=>now,recipient:async()=>address,send},5);
        const original=dispatch(pausedDB,async()=>{senders.push('original');});
        await marked.promise;
        await setTime('13:00','Europe/Paris',week);
        await enqueueProgress(DB,week,5);
        const queue=()=>sql('SELECT attempts,lease_until,sent_at FROM copper_job_mail WHERE id=?',event).first();
        assert.deepEqual({...queue()},{attempts:0,lease_until:0,sent_at:null});
        const entered=Promise.withResolvers(),finish=Promise.withResolvers();
        let other;
        if(replacement!=='unclaimed'){
            other=dispatch(DB,async()=>{
                senders.push('replacement');entered.resolve();
                if(replacement==='in-flight'||replacement==='accepted after recreation')await finish.promise;
                if(replacement==='ambiguous then recreated')throw Error('Unknown provider outcome');
            });
            await entered.promise;
            if(replacement==='accepted after recreation'){
                // The replacement's receipt arrives exactly when its confirmed cooldown
                // would equal the original reservation. Its outbox row has already gone.
                await setTime('12:00','Europe/London',week);
                await enqueueProgress(DB,week,5);
                now=week+70_000;
                finish.resolve();
            }
            if(replacement!=='in-flight')await other;
            if(replacement==='ambiguous then recreated'){
                await setTime('12:00','Europe/London',week);
                await enqueueProgress(DB,week,5);
                assert.deepEqual({...queue()},{attempts:0,lease_until:0,sent_at:null});
            }
        }
        resume.resolve();
        try{assert.equal((await original).accepted,0);}
        finally{finish.resolve();}
        if(other)await other;
        const slots=sql('SELECT count(*) n FROM request_limits WHERE key=?','forecast-email:'+id).first().n;
        const markers=sql('SELECT count(*) n FROM notice_dispatch_attempts WHERE notice_id=?',event).first().n;
        if(replacement==='unclaimed'){
            assert.deepEqual(senders,[]);
            assert.equal(slots,0);
            assert.equal(markers,0);
            assert.equal((await dispatch(DB,async()=>{senders.push('replacement');})).accepted,1);
        }else{
            assert.equal(slots,1);
            assert.equal(markers,1);
        }
        assert.deepEqual(senders,['replacement']);
        assert.equal(queue().sent_at,['ambiguous then recreated','accepted after recreation'].includes(replacement)?null:week);
    });
}

for(const table of ['request_limits','notice_dispatch_attempts']){
    test('a failed insert into '+table+' leaves the account free to retry after backoff',async t=>{
        const id='interrupted-'+table,f=fixture(t,id);
        f.add('BTC');
        let calls=0;
        t.mock.method(globalThis,'fetch',async()=>{calls++;return Response.json({id:crypto.randomUUID()});});
        sql(`CREATE TEMP TRIGGER fail_insert BEFORE INSERT ON ${table}
            BEGIN SELECT RAISE(ABORT,'simulated database interruption'); END`).run();
        try{
            assert.equal((await f.run()).retry,1);
            assert.equal(calls,0);
            assert.equal(sql('SELECT count(*) n FROM request_limits WHERE key=?','forecast-email:'+id).first().n,0);
            assert.equal(sql('SELECT count(*) n FROM notice_dispatch_attempts WHERE user_id=?',id).first().n,0);
        }finally{sql('DROP TRIGGER fail_insert').run();}
        assert.equal(await f.wake(60_000),start+60_000);
        f.time(start+60_000);
        assert.equal((await f.run()).accepted,1);
        assert.equal(calls,1);
    });
}

test('two different notices claimed in the same millisecond can reserve only one account slot',async t=>{
    const id='competing',f=fixture(t,id),first=f.add('BTC'),second=f.add('ETH');
    const claimed=Promise.withResolvers(),proceed=Promise.withResolvers(),keys=[];
    t.mock.method(globalThis,'fetch',async(_url,options)=>{
        keys.push(options.headers['Idempotency-Key']);
        return Response.json({id:crypto.randomUUID()});
    });
    const pending=f.run(undefined,async userId=>{
        claimed.resolve();
        await proceed.promise;
        return userId+'@example.invalid';
    });
    await claimed.promise;
    try{assert.equal((await f.run()).accepted,1);}
    finally{proceed.resolve();}
    assert.equal((await pending).accepted,0);
    assert.deepEqual(keys,['demo-notice-'+second]);
    assert.equal(sql('SELECT count(*) n FROM notice_dispatch_attempts WHERE notice_id=?',first).first().n,0);
});

for(const table of ['request_limits','notice_dispatch_attempts']){
    test('a failed delete from '+table+' preserves a recoverable reservation after a rejection',async t=>{
        const id='interrupted-release-'+table,f=fixture(t,id),event=f.add('BTC');
        const keys=[];
        t.mock.method(globalThis,'fetch',async(_url,options)=>{
            keys.push(options.headers['Idempotency-Key']);
            return keys.length===1?new Response(null,{status:429}):Response.json({id:crypto.randomUUID()});
        });
        sql(`CREATE TEMP TRIGGER fail_release BEFORE DELETE ON ${table}
            BEGIN SELECT RAISE(ABORT,'simulated release interruption'); END`).run();
        try{
            await assert.rejects(f.run(),/simulated release interruption/);
            assert.equal(sql('SELECT count(*) n FROM request_limits WHERE key=?','forecast-email:'+id).first().n,1);
            assert.equal(sql('SELECT count(*) n FROM notice_dispatch_attempts WHERE notice_id=?',event).first().n,1);
        }finally{sql('DROP TRIGGER fail_release').run();}
        f.time(start+60_000);
        assert.equal((await f.run()).accepted,1);
        assert.deepEqual(keys,['demo-notice-'+event,'demo-notice-'+event]);
    });
}

test('a superseded retry cannot shorten the newer ambiguous handoff cooldown',async t=>{
    const id='superseded-retry',f=fixture(t,id);
    f.add('BTC');
    let calls=0;
    t.mock.method(globalThis,'fetch',async()=>{calls++;throw Error('Lost acceptance reply');});
    assert.equal((await f.run()).retry,1);

    const paused=Promise.withResolvers(),resume=Promise.withResolvers();
    const digest=crypto.subtle.digest.bind(crypto.subtle);
    let shouldPause=true;
    t.mock.method(crypto.subtle,'digest',async(...args)=>{
        if(shouldPause){shouldPause=false;paused.resolve();await resume.promise;}
        return digest(...args);
    });
    f.time(start+60_000);
    const older=f.run();
    await paused.promise;
    let newerUntil;
    const cooldown=()=>sql('SELECT until FROM request_limits WHERE key=?','forecast-email:'+id).first().until;
    try{
        f.time(start+120_000);
        assert.equal((await f.run()).retry,1);
        newerUntil=cooldown();
    }finally{resume.resolve();}
    assert.equal((await older).accepted,0);
    assert.equal(calls,2);
    assert.equal(cooldown(),newerUntil);
});

test('an expired initial claimant cannot release a later acceptance with the same cooldown expiry',async t=>{
    const id='late-rejection',f=fixture(t,id),event=f.add('BTC');
    const paused=Promise.withResolvers(),resume=Promise.withResolvers();
    let calls=0;
    t.mock.method(globalThis,'fetch',async()=>{
        if(++calls===1){
            paused.resolve();await resume.promise;
            return new Response(null,{status:429,headers:{'Retry-After':'1800'}});
        }
        f.time(start+70_000);
        return Response.json({id:crypto.randomUUID()});
    });
    const first=f.run();
    await paused.promise;
    try{
        f.time(start+60_000);
        assert.equal((await f.run()).accepted,1);
    }finally{resume.resolve();}
    await first;
    assert.equal(sql('SELECT until FROM request_limits WHERE key=?','forecast-email:'+id).first()?.until,start+70_000+DAY);
    assert.equal(sql('SELECT count(*) n FROM notice_dispatch_attempts WHERE notice_id=?',event).first().n,1);
    const receipt=sql('SELECT sent_at,available_at,lease_until FROM demo_mail WHERE id=?',event).first();
    assert.deepEqual({...receipt},{sent_at:start+70_000,available_at:start,lease_until:0});
});

test('a late provider throttle defers a new claimant before it sends and preserves its lease',async t=>{
    const id='late-throttle',f=fixture(t,id),event=f.add('BTC');
    const handedOff=Promise.withResolvers(),reply=Promise.withResolvers();
    const reclaimed=Promise.withResolvers(),proceed=Promise.withResolvers();
    const retryAt=start+60_000+1_800_000,keys=[];
    t.mock.method(globalThis,'fetch',async(_url,options)=>{
        keys.push(options.headers['Idempotency-Key']);
        if(keys.length===1){
            handedOff.resolve();await reply.promise;
            return new Response(null,{status:429,headers:{'Retry-After':'1800'}});
        }
        return Response.json({id:crypto.randomUUID()});
    });
    const first=f.run(undefined,async user=>{f.time(start+59_000);return user+'@example.invalid';});
    await handedOff.promise;
    f.time(start+60_000);
    const next=f.run(undefined,async user=>{reclaimed.resolve();await proceed.promise;return user+'@example.invalid';});
    await reclaimed.promise;
    try{
        reply.resolve();
        assert.equal((await first).retry,1);
        const row=sql('SELECT available_at,lease_until FROM demo_mail WHERE id=?',event).first();
        assert.deepEqual({...row},{available_at:retryAt,lease_until:start+120_000});
    }finally{proceed.resolve();}
    assert.equal((await next).accepted,0);
    f.time(retryAt-1);
    assert.equal(await f.wake(0),null);
    assert.equal((await f.run()).accepted,0);
    assert.deepEqual(keys,['demo-notice-'+event]);
    f.time(retryAt);
    assert.equal((await f.run()).accepted,1);
    assert.deepEqual(keys,['demo-notice-'+event,'demo-notice-'+event]);
});

test('a newer ambiguous provider response preserves an earlier long Retry-After',async t=>{
    const id='inflight-throttle',f=fixture(t,id),event=f.add('BTC');
    const handedOff=[Promise.withResolvers(),Promise.withResolvers()],reply=[Promise.withResolvers(),Promise.withResolvers()];
    let calls=0;
    t.mock.method(globalThis,'fetch',async()=>{
        const i=calls++;
        handedOff[i].resolve();await reply[i].promise;
        if(i===0)return new Response(null,{status:429,headers:{'Retry-After':'1800'}});
        throw Error('Unconfirmed handoff');
    });
    const first=f.run(undefined,async user=>{f.time(start+59_000);return user+'@example.invalid';});
    await handedOff[0].promise;
    f.time(start+60_000);
    const next=f.run();
    await handedOff[1].promise;
    reply[0].resolve();
    try{assert.equal((await first).retry,1);}
    finally{reply[1].resolve();}
    assert.equal((await next).retry,1);
    const row=sql('SELECT available_at,sent_at FROM demo_mail WHERE id=?',event).first();
    assert.deepEqual({...row},{available_at:start+1_860_000,sent_at:null});
    assert.equal(sql('SELECT count(*) n FROM notice_dispatch_attempts WHERE notice_id=?',event).first().n,1);
    assert.equal(calls,2);
});

test('explicit provider rate limit honors Retry-After and successful dispatch holds all other notices for 24 hours',async t=>{
    const f=fixture(t,'rejected');
    f.add('BTC');
    let calls=0;
    t.mock.method(globalThis,'fetch',async(url,options)=>{
        assert.equal(url,'https://api.resend.com/emails');assert.deepEqual(JSON.parse(options.body).to,['rejected@example.invalid']);
        if(++calls===1)return new Response(null,{status:429,headers:{'Retry-After':'180'}});
        return Response.json({id:crypto.randomUUID()});
    });
    assert.equal((await f.run()).retry,1);assert.equal(await f.wake(179_999),null);assert.equal(await f.wake(180_000),start+180_000);
    f.time(start+179_999);assert.equal((await f.run()).accepted,0);
    f.time(start+180_000);assert.equal((await f.run()).accepted,1);
    f.add('ETH',180_001);assert.equal(await f.wake(DAY-1),null);
    f.time(start+180_000+DAY-1);assert.equal((await f.run()).accepted,0);
    f.time(start+180_000+DAY);assert.equal((await f.run()).accepted,1);assert.equal(calls,3);
});

test('a lost acceptance acknowledgement retries the unchanged message idempotently inside the provider window',async t=>{
    const f=fixture(t,'unknown-recent');f.add('BTC');
    const receipts=new Map(),requests=[];
    t.mock.method(globalThis,'fetch',async(url,options)=>{
        assert.equal(url,'https://api.resend.com/emails');
        const key=options.headers['Idempotency-Key'];requests.push([key,options.body]);
        if(!receipts.has(key)){receipts.set(key,crypto.randomUUID());throw Error('Acknowledgement lost after acceptance');}
        return Response.json({id:receipts.get(key)});
    });
    assert.equal((await f.run()).retry,1);
    f.time(start+59999);assert.equal((await f.run()).accepted,0);
    f.time(start+60000);
    const results=await Promise.all([f.run(),f.run()]);
    assert.equal(results.reduce((n,r)=>n+r.accepted,0),1);assert.equal(receipts.size,1);assert.equal(requests.length,2);
    assert.deepEqual(requests[1],requests[0]);
});

test('uncertain acceptance is never replayed after expiry and never resubmitted with a changed status message',async t=>{
    const f=fixture(t,'unknown-stale');f.add('BTC');
    let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;return Response.json({}, {status:200});});
    assert.equal((await f.run()).retry,1);assert.equal(calls,1);
    sql("UPDATE demo_forecasts SET observed='90' WHERE user_id=?",'unknown-stale').run();
    f.time(start+60000);assert.equal((await f.run()).accepted,0);assert.equal(calls,1);
    // Reopening the process after the provider has forgotten its key must not redispatch the notice.
    sql("UPDATE demo_forecasts SET observed='100' WHERE user_id=?",'unknown-stale').run();
    f.time(start+2*DAY);assert.equal(await f.wake(DAY),null);assert.equal((await f.run()).accepted,0);assert.equal(calls,1);
});

test('withdrawal after a lost response suppresses retries and leaves the cross-notice cooldown intact',async t=>{
    const f=fixture(t,'withdraw');f.add('BTC');
    let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;throw Error('Unknown acceptance');});
    assert.equal((await f.run()).retry,1);
    sql("INSERT INTO copper_mail_preferences(user_id,legacy) VALUES('withdraw',0)").run();
    f.time(start+60000);assert.equal((await f.run()).accepted,0);assert.equal(await f.wake(DAY),null);assert.equal(calls,1);
    assert.ok(sql("SELECT until FROM request_limits WHERE key='forecast-email:withdraw'").first().until>start+DAY);
});

test('an ambiguous pre-upgrade notice is skipped and an independent eligible event can still send',async t=>{
    const f=fixture(t,'legacy-ambiguous'),old=f.add('BTC');
    sql("INSERT INTO notice_dispatch_attempts VALUES(?,'legacy-ambiguous',0,'legacy-unconfirmed')",old).run();
    f.add('ETH',1);f.time(start+DAY);
    const keys=[];t.mock.method(globalThis,'fetch',async(_url,options)=>{
        keys.push(options.headers['Idempotency-Key']);return Response.json({id:crypto.randomUUID()});
    });
    assert.equal((await f.run()).accepted,1);assert.deepEqual(keys,['demo-notice-legacy-ambiguous-ETH:result']);
});

test('bounded dispatch stops claiming fresh accounts before the request deadline and leaves the next wake ready',async t=>{
    const first=fixture(t,'budget-a'),second=fixture(t,'budget-b');
    first.add('BTC');second.add('ETH');
    const recipients=[];
    t.mock.method(globalThis,'fetch',async(_url,options)=>{
        recipients.push(JSON.parse(options.body).to[0]);
        first.time(start+20_000);
        return Response.json({id:crypto.randomUUID()});
    });
    assert.equal((await first.run(20_000)).accepted,1);
    assert.equal(await first.wake(0),start+20_000);
    assert.equal((await first.run(20_000)).accepted,1);
    assert.deepEqual(recipients,['budget-a@example.invalid','budget-b@example.invalid']);
});
