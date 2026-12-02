// Exercise the production reservation and settlement statements through
// independent connections to one disposable SQLite WAL database.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { COPPER_RESEARCH_POLICY } from '../lib/core/demo-policy.ts';
import { COPPER_TRIAL_POLICY } from '../lib/core/copper-funding.ts';
import { copperConfidence } from '../lib/core/copper-confidence.ts';
import { issueSQL, settleSQL } from '../lib/server/demo-sql.ts';

const owner='simulated-verified-account',policy=COPPER_RESEARCH_POLICY;
const issuedAt=1000,maturity=2000;
const rollingOrigins={count:200,jointHits:180};
const quoteEvidence=JSON.stringify({authorization:{method:'copper-confidence-v1',jointHits:18,
    confidenceScore:copperConfidence(18,20,rollingOrigins).confidenceScore},
    receipt:{days:15,backtest:{ent:{count:20},cases:Array(20).fill({}),rollingOrigins}}});
const fixtures=['BTC','ETH','DOGE'];

if(!isMainThread){
    const {path,action,id,status,at=issuedAt,quotePolicy=policy}=workerData;
    const db=new DatabaseSync(path);
    db.exec('PRAGMA busy_timeout=10000; PRAGMA foreign_keys=ON');
    parentPort.once('message',()=>{
        try{
            db.exec('BEGIN IMMEDIATE');
            const changes=action==='reserve' ?
                db.prepare(issueSQL).run(at,'wallet',owner,id,quotePolicy,at,at).changes :
                db.prepare(settleSQL).run(status,'100','https://example.invalid/test-observation',maturity,id,maturity).changes;
            db.exec('COMMIT');
            parentPort.postMessage({id,changes});
        }finally{db.close();}
    });
    parentPort.postMessage('ready');
}else{
    async function compete(path,requests){
        const workers=requests.map(request=>new Worker(new URL(import.meta.url),{workerData:{path,...request}}));
        try{
            await Promise.all(workers.map(async worker=>assert.deepEqual(await once(worker,'message'),['ready'])));
            const responses=workers.map(worker=>once(worker,'message'));
            for(const worker of workers)worker.postMessage('begin');
            return (await Promise.all(responses)).map(([response])=>response);
        }finally{await Promise.all(workers.map(worker=>worker.terminate()));}
    }

    test('three independent writers can hold only two copper and overlapping settlements change each receipt once',async()=>{
        const dir=mkdtempSync(join(tmpdir(),'necessity-wallet-')),path=join(dir,'isolated.sqlite');
        const db=new DatabaseSync(path);
        try{
            db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON');
            const migrations=new URL('../drizzle/',import.meta.url);
            for(const file of readdirSync(migrations).filter(name=>name.endsWith('.sql')).sort()){
                db.exec(readFileSync(new URL(file,migrations),'utf8'));
            }
            db.prepare('INSERT INTO accounts(user_id,trial_copper,accepted_version,created_at) VALUES (?,0,?,?)').run(owner,policy,1);
            db.prepare('INSERT INTO demo_accounts(user_id,email,policy,created_at) VALUES (?,?,?,?)').run(owner,'concurrent@example.invalid',policy,1);
            const holds=fixtures.map(instrument=>({action:'reserve',id:crypto.randomUUID(),instrument}));
            // Each browser already has its own valid quote when the race starts.
            for(const {id,instrument} of holds){
                db.prepare(`INSERT INTO demo_pending_quotes(user_id,id,instrument,matures_at,expires_at,eligible,policy,payload)
                    VALUES (?,?,?,?,?,1,?,?)`).run(owner,id,instrument,maturity,issuedAt+100,policy,quoteEvidence);
            }
            const responses=await compete(path,holds);
            assert.deepEqual(responses.map(r=>r.changes).sort(),[0,1,1]);
            const issued=responses.filter(r=>r.changes===1).map(r=>holds.find(h=>h.id===r.id));
            const reruns=await compete(path,[issued[0],issued[0],issued[1]]);
            assert.deepEqual(reruns.map(r=>r.changes),[0,0,0]);
            const accountState=()=>db.prepare('SELECT status,count(*) AS n FROM demo_forecasts WHERE user_id=? GROUP BY status ORDER BY status').all(owner).map(r=>[r.status,r.n]);
            assert.deepEqual(accountState(),[['held',2]]);
            const settlements=issued.map((r,i)=>({action:'settle',id:r.id,status:i===0?'consumed':'refunded'}));
            const outcomes=await compete(path,[...settlements,...settlements]);
            for(const {id} of settlements){
                assert.deepEqual(outcomes.filter(o=>o.id===id).map(o=>o.changes).sort(),[0,1]);
            }
            const repeated=await compete(path,settlements.map(s=>({...s,status:s.status==='consumed'?'refunded':'consumed'})));
            assert.deepEqual(repeated.map(r=>r.changes),[0,0]);
            assert.deepEqual(accountState(),[['consumed',1],['refunded',1]]);
            const newId=crypto.randomUUID(),nextIssue=maturity+1;
            db.prepare(`INSERT INTO demo_pending_quotes(user_id,id,instrument,matures_at,expires_at,eligible,policy,payload)
                VALUES (?,?,?,?,?,1,?,?)`).run(owner,newId,'BTC',nextIssue+1000,nextIssue+100,policy,quoteEvidence);
            assert.equal((await compete(path,[{action:'reserve',id:newId,at:nextIssue}]))[0].changes,1);
            assert.deepEqual(accountState(),[['consumed',1],['held',1],['refunded',1]]);
            // The two regular tokens are committed. Two trial confirmations still
            // compete for exactly one separate grant across independent writers.
            const trials=['ADA','SOL'].map(instrument=>({action:'reserve',id:crypto.randomUUID(),instrument,quotePolicy:COPPER_TRIAL_POLICY}));
            for(const {id,instrument} of trials)db.prepare(`INSERT INTO demo_pending_quotes(user_id,id,instrument,matures_at,expires_at,eligible,policy,payload)
                VALUES (?,?,?,?,?,1,?,?)`).run(owner,id,instrument,maturity,issuedAt+100,COPPER_TRIAL_POLICY,quoteEvidence);
            const trialResponses=await compete(path,trials);
            assert.deepEqual(trialResponses.map(r=>r.changes).sort(),[0,1]);
            const used=trialResponses.find(r=>r.changes===1);
            assert.equal((await compete(path,[{action:'settle',id:used.id,status:'refunded'}]))[0].changes,1);
            assert.equal(db.prepare('SELECT status FROM demo_forecasts WHERE id=?').get(used.id).status,'consumed');
            assert.deepEqual((await compete(path,trials)).map(r=>r.changes),[0,0]);
        }finally{db.close();rmSync(dir,{recursive:true,force:true});}
    });
}
