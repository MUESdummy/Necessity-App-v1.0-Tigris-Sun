// Node 24, no installation or Site credentials. Only resolve() can access a provider.
import {existsSync,mkdirSync,readFileSync,writeFileSync,rmSync,mkdtempSync,readdirSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {gzipSync,gunzipSync} from 'node:zlib';
import {checkedMarketFeed,currentObservation} from '../../lib/core/market-monitoring.ts';
import {LISTED_MARKETS,VERIFIED_MARKETS} from '../../lib/core/forecast-markets.ts';
import {check,hash,digest,project,freeze,historical} from './panels.mjs';
import {resolve,score} from './outcomes.mjs';
import {review} from './prospective.mjs';

const here=fileURLToPath(new URL('.',import.meta.url));
const day=ms=>new Date(ms).toISOString().slice(0,10);
const pack=data=>gzipSync(JSON.stringify(data),{level:6});
const unpack=data=>JSON.parse(gunzipSync(data,{maxOutputLength:128*1024*1024}));
const read=path=>JSON.parse(readFileSync(path));
const write=(path,bytes)=>{
    mkdirSync(dirname(path),{recursive:true});
    writeFileSync(path,bytes,{flag:'wx'});
};
const json=x=>JSON.stringify(x,null,2)+'\n';
const keyPattern=/^\d{13}-[0-9a-f]{12}$/;
const allSymbols=[...Object.keys(LISTED_MARKETS),...VERIFIED_MARKETS].sort();
// Do not silently apply a revised parser, calendar or loss function to old issues.
const scoringCode=hash(['outcomes.mjs','prospective.mjs','../../lib/core/forecast-outcome.ts',
    '../../lib/core/forecast-markets.ts','../../lib/core/listing-sessions.ts','../../lib/core/listing-closures.json',
    '../../lib/core/us-sessions.ts','../../lib/core/trial.ts','../../lib/server/response-size.ts']
    .map(name=>[name,digest(readFileSync(join(here,name)))]));

function protocol(finance) {
    const published=read(join(here,'../../public/validation/market-accuracy-2026-12-02.json'));
    const actual=createHash('sha256');
    for(const name of published.financeFiles) {
        actual.update(name+'\0').update(readFileSync(join(here,'../..',name))).update('\0');
    }
    check(finance===published.financeCodeHash && finance===actual.digest('hex'),'Unexpected finance code revision');
    const files=['PROTOCOL.md','signals.py','candidates.mjs','panels.mjs','outcomes.mjs','prospective.mjs',
        'run.mjs','../continuity/observed.py','../continuity/events.py','../../lib/core/market-monitoring.ts',
        '../../scripts/build-option-accuracy.mjs','../../scripts/refresh-market-status.mjs'];
    return hash({finance,code:files.map(name=>[name,digest(readFileSync(join(here,name)))])});
}

export function loadLedger(base,through) {
    const root=join(base,'ledger');
    const entries=[];
    let parent=null;
    if (existsSync(root)) for (const file of readdirSync(root).sort()) {
        const key=file.slice(0,-8);
        check(keyPattern.test(key) && file===key+'.json.gz','Invalid ledger filename');
        if (through && key>through) break;
        const bytes=readFileSync(join(root,file)), item=unpack(bytes);
        check(item.scoringCode===scoringCode,'Scoring code changed. Review compatibility before migrating the ledger.');
        check(item.version===1 && item.key===key && item.parent===parent &&
            item.asOf===Number(key.slice(0,13)) && item.asOf<=Date.now() &&
            item.records.every(r=>r.protocol===item.protocol && r.issuedAt<=item.asOf && r.maturesAt>item.asOf) &&
            item.added.every(o=>o.retrievedAt<=item.asOf),'Broken ledger chronology or digest chain');
        entries.push(item);
        parent=digest(bytes);
    }
    if (through) check(entries.at(-1)?.key===through,'Missing requested ledger entry');
    const records=entries.flatMap(x=>x.records), observations=entries.flatMap(x=>x.added);
    check(new Set(records.map(r=>r.id)).size===records.length,'Duplicate forecast IDs');
    if (!through && (entries.length || existsSync(join(base,'latest.json')))) {
        const tip=read(join(base,'latest.json'));
        check(tip.ledgerSha256===parent && tip.key===entries.at(-1)?.key && tip.runs===entries.length,
            'Prior ledger truncated or modified');
    }
    return {records,observations,entries,parent};
}

async function evaluateFeed(envelope,panels,signals,now) {
    const feed=await checkedMarketFeed(envelope,now);
    check(hash(Object.keys(feed.markets).sort())===hash(allSymbols),'Incomplete market roster');
    const id=protocol(feed.financeCodeHash);
    const measured=[],unavailable={};
    for(const [symbol,row] of Object.entries(feed.markets)){
        if(row.status==='unavailable'){
            unavailable[symbol]=row.reason;
            continue;
        }
        check(currentObservation(symbol,feed,feed.checkedAt) && panels[symbol]?.receipt.instrument===symbol,
            'Stale or missing input panel for '+symbol);
        const panel=panels[symbol];
        measured.push({panel,...freeze(panel,row.lastMeasured,signals,id,feed.checkedAt)});
    }
    check(measured.length && Object.keys(panels).length===measured.length,'Market panel count mismatch');
    return {protocol:id,records:measured.map(x=>x.record),trials:measured.map(x=>x.trial),
        history:historical(measured),unavailable};
}

// Never pool separate protocol versions. Duplicated origins keep only their first
// issue within a protocol, but every copy stays available for revision analysis.
async function outcomes(records,observations,asOf) {
    const cohorts={};
    const owners=new Map(records.map(x=>[x.id,x.protocol]));
    check(owners.size===records.length && observations.every(x=>owners.has(x.id)),'Orphan or duplicated receipt');
    for (const [id,rows] of Map.groupBy(records,x=>x.protocol)) {
        check(/^[a-f0-9]{64}$/.test(id),'Unknown protocol');
        const {results,...aggregate}=await score(rows,observations.filter(x=>owners.get(x.id)===id),asOf);
        cohorts[id]={...aggregate,review:review(results)};
    }
    return cohorts;
}

function sourceFiles(signals,date) {
    const files=['daily','events'].map(k=>'research/continuity/raw/'+k+'/'+date+'.json.gz');
    check(signals.edition.vintage===date && signals.horizon===15 && signals.signals.length===6 &&
        files.every(f=>signals.edition.files[f]),'Incomplete or stale signal edition');
    return files;
}

export async function capture(work,previous,dest,revision) {
    check(/^[a-f0-9]{40}$/.test(revision),'Missing source commit');
    const prior=loadLedger(previous);
    const status=read(join(work,'market-status.json'));
    const feed=await checkedMarketFeed(status,Date.now());
    const date=day(feed.checkedAt);
    check(date===day(Date.now()),'Cannot register a historical replay');
    const panels={};
    for (const [symbol,row] of Object.entries(feed.markets)) if (row.status==='measured') {
        panels[symbol]=await project(read(join(work,'panels',symbol+'.json')));
    }
    const signals=existsSync(join(work,'signals.json'))?read(join(work,'signals.json')):null;
    if (signals) {
        for (const name of sourceFiles(signals,date)) {
            const bytes=readFileSync(name);
            check(digest(bytes)===signals.edition.files[name],'Source digest changed after capture');
            write(join(dest,name),bytes);
        }
    } else check(existsSync(join(work,'outage')),'No signals or outage marker');
    const edition=await evaluateFeed(status,panels,signals?.signals??[],Date.now());
    const records=[...prior.records,...edition.records];
    const ids=new Set(records.map(x=>x.id));
    check(ids.size===records.length,'Already registered this issue');
    const added=[],retrieval={};
    const owners=new Map(records.map(x=>[x.id,x.protocol]));
    check(prior.observations.every(x=>owners.has(x.id)),'Unknown prior observation');
    for (const [id,rows] of Map.groupBy(records,x=>x.protocol)) {
        const earlier=prior.observations.filter(x=>owners.get(x.id)===id);
        const {observations,...counts}=await resolve(rows,earlier);
        added.push(...observations.slice(earlier.length));
        retrieval[id]=counts;
    }
    const asOf=Date.now(), key=asOf+'-'+status.sha256.slice(0,12);
    check(day(asOf)===date && (!prior.entries.length || prior.entries.at(-1).asOf<asOf) &&
        edition.records.every(r=>r.maturesAt>asOf),'Invalid registration clock');
    const cohorts=await outcomes(records,[...prior.observations,...added],asOf);
    const run=join(dest,'runs',key);
    const inputs=pack({status,panels,signals});
    const trials=pack(edition.trials);
    write(join(run,'inputs.json.gz'),inputs);
    write(join(run,'trials.json.gz'),trials);
    const summary={key,revision,asOf,protocol:edition.protocol,marketFeedSha256:status.sha256,
        vintage:signals?.edition??null,unavailable:edition.unavailable,history:edition.history,
        retrieval,cohorts,releaseAllowed:false};
    const entry={version:1,key,asOf,revision,scoringCode,protocol:edition.protocol,parent:prior.parent,
        inputsSha256:digest(inputs),trialsSha256:digest(trials),summarySha256:hash(summary),
        records:edition.records,added};
    const block=pack(entry);
    write(join(dest,'ledger',key+'.json.gz'),block);
    const report=json({...summary,ledgerSha256:digest(block),runs:prior.entries.length+1});
    write(join(run,'review.json'),report);
    write(join(dest,'latest.json'),report);
    console.log('Forward trial',key,edition.records.length,'markets,',added.length,'new close receipts.',
        signals?'Archive present.':'Archive outage. Core only.');
    return summary;
}

function rebuild(base,signals,asOf) {
    const dir=mkdtempSync(join(tmpdir(),'necessity-replay-'));
    try {
        const output=join(dir,'signals.json');
        for (const name of sourceFiles(signals,day(asOf))) {
            check(digest(readFileSync(join(base,name)))===signals.edition.files[name],'Source digest mismatch');
        }
        execFileSync('python3',['-B',join(here,'signals.py'),output,'--daily','--as-of',new Date(asOf).toISOString(),
            '--archive',base],{stdio:'pipe'});
        check(hash(read(output))===hash(signals),'Archive transform differs');
    } finally {rmSync(dir,{recursive:true,force:true});}
}

// Rebuild an edition using its matching source checkout. No network access.
export async function verify(base,key) {
    const {records,observations,entries,parent}=loadLedger(base,key);
    const item=entries.at(-1);
    check(item,'Empty ledger');
    const run=join(base,'runs',item.key);
    const input=readFileSync(join(run,'inputs.json.gz')), trials=readFileSync(join(run,'trials.json.gz'));
    const {ledgerSha256,runs,...summary}=read(join(run,'review.json'));
    check(ledgerSha256===parent && runs===entries.length && hash(summary)===item.summarySha256 &&
        digest(input)===item.inputsSha256 && digest(trials)===item.trialsSha256,'Run digest mismatch');
    if(!key) check(hash(read(join(base,'latest.json')))===hash({ ...summary,ledgerSha256,runs }),'Latest review changed');
    const {status,panels,signals}=unpack(input);
    if (signals) rebuild(base,signals,item.asOf);
    const result=await evaluateFeed(status,panels,signals?.signals??[],item.asOf);
    check(item.protocol===result.protocol && summary.protocol===item.protocol && summary.key===item.key &&
        summary.asOf===item.asOf && summary.revision===item.revision && summary.releaseAllowed===false &&
        status.sha256===summary.marketFeedSha256 && hash(signals?.edition??null)===hash(summary.vintage) &&
        hash(result.unavailable)===hash(summary.unavailable) && hash(item.records)===hash(result.records) &&
        hash(unpack(trials))===hash(result.trials) && hash(summary.history)===hash(result.history),
        'Projection, historical results or protocol changed. Check out the matching source revision.');
    check(hash(await outcomes(records,observations,item.asOf))===hash(summary.cohorts),'Outcome replay failed');
    console.log('Verified',item.key,'through',entries.length,'batches,',records.length,'forecasts and',observations.length,'outcome receipts.');
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
    const [action,...args]=process.argv.slice(2);
    if(action==='capture' && args.length===4) await capture(...args);
    else if(action==='verify' && [1,2].includes(args.length)) await verify(...args);
    else throw Error('Use capture WORK PREVIOUS DESTINATION COMMIT or verify ARCHIVE [RUN_KEY]');
}
