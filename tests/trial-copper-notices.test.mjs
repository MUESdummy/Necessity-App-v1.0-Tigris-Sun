import test from 'node:test';
import assert from 'node:assert/strict';
import {context} from '../scripts/qa/isolated-runtime.mjs';
import { COPPER_TRIAL_POLICY } from '../lib/core/copper-funding.ts';
import {DAY} from '../lib/core/trial.ts';
import {researchReadyMailSQL, reminderSQL, resultMailSQL} from '../lib/server/demo-sql.ts';
import {releaseMailSQL} from '../lib/server/job-notices.ts';
import {processDueNotices} from '../lib/server/demo-notice-processor.ts';
const {noticePreferences, setNoticePreference}=await import('../lib/server/notice-preferences.ts');

const {env:{DB}}=await import('cloudflare:workers');
const run=(sql,...args)=>DB.prepare(sql).bind(...args).run();

test('trial notices distinguish verified hits, misses and unissued releases, and obey each consent choice',async()=>{
    const start=Date.UTC(2027,4,1), now=start+8*DAY, closing=start+12*DAY;
    const cases=['hit','miss','ready','release','weekly','wallet','no-consent','revoked-ready','revoked-result'];
    for(const id of cases){
        const delivery=id==='wallet'?'wallet':'email', job='trial-'+id;
        run("INSERT INTO accounts VALUES(?,0,'test',?)",id,start);
        run("INSERT INTO demo_accounts VALUES(?,?,'test',?)",id,id,start);
        const ready=['ready','revoked-ready','wallet'].includes(id);
        const result=['hit','miss','wallet','revoked-result'].includes(id);
        run('INSERT INTO copper_mail_preferences(user_id,ready,refund,result,weekly,weekly_since) VALUES(?,?,?,?,?,?)',
            id,+ready,+(id==='release'),+result,+(id==='weekly'),start);
        run("INSERT INTO demo_forecasts(id,user_id,instrument,matures_at,confirmed_at,policy,payload) VALUES(?,?,'ETH',?,?,?,?)",
            job,id,result||id==='no-consent'?now:closing,start,COPPER_TRIAL_POLICY+'/'+delivery,JSON.stringify({issuedAt:start,estimate:100}));
        run(`INSERT INTO demo_research_jobs(id,user_id,instrument,delivery,reference_at,matures_at,started_at,state)
            VALUES(?,?,'ETH',?,?,?,?,'ready')`,job,id,delivery,start,closing,start);
        run(researchReadyMailSQL,job);
        run(reminderSQL,job,id);
        assert.equal((await noticePreferences(id)).hasLegacy,false);
        if(['hit','miss','wallet','no-consent','revoked-result'].includes(id)){
            run("UPDATE demo_forecasts SET status='consumed',observed=?,source_url='https://example.invalid/close',settled_at=? WHERE id=?",id==='hit'?'100':'50',now,job);
            run(resultMailSQL,job);
        }else if(id==='release'){
            run("UPDATE demo_research_jobs SET state='released',released_at=?,progress=? WHERE id=?",now,JSON.stringify({funding:'trial'}),job);
            run(releaseMailSQL,job);
            run('DELETE FROM demo_forecasts WHERE id=?',job);
        }
    }
    for(const kind of ['ready','result']){
        const id='revoked-'+kind;
        await context.run({mail:true},async()=>{
            await setNoticePreference(id,kind,false);
            await setNoticePreference(id,kind,true);
        });
    }
    assert.equal(DB.prepare("SELECT COUNT(*) n FROM demo_mail WHERE kind='reminder'").first().n,0);
    const received=new Map();
    const dispatch=()=>processDueNotices({db:DB,now:()=>now,recipient:async id=>id+'@example.invalid',
        send:async(to,subject,body)=>{received.set(to.split('@')[0],{subject,body});}},50);
    assert.deepEqual(await dispatch(),{configured:true,accepted:5,retry:0});
    assert.deepEqual([...received.keys()].sort(),['hit','miss','ready','release','weekly']);
    assert.match(received.get('hit').body,/met the 70% threshold/);
    assert.match(received.get('miss').body,/fell below 70%/);
    for(const id of ['hit','miss'])assert.match(received.get(id).body,/trial copper.*used after either outcome/);
    assert.match(received.get('ready').body,/trial copper/i);
    assert.match(received.get('release').body,/trial copper is available to try again/i);
    assert.match(received.get('weekly').body,/one-time trial copper/);
    assert.equal((await dispatch()).accepted,0);
});
