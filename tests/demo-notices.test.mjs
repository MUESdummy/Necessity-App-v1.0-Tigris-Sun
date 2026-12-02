import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync,readFileSync } from 'node:fs';
import { processDueNotices } from '../lib/server/demo-notice-processor.ts';
import { researchReadyMailSQL } from '../lib/server/demo-sql.ts';
import { PREVIOUS_COPPER_RESEARCH_POLICY as COPPER_RESEARCH_POLICY, researchEvidenceGate } from '../lib/core/demo-policy.ts';
import { copperSettlementReason } from '../lib/core/copper-funding.ts';

function noticeDatabase(db) {
 function prepare(sql,args=[]) {
  const query=db.prepare(sql);
  return {bind:(...values)=>prepare(sql,values),first:()=>query.get(...args),
   all:()=>({results:query.all(...args)}),run:()=>query.run(...args)};
 }
 return {prepare,batch(statements) {
  db.exec('BEGIN');
  try {
   const results=statements.map(statement=>statement.all());
   db.exec('COMMIT');
   return results;
  }catch(error){db.exec('ROLLBACK');throw error;}
 }};
}

test('research eligibility counts past outcomes meeting both settlement conditions together',()=>{
 const tight={estimate:100,lower:99,upper:101};
 const wide={estimate:100,lower:80,upper:120};
 const both={ent:tight,actual:101},rangeOnly={ent:wide,actual:118},toleranceOnly={ent:tight,actual:108};
 const cases=[...Array(4).fill(both),...Array(3).fill(rangeOnly),...Array(3).fill(toleranceOnly)];
 const marginalPass=researchEvidenceGate({ent:{count:10,rangeHits:7,toleranceHits:7},cases});
 assert.equal(marginalPass.rangeCoverage,70);
 assert.equal(marginalPass.toleranceCoverage,70);
 assert.equal(marginalPass.jointHits,4);
 assert.equal(marginalPass.jointCoverage,40);
 assert.equal(marginalPass.eligible,false);
 const matching=[...Array(7).fill(both),...Array(3).fill({ent:tight,actual:150})];
 assert.equal(researchEvidenceGate({ent:{count:10,rangeHits:7,toleranceHits:7},cases:matching}).eligible,true);
 assert.throws(()=>researchEvidenceGate({ent:{count:10,rangeHits:8,toleranceHits:7},cases}),/disagree/);
 assert.throws(()=>researchEvidenceGate({ent:{count:11,rangeHits:7,toleranceHits:7},cases}),/incomplete/);
});

test('confidence uses hundreds of dated starts and disjoint outcomes at full precision',()=>{
 const day=86_400_000;
 const rows=Array.from({length:20},(_,i)=>({at:(i+1)*15*day,resolvesAt:(i+2)*15*day,
    actual:i<18?100:140,ent:{estimate:100,lower:90,upper:110}}));
 const input={cases:rows,ent:{count:20,rangeHits:18,toleranceHits:18},
    rollingOrigins:{count:200,jointHits:141,firstOrigin:day,lastOrigin:200*day}};
 const run=(patch={})=>researchEvidenceGate({...input,...patch},true);
 const passed=run();
 assert.equal(passed.eligible,true);
 assert.ok(Math.abs(passed.confidenceScore-73.834)<0.02);
 assert.equal(run({rollingOrigins:{...input.rollingOrigins,jointHits:140}}).eligible,false);
 for(const invalid of [undefined,{...input.rollingOrigins,count:199},{...input.rollingOrigins,jointHits:201},
     {...input.rollingOrigins,lastOrigin:day}]){
    const gate=run({rollingOrigins:invalid});assert.equal(gate.eligible,false);assert.equal(gate.confidenceScore,null);
 }
 const weaker={...rows[17],actual:140};
 const low=run({ent:{count:20,rangeHits:17,toleranceHits:17},cases:rows.with(17,weaker)});
 assert.equal(low.eligible,false);assert.ok(low.confidenceScore<70);
 const overlap={...rows[1],at:rows[0].resolvesAt-1};
 assert.throws(()=>run({cases:rows.with(1,overlap)}),/overlapping/);
});

test('one close is checked against its frozen terms with inclusive endpoints',()=>{
 const legacy='demo-copper-single-v3/wallet', policy=COPPER_RESEARCH_POLICY+'/email';
 const tight={lower:96,upper:104,estimate:100}, wide={lower:80,upper:120,estimate:100};
 assert.equal(copperSettlementReason(policy,tight,96),'met_terms');
 assert.equal(copperSettlementReason(policy,tight,104),'met_terms');
 assert.equal(copperSettlementReason(policy,tight,104.01),'outside_range');
 assert.equal(copperSettlementReason(legacy,tight,104.01),'met_terms');
 assert.equal(copperSettlementReason(policy,wide,112),'met_terms');
 assert.equal(copperSettlementReason(policy,wide,112.00001),'outside_tolerance');
 assert.equal(copperSettlementReason(policy,tight,112.00001),'outside_both');
 assert.throws(()=>copperSettlementReason(policy,{...tight,lower:101},100));
});

