// Sensitivity to data availability. First verify both runs using their own checkouts.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {checkedMarketFeed} from '../../../lib/core/market-monitoring.ts';
import {check,hash,digest} from '../panels.mjs';

const local=fileURLToPath(new URL('.',import.meta.url));
const [base,key]=process.argv.slice(2);
check(base && /^\d{13}-[a-f0-9]{12}$/.test(key),'Supply the data checkout and dated run key');
const folder=join(base,'runs',key);
const report=JSON.parse(readFileSync(join(local,'review.json')));
const remote=JSON.parse(readFileSync(join(folder,'review.json')));
const readBlock=path=>JSON.parse(gunzipSync(readFileSync(path)));
const block=readBlock(join(base,'ledger',key+'.json.gz'));
const raw=readFileSync(join(folder,'inputs.json.gz'));
const newTrials=readFileSync(join(folder,'trials.json.gz'));
const oldTrials=readFileSync(join(local,'trials.json.gz'));
check(digest(raw)===block.inputsSha256 && digest(newTrials)===block.trialsSha256 &&
    digest(oldTrials)===report.bytes['trials.json.gz'] && block.key===key &&
    block.protocol===report.protocol && remote.protocol===report.protocol,'Unmatched experiment');
const {status,panels,signals}=JSON.parse(gunzipSync(raw));
check(hash(signals)===report.signalHash && status.sha256===remote.marketFeedSha256,
    'Different signal inputs or market feed');
const first=await checkedMarketFeed(JSON.parse(readFileSync(join(local,'market-status.json'))),report.asOf);
const second=await checkedMarketFeed(status,remote.asOf);
check(first.checkedAt===Date.parse(report.checkedAt) && first.financeCodeHash===second.financeCodeHash &&
    hash(Object.keys(first.markets).sort())===hash(Object.keys(second.markets).sort()),'Market universe changed');
const oldPanels={};
for(const name of Object.keys(report.bytes).filter(x=>/^panels-\d\d\.json\.gz$/.test(x))) {
    Object.assign(oldPanels,readBlock(join(local,name)));
}
check(hash({status:JSON.parse(readFileSync(join(local,'market-status.json'))),panels:oldPanels,signals})===report.inputHash,
    'Pilot projection changed');
function index(feed,bytes,inputs) {
    const ids=Object.keys(feed.markets).filter(k=>feed.markets[k].status==='measured');
    const trials=JSON.parse(gunzipSync(bytes));
    check(ids.length===trials.length,'Trial count changed');
    return new Map(ids.map((id,i)=>{
        const m=feed.markets[id].lastMeasured;
        const trial=trials[i];
        check(m.receiptHash===inputs[id].receipt.evidenceHash && m.cases===trial.origins.length &&
            m.observation.referencePrice===trial.models.noChange.estimate,'Forecast identity mismatch');
        return [id,{m,trial,rows:inputs[id].rows}];
    }));
}
const a=index(first,oldTrials,oldPanels), b=index(second,newTrials,panels);
const common=[...a.keys()].filter(k=>b.has(k));
const sameTape=common.filter(k=>a.get(k).m.tapeHash===b.get(k).m.tapeHash);
const samePanel=sameTape.filter(k=>hash(a.get(k).rows)===hash(b.get(k).rows));
const changes=common.filter(k=>!sameTape.includes(k)).map(k=>{
    const describe=({m})=>({venue:m.observation.venue,cases:m.cases});
    return {instrument:k,pilot:describe(a.get(k)),scheduled:describe(b.get(k))};
});
function summary(ids,data) {
    const all=ids.map(k=>data.get(k).trial.history);
    const stats={};
    for(const method of ['ent','add_all','linear_all','standard','noChange']){
        const rows=all.map(r=>r[method]);
        if(!rows.length || rows.some(x=>!x)) {stats[method]=null;continue;}
        const avg=f=>rows.reduce((n,r)=>n+f(r),0)/rows.length;
        stats[method]={mape:avg(x=>x.mape),jointPct:100*avg(x=>x.jointHits/x.count),
            widthPct:100*avg(x=>x.width),intervalLossPct:100*avg(x=>x.intervalLoss)};
    }
    return {markets:ids.length,stats};
}
for(const k of samePanel) check(hash(a.get(k).trial)===hash(b.get(k).trial),'Identical inputs yielded different results for '+k);
const measure=ids=>({pilot:summary(ids,a),scheduled:summary(ids,b)});
console.log(JSON.stringify({
    purpose:'Post hoc source sensitivity only. No additional prospective cases.',
    pilot:report.marketFeedSha256,scheduled:remote.marketFeedSha256,key,
    pilotOnly:[...a.keys()].filter(k=>!b.has(k)),scheduledOnly:[...b.keys()].filter(k=>!a.has(k)),
    changes,all:{pilot:summary([...a.keys()],a),scheduled:summary([...b.keys()],b)},
    common:measure(common),sameTape:measure(sameTape),samePanel:measure(samePanel)
},null,2));
