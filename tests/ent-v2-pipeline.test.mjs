import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { createLanes, expand, forecast, hash } from '../scripts/ent-v2/engine.mjs';
import { scoreControls } from '../scripts/ent-v2/extra-controls.mjs';
import { scoreForward } from '../scripts/ent-v2/score-forward.mjs';

const dir = 'examples/research/ent-v2-2026-12-12';
const frozen = 'e2faf95127fc03bc5296013b7c7e25bebf225c57f4c366b99cc3b1137e2accfb';
const extra = 'fcd27784ca33c7b7328df4f5951cc473c0c150f45e4bc2c771baeda54987a7aa';
const raw = f=>readFileSync(dir+'/'+f);
const families=['crypto-use','rates'];
const tape=Array.from({length:220},(_,i)=>[Date.UTC(2025,0,i+1),0,90+Math.sin(i/3),.05,
    Math.sin(i/8),Math.cos(i/13),Math.cos(i),Math.sin(i/16),Math.sin(i/4)]);

test('the calendar and all parallel lanes fail closed on gaps, corruption and future rows',async()=>{
    assert.throws(()=>expand(tape.filter((_,i)=>i!==10),families,'BTC'),/calendar gap/);
    assert.throws(()=>expand([[Date.UTC(2026,0,5),0,100,.1,1,1,0,1,0]],families,'AAPL'));
    const rows=expand(tape,families,'BTC'), at=rows.at(-1).at;
    const lanes=createLanes();
    try {
        await assert.rejects(forecast(lanes,rows,families,rows.at(-2).at),/Prefix/);
        const a=await forecast(lanes,rows,families,at);
        assert.deepEqual(a,await forecast(lanes,rows,families,at));
        const series=tape.map(r=>r[7]);
        const b=await forecast(lanes,rows,families,at,0,series);
        assert.equal(b.inputs.substitute.price,a.prices.dynamics);
        assert.deepEqual(a.prices,b.prices);
        series[0]=null;
        const missing=await forecast(lanes,rows,families,at,0,series);
        assert.equal(missing.inputs.substitute,null);
        assert(missing.disagreements.includes('missing-direct-history'));
        series[0]=Infinity;
        await assert.rejects(forecast(lanes,rows,families,at,0,series));
        await assert.rejects(forecast(lanes,rows,families,at),/healthy/);
    } finally {await lanes.close();}
});

// Research examples are distributed through GitHub and excluded from the Site zip.
const archiveTest = (name, fn)=>test(name,{skip:!existsSync(dir)&&!process.env.GITHUB_ACTIONS},fn);
archiveTest('frozen candidates and separately dated controls have identical venue and target contracts',async()=>{
    const main=raw('forecasts.json'), supplementary=raw('extra-controls.json');
    const empty={observations:[]}, now=Date.parse('2026-12-12T12:00Z');
    const scored=await scoreForward(main,frozen,empty,now);
    assert.equal(scored.complete,false);
    assert.equal(scored.pending.length,35);
    assert(scored.pending.every(r=>!r.due && r.sourceUrls.length===0));
    const paired=await scoreControls(main,supplementary,extra,empty,now);
    assert.equal(paired.pending.length,35);
    const bad=JSON.parse(supplementary);
    bad.controls.reverse();
    const wrong=Buffer.from(JSON.stringify(bad));
    await assert.rejects(scoreControls(main,wrong,hash(wrong),empty,now));
    const mature=await scoreForward(main,frozen,empty,Date.parse('2027-01-08T12:00Z'));
    assert(mature.pending.every(r=>r.due&&r.sourceUrls.length>0));
    assert(!mature.complete && !('mapePercent' in mature));
});
archiveTest('independent offline audit on all rows, exclusions and frozen model scores',()=>{
    const result=spawnSync('python3',['scripts/ent-v2/audit.py',dir],{encoding:'utf8'});
    assert.equal(result.status,0,result.stderr);
    const audit=JSON.parse(result.stdout);
    assert.equal(audit.origins,696);
    assert.equal(audit.markets,35);
    assert.equal(audit.attain,13);
    assert.equal(hash(raw('analog-controls.json')),'6cff851a167e30d5e2ac6de044c11907b339eef90e3febbab6f894dc2d7bf28b');
    const replay=spawnSync('python3',['scripts/ent-v2/robustness.py',dir+'/cases.csv'],{encoding:'utf8'});
    assert.equal(replay.status,0,replay.stderr);
    const metrics=JSON.parse(replay.stdout),saved=JSON.parse(raw('robustness.json'));
    for (const k of ['all','crypto','equities','etfs']){
        const r=metrics[k];
        assert.equal(r.wins,saved[k].wins);
        assert.deepEqual(r.attainmentsByOrigin,saved[k].attainmentsByOrigin);
        assert.deepEqual(r.zeroAnalogFrequency,saved[k].zeroAnalogFrequency);
        assert.equal(r.targetsThrough20261112.windows,saved[k].targetsThrough20261112.windows);
        for(const field of ['unchanged','analog','improvement'])
            assert(Math.abs(r.targetsThrough20261112[field]-saved[k].targetsThrough20261112[field])<1e-10);
        const split=r.calendarSplit;
        assert.equal(split.date,saved[k].calendarSplit.date);
        assert.equal(split.targetsBefore.windows + split.originsFrom.windows + split.straddlingWindowsExcluded,r.windows);
        for(const part of ['targetsBefore','originsFrom']){
            const group=split[part], published=saved[k].calendarSplit[part];
            assert.equal(group.windows,published.windows);
            assert(Math.abs(group.unchanged-group.analog-group.improvement)<1e-10);
            for(const field of ['unchanged','analog','improvement']) assert(Math.abs(group[field]-published[field])<1e-10);
        }
        assert(Math.abs(r.improvement-saved[k].improvement)<1e-10);
        for(const [m,b] of Object.entries(r.removeWindowsTouchingMonth)){
            const a=saved[k].removeWindowsTouchingMonth[m];
            assert.equal(b.windows,a.windows);
            assert(Math.abs(b.improvement-a.improvement)<1e-10);
        }
    }
});