test('outbox uses only enrolled email, skips stale reminders, retries on failure without touching credits',async()=>{
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');
 for(const file of readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())db.exec(readFileSync('drizzle/'+file,'utf8'));
 const now=Date.UTC(2026,10,27,14),email='test@example.invalid';
 db.prepare('INSERT INTO accounts(user_id,trial_copper,accepted_version,created_at) VALUES(?,0,?,?)').run('u','policy',now);
 db.prepare('INSERT INTO demo_accounts(user_id,email,policy,created_at) VALUES(?,?,?,?)').run('u',email,'policy',now);
 function row(id,kind,state,stamp,market) {
  db.prepare("INSERT INTO demo_forecasts(id,user_id,instrument,matures_at,confirmed_at,policy,payload,status,observed,settled_at,source_url) VALUES(?,'u',?,?,0,'demo-copper-2026-11-27','{}',?,?,?,?)").run(id,market,stamp,state,state==='held'?null:'110',state==='held'?null:now,state==='held'?null:'https://example.invalid/close');
  db.prepare('INSERT INTO demo_mail(id,forecast_id,kind,created_at,available_at) VALUES(?,?,?,0,0)').run(id+':'+kind,id,kind);
 }
 row('a','result','consumed',now-100,'BTC');row('b','result','refunded',Date.UTC(2026,10,26),'1306.T');row('c','reminder','held',Date.UTC(2026,10,28),'SPY');row('d','reminder','held',now-200,'ADA');
 const api=noticeDatabase(db);
 const messages=[],clock={value:now};
 const run=()=>processDueNotices({db:api,recipient:async()=>email,now:()=>clock.value,send:async(...args)=>{messages.push(args);if(args[3]==='demo-notice-b:result'&&messages.filter(x=>x[3]===args[3]).length===1)throw Error('temporary');}},5);
 const outcomes=await Promise.all([run(),run()]);
 assert.equal(outcomes.reduce((n,v)=>n+v.accepted,0),1);
 assert.equal(messages.length,1);assert.match(messages[0][2],/daily close at .* UTC/);
 clock.value=now+86400000-1;assert.equal((await run()).accepted,0);
 clock.value++;assert.equal((await run()).retry,1);
 assert.match(messages[1][2],/returned to your account/);
 assert.match(messages[1][2],/2026-11-25 trading session/);assert.match(messages[1][2],/JPY 110/);
 clock.value+=59_999;assert.equal((await run()).accepted,0);
 clock.value++;assert.equal((await run()).accepted,1);
 assert.equal(messages[1][3],messages[2][3]);
 assert.equal(db.prepare("SELECT count(*) n FROM demo_forecasts WHERE status='held'").get().n,2);
 assert.equal(db.prepare('SELECT count(*) n FROM demo_mail WHERE sent_at IS NOT NULL').get().n,2);
 db.close();
});

test('ready notifications are idempotent, opt-in, dated, and require a completed research job',async()=>{
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');
 for(const file of readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())db.exec(readFileSync('drizzle/'+file,'utf8'));
 const now=Date.UTC(2026,10,27);
 db.prepare("INSERT INTO accounts VALUES('u',0,'v',0)").run();
 db.prepare("INSERT INTO demo_accounts VALUES('u','consented@example.invalid','v',0)").run();
 for(const [id,delivery,state] of [['ready','email','ready'],['unfinished','email','researching'],['private','wallet','ready']]) {
  const at=now+4*86400000;
  db.prepare("INSERT INTO demo_forecasts(id,user_id,instrument,matures_at,confirmed_at,policy,payload) VALUES(?,'u',?,?,0,?,?)").run(id,id==='ready'?'SPY':id==='private'?'BTC':'ETH',at,COPPER_RESEARCH_POLICY+'/'+delivery,JSON.stringify({issuedAt:now}));
  db.prepare("INSERT INTO demo_research_jobs(id,user_id,instrument,delivery,reference_at,matures_at,started_at,state) VALUES(?,'u','test-fixture',?,0,?,0,?)").run(id,delivery,at,state);
  db.prepare(researchReadyMailSQL).run(id);
  assert.equal(db.prepare(researchReadyMailSQL).run(id).changes,0);
 }
 assert.deepEqual(db.prepare('SELECT id,available_at FROM demo_research_mail').all().map(x=>[x.id,x.available_at]),[['ready:ready',now]]);
 const api=noticeDatabase(db);
 // The oldest item is sent first across both outboxes. A transient error on
 // ready delivery leaves the account receipt intact and retries the same message.
 db.prepare("INSERT INTO demo_mail(id,forecast_id,kind,created_at,available_at) VALUES('ready:reminder','ready','reminder',0,?)").run(now-1);
 const messages=[];let clock=now;
 const preview=()=>processDueNotices({db:api,recipient:async()=>'consented@example.invalid',now:()=>clock,send:async(...args)=>{
  messages.push(args);if(messages.length===2)throw Error('provider busy');
 }},1);
 assert.equal((await preview()).accepted,1);
 assert.match(messages[0][1],/reminder/);
 // A receipt accepted before this release also gates a different outbox.
 db.prepare("DELETE FROM request_limits WHERE key='forecast-email:u'").run();
 clock+=86400000-1;assert.equal((await preview()).accepted,0);assert.equal(messages.length,1);
 clock+=1;assert.equal((await preview()).retry,1);
 assert.equal((await preview()).accepted,0);
 clock+=60000;
 assert.equal((await preview()).accepted,1);
 assert.equal((await preview()).accepted,0);
 assert.match(messages[2][1],/forecast is ready/);
 assert.match(messages[2][2],/Sign in with the same email/);
 assert.equal(messages[1][3],messages[2][3]);
 db.close();
});
