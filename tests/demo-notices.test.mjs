import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync,readFileSync } from 'node:fs';
import { processDueNotices } from '../lib/server/demo-notice-processor.ts';

test('outbox uses only enrolled email, skips stale reminders, retries on failure without touching credits',async()=>{
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');
 for(const file of readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())db.exec(readFileSync('drizzle/'+file,'utf8'));
 const now=Date.UTC(2026,10,27,14),email='test@example.invalid';
 db.prepare('INSERT INTO accounts(user_id,trial_copper,accepted_version,created_at) VALUES(?,0,?,?)').run('u','policy',now);
 db.prepare('INSERT INTO demo_accounts(user_id,email,policy,created_at) VALUES(?,?,?,?)').run('u',email,'policy',now);
 function row(id,kind,state,stamp,market) {
  db.prepare("INSERT INTO demo_forecasts(id,user_id,instrument,matures_at,confirmed_at,policy,payload,status,observed,settled_at,source_url) VALUES(?,'u',?,?,0,'v','{}',?,?,?,?)").run(id,market,stamp,state,state==='held'?null:'110',state==='held'?null:now,state==='held'?null:'https://example.invalid/close');
  db.prepare('INSERT INTO demo_mail(id,forecast_id,kind,created_at,available_at) VALUES(?,?,?,0,0)').run(id+':'+kind,id,kind);
 }
 row('a','result','consumed',now-100,'BTC');row('b','result','refunded',Date.UTC(2026,10,26),'1306.T');row('c','reminder','held',Date.UTC(2026,10,28),'SPY');row('d','reminder','held',now-200,'ADA');
 const api={prepare(sql){return {bind(...args){const st=db.prepare(sql);return{all:async()=>({results:st.all(...args)}),first:async()=>st.get(...args),run:async()=>st.run(...args)}}}}};
 const messages=[],clock={value:now};
 const run=()=>processDueNotices({db:api,now:()=>clock.value,send:async(...args)=>{messages.push(args);if(args[3]==='demo-notice-b:result'&&messages.filter(x=>x[3]===args[3]).length===1)throw Error('temporary');}},5);
 assert.deepEqual(await run(),{configured:true,accepted:2,retry:1});
 assert.equal(messages.length,3);assert.ok(messages.every(m=>m[0]===email));assert.match(messages[0][2],/not returned/);assert.match(messages[1][2],/returned to your account/);assert.match(messages[2][2],/held/);
 assert.match(messages[0][2],/daily close at .* UTC/);
 assert.match(messages[1][2],/2026-11-25 trading session/);assert.match(messages[1][2],/verification cutoff is 2026-11-26 00:00 UTC/);assert.match(messages[1][2],/JPY 110/);
 assert.match(messages[2][2],/2026-11-27 trading session/);assert.match(messages[2][2],/verification cutoff is 2026-11-28 00:00 UTC/);
 assert.deepEqual(await run(),{configured:true,accepted:0,retry:0});
 clock.value+=60000;assert.deepEqual(await run(),{configured:true,accepted:1,retry:0});assert.equal(messages[1][3],messages[3][3]);
 assert.equal(db.prepare("SELECT count(*) n FROM demo_forecasts WHERE status='held'").get().n,2);
 assert.equal(db.prepare("SELECT count(*) n FROM demo_mail WHERE sent_at IS NOT NULL").get().n,3);
});
