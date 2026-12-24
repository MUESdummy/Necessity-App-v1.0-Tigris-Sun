import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gzipSync} from 'node:zlib';
import {sha256} from '../../lib/core/analysis.ts';
import {project,digest,hash,historical} from './panels.mjs';
import {loadLedger} from './run.mjs';

function folder(t) {
    const base=mkdtempSync(join(tmpdir(),'ledger-test-'));
    t.after(()=>rmSync(base,{recursive:true,force:true}));
    mkdirSync(join(base,'ledger'));
    return base;
}
const scoringCode=hash(['outcomes.mjs','prospective.mjs','../../lib/core/forecast-outcome.ts',
    '../../lib/core/forecast-markets.ts','../../lib/core/listing-sessions.ts','../../lib/core/listing-closures.json',
    '../../lib/core/us-sessions.ts','../../lib/core/trial.ts','../../lib/server/response-size.ts']
    .map(name=>[name,digest(readFileSync(new URL(name,import.meta.url)))]));
// Empty blocks are a structural test only. No generated observations enter the experiment.
function block(base,seq,parent,runs) {
    const asOf=1700000000000+seq, key=asOf+'-012345abcdef';
    const item={version:1,key,asOf,parent,records:[],added:[],scoringCode};
    const file=join(base,'ledger',key+'.json.gz');
    const body=gzipSync(JSON.stringify(item));
    writeFileSync(file,body);
    const tip={key,runs,ledgerSha256:digest(body)};
    writeFileSync(join(base,'latest.json'),JSON.stringify(tip));
    return {file,tip,item};
}

test('replay to an earlier date remains possible and loss of either end fails closed',t=>{
    const base=folder(t);
    const a=block(base,1,null,1);
    const b=block(base,2,a.tip.ledgerSha256,2);
    assert.equal(loadLedger(base).entries.length,2);
    assert.equal(loadLedger(base,a.tip.key).entries.length,1);
    rmSync(b.file);
    assert.throws(()=>loadLedger(base),/truncated/);
    block(base,2,a.tip.ledgerSha256,2);
    rmSync(a.file);
    assert.throws(()=>loadLedger(base),/chronology/);
});
test('refuse silent changes to the scoring contract, entry order and tip',t=>{
    const base=folder(t);
    const {file,item}=block(base,1,null,1);
    const change=fields=>writeFileSync(file,gzipSync(JSON.stringify({...item,...fields})));
    change({scoringCode:digest('changed')});
    assert.throws(()=>loadLedger(base),/Scoring code/);
    change({parent:'bad'});
    assert.throws(()=>loadLedger(base),/chronology/);
    change({asOf:item.asOf+1});
    assert.throws(()=>loadLedger(base),/chronology/);
    change({revision:'modified'});
    assert.throws(()=>loadLedger(base),/truncated/);
});
test('the original public receipt must hash correctly before projection strips request details',async()=>{
    const raw={research:{records:[]},historyRequests:[],sources:[{id:'test',requestUrl:'excluded'}],
        backtest:{cases:[]}};
    const receipt={...raw,evidenceHash:await sha256(raw)};
    const panel=await project({receipt,rows:[]});
    assert.ok(!Object.hasOwn(panel.receipt,'research'));
    assert.ok(!Object.hasOwn(panel.receipt,'historyRequests'));
    assert.ok(!Object.hasOwn(panel.receipt.sources[0],'requestUrl'));
    await assert.rejects(project({receipt:{...receipt,days:12},rows:[]}),/hash/);
});
test('empty evidence has no imputed performance or eligibility',()=>{
    const report=historical([]);
    assert.equal(report.eligibleCore,0);
    assert.deepEqual(report.all,{});
    assert.deepEqual(report.byField,{crypto:{},etfs:{},equities:{}});
});
