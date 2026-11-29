// SQLite and the real provider adapter, with every outbound request intercepted.
import assert from 'node:assert/strict';
import test from 'node:test';
import {context} from '../scripts/qa/isolated-runtime.mjs';
import {DAY} from '../lib/core/trial.ts';
import {nextQueuedNoticeWake,processDueNotices} from '../lib/server/demo-notice-processor.ts';
const {env:{DB}}=await import('cloudflare:workers');
const {sendMail}=await import('../lib/server/mail.ts');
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
        run:budget=>context.run({mail:true,headers:new Headers()},()=>processDueNotices({db:DB,now:()=>now,
            recipient:async userId=>userId+'@example.invalid',send:sendMail},5,budget)),
        wake:span=>nextQueuedNoticeWake(DB,now,now+span)};
}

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
