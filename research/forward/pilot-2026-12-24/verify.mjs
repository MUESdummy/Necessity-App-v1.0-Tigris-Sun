// Offline, no publication and no outcome requests. Keep the pilot separate.
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {gunzipSync} from 'node:zlib';
import {checkedMarketFeed,currentObservation} from '../../../lib/core/market-monitoring.ts';
import {LISTED_MARKETS,VERIFIED_MARKETS} from '../../../lib/core/forecast-markets.ts';
import {check,hash,digest,freeze,historical} from '../panels.mjs';

const file=name=>readFileSync(new URL(name,import.meta.url));
const report=JSON.parse(file('review.json'));
const panels={};
for (const [name,expected] of Object.entries(report.bytes)) {
    check(/^(market-status\.json|trials\.json\.gz|panels-\d\d\.json\.gz)$/.test(name),'Invalid path');
    const bytes=file(name);
    check(digest(bytes)===expected,'Changed bytes in '+name);
    if(name.startsWith('panels-')) Object.assign(panels,JSON.parse(gunzipSync(bytes)));
}
const status=JSON.parse(file('market-status.json'));
const feed=await checkedMarketFeed(status,report.asOf);
const roster=[...Object.keys(LISTED_MARKETS),...VERIFIED_MARKETS];
check(status.sha256===report.marketFeedSha256 && !report.releaseAllowed &&
    hash(roster.sort())===hash(Object.keys(feed.markets).sort()),'Pilot roster changed');
const dir=mkdtempSync(join(tmpdir(),'pilot-replay-'));
let signals;
try {
    const output=join(dir,'signals.json');
    execFileSync('python3',['-B',fileURLToPath(new URL('../signals.py',import.meta.url)),output,
        '--daily','--as-of',report.checkedAt],{stdio:'pipe'});
    signals=JSON.parse(readFileSync(output));
} finally {rmSync(dir,{recursive:true,force:true});}
check(hash(signals)===report.signalHash && hash({status,panels,signals})===report.inputHash,
    'Failed to reproduce the original inputs');
const trials=JSON.parse(gunzipSync(file('trials.json.gz')));
const items=[], unavailable={};
for(const [id,row] of Object.entries(feed.markets)) {
    if(row.status==='unavailable') {
        unavailable[id]=row.reason;
        continue;
    }
    const panel=panels[id];
    check(currentObservation(id,feed,feed.checkedAt) && panel.receipt.instrument===id,'Missing observation');
    const result=freeze(panel,row.lastMeasured,signals.signals,report.protocol,feed.checkedAt);
    check(hash(result.trial)===hash(trials[items.length]),'Trial changed for '+id);
    items.push({panel,...result});
}
check(items.length===trials.length && items.length===Object.keys(panels).length &&
    hash(historical(items))===hash(report.history) && hash(unavailable)===hash(report.unavailable),
    'Aggregate results or missingness changed');
console.log('Offline pilot verified across',roster.length,'options and',items.length,'measured panels.');
