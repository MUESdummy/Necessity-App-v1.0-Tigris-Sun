// Use Node 24.5+: node --use-env-proxy scripts/build-option-accuracy.mjs [output-path] [specific option IDs...]
// Outputs public aggregate scores and dated public reference observations. The process uses an isolated feed cache.
import {validationInputs} from './qa/validation-inputs.mjs';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { dirname, extname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(process.argv[2] ?? root+'public/validation/market-accuracy-'+new Date().toISOString().slice(0,10)+'.json');
// During a scheduled refresh the new archival copy does not exist on the public
// branch yet. Give only the exact, public copy URL the bytes awaiting publication.
// Every live request and every validation step still runs in the normal adapter.
if(process.env.NECESSITY_PUBLIC_NASDAQ_RECEIPT){
    const copy=readFileSync(process.env.NECESSITY_PUBLIC_NASDAQ_RECEIPT);
    if(copy.length>500000)throw Error('Nasdaq publication exceeds the size limit.');
    const publicCopy='https://raw.githubusercontent.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/weather-data/market-nasdaq.json';
    const upstream=globalThis.fetch.bind(globalThis);
    globalThis.fetch=(input,options)=>{
        const url=input instanceof Request?input.url:String(input);
        if(url===publicCopy&&(options?.method??(input instanceof Request?input.method:'GET'))==='GET'){
            options?.signal?.throwIfAborted();
            return Promise.resolve(new Response(copy,{headers:{'Content-Type':'application/json'}}));
        }
        return upstream(input,options);
    };
}

const capture=process.env.NECESSITY_VALIDATION_INPUTS?validationInputs(process.env.NECESSITY_VALIDATION_INPUTS,process.env.NECESSITY_VALIDATION_MODE??'replay'):null;
const day = time => new Date(time).toISOString().slice(0,10);
const database = new DatabaseSync(':memory:');
database.exec('CREATE TABLE feed_cache(key TEXT PRIMARY KEY, payload TEXT, fetched_at INTEGER NOT NULL, lease_until INTEGER NOT NULL)');
function statement(sql, values=[]) {
    const query = database.prepare(sql);
    return { bind: (...args) => statement(sql,args), first: () => query.get(...values) ?? null,
        all: () => ({results:query.all(...values)}), run: () => query.run(...values) };
}
globalThis.__publicValidationCache = { prepare: statement, batch(writes) {
    database.exec('BEGIN');
    try { const results=writes.map(write=>write.run()); database.exec('COMMIT'); return results; }
    catch(error) { database.exec('ROLLBACK'); throw error; }
} };
const moduleSource = code => ({url:'data:text/javascript,'+encodeURIComponent(code),shortCircuit:true});
registerHooks({
    resolve(specifier, context, next) {
        if (specifier === 'cloudflare:workers') return moduleSource('export const env = {DB:globalThis.__publicValidationCache};');
        if (specifier === '@/app/email-auth') return moduleSource('export function getEmailUser(){throw new Error("No identity binding in public validator");}');
        if (specifier.startsWith('.') && !extname(specifier) && context.parentURL?.startsWith('file:')) {
            return {url:new URL(specifier+'.ts',context.parentURL).href,shortCircuit:true};
        }
        return next(specifier,context);
    },
    load(url, context, next) {
        if (url === pathToFileURL(root+'lib/server/http.ts').href) {
            return {format:'module',source:stripTypeScriptTypes(readFileSync(fileURLToPath(url),'utf8'),{mode:'transform'}),shortCircuit:true};
        }
        return next(url,context);
    },
});

const { LISTED_MARKETS, VERIFIED_MARKETS } = await import('../lib/core/forecast-markets.ts');
const { ENT_MODEL, THEORY_REVISION } = await import('../lib/core/ent-forecast.ts');
const { computeEntForecast, gatherCopperPanel } = await import('../lib/server/ent-trial.ts');
// Optional output in the public validator's temporary workspace. Never use
// cached historical replays as newly issued forward observations.
const panelDirectory=process.env.NECESSITY_PUBLIC_PANELS;
if(panelDirectory && capture) throw Error('A recorded replay cannot start a new prospective run.');
const publicPanels=new Map();
const {researchEvidenceGate}=await import('../lib/core/demo-policy.ts');
const { cryptoLiquidity } = await import('../lib/core/liquidity.ts');
const { activeMarkets,marketHistory } = await import('../lib/server/ent-data.ts');

function codeHash(files) {
    const hash=createHash('sha256');
    for (const name of files) hash.update(name+'\0').update(readFileSync(root+name)).update('\0');
    return hash.digest('hex');
}
const financeFiles=[
    'public/ent-bundle/market-application-v1.json','lib/core/market-horizon.ts','lib/core/copper-confidence.ts','lib/core/forecast-diagnostics.ts','lib/core/financial-evidence-review.ts','lib/core/nasdaq-close-check.ts','lib/core/demo-policy.ts',
    'lib/core/analysis.ts','lib/core/transmission.ts','lib/core/ent-bundle.ts','lib/core/context-feeds.ts','lib/core/market-context.ts',
    'lib/server/market-context.ts','lib/server/nasdaq-transport.ts','lib/server/feeds.ts','lib/server/feed-cache.ts','lib/server/response-size.ts','lib/server/research-deadline.ts',
    'lib/core/ent-forecast.ts','lib/core/forecast-evidence.ts','lib/core/forecast-markets.ts','lib/core/market-sources.ts',
    'lib/core/price-tape.ts','lib/core/us-equity-tape.ts','lib/core/hk-market-history.ts','lib/core/us-sessions.ts','lib/core/listing-sessions.ts','lib/core/listing-closures.json','lib/core/liquidity.ts',
    'lib/core/forecast-outcome.ts','lib/core/predictions.ts','lib/core/token-policy.ts','lib/core/trial.ts','lib/core/gpr.ts','lib/core/eu-survey.ts','lib/server/ent-data.ts','lib/server/ent-trial.ts'
];
const started=Date.now();
const summary={
    checkedOn:day(started), financeModel:ENT_MODEL, theoryRevision:THEORY_REVISION, financeCodeHash:codeHash(financeFiles),
    financeFiles,
    financialMetric:'15-period, expanding-window fits. Copper requires at least 200 distinct rolling origins and above 70% on both their joint hit rate and the one-sided 95% Wilson lower bound from disjoint outcomes. Overlapping starts are not independent studies.',
    options:{},
};
async function measure(id) {
    if (VERIFIED_MARKETS.has(id)) {
        const signal=AbortSignal.timeout(40_000);
        const market=(await activeMarkets(signal)).find(pair=>pair.symbol===id);
        if (market) {
            const cutoff=Math.floor(Date.now()/86_400_000)*86_400_000;
            const tape=await marketHistory(market,cutoff,signal);
            const liquidity={...cryptoLiquidity(tape.prices,tape.provider),checkedOn:day(Date.now())};
            if (liquidity.medianDailyNotionalUSD<liquidity.minimumUSD) {
                return {metric:'unavailable',reason:'Below the live liquidity threshold.',liquidity};
            }
        }
    }
    const panel=panelDirectory ? await gatherCopperPanel(id) : null;
    const forecast=panel ? panel.receipt : await computeEntForecast(id,async()=>{});
    const {cases,ent,standard,noChange}=forecast.backtest;
    const hits=cases.filter(row=>row.actual>=row.ent.lower && row.actual<=row.ent.upper).length;
    if (!cases.length || ent.rangeHits!==hits || ent.count!==cases.length) throw new Error('Range totals do not reproduce.');
    const gate=researchEvidenceGate(forecast.backtest,true);
    if(panel)publicPanels.set(id,panel);
    const observation={instrument:id,referenceAt:forecast.referenceAt,barDate:day(forecast.referenceAt-86400000),
        referencePrice:forecast.referencePrice,venue:forecast.historyProvider,sourceUrl:forecast.historyUrl,checkedAt:forecast.issuedAt,
        ratio:forecast.state.tau,threshold:forecast.state.threshold,memory:forecast.state.persistence};
    return {metric:'range-coverage',hits,cases:ent.count,jointHits:gate.jointHits,copperEligible:gate.eligible,confidenceScore:gate.confidenceScore,
        rollingOrigins:forecast.backtest.rollingOrigins,horizon:forecast.days,
        ...(forecast.priceCrossCheck?{sourceConfirmation:forecast.priceCrossCheck}:{}),observation,through:day(cases.at(-1).resolvesAt),source:forecast.historyProvider,
        priceDays:forecast.priceDays, alignedDays:forecast.datasetDays, fitThreshold:forecast.state.threshold,
        pointMapePercent:ent.mape,matchedMapePercent:standard.mape,noChangeMapePercent:noChange.mape,
        tapeHash:forecast.marketFingerprint,receiptHash:forecast.evidenceHash,
        ...(forecast.liquidity ? {liquidity:{...forecast.liquidity,checkedOn:day(forecast.issuedAt)}} : {})};
}
async function check(id) {
    try {
        summary.options[id]=await measure(id);
        console.log(id, summary.options[id].metric==='unavailable' ? summary.options[id].reason : 'measured');
    } catch (e) {
        const message = String(e?.message ?? '');
        if (message==='Range totals do not reproduce.') throw e;
        const historyShort=/Only \d+ (?:usable historical observations|consecutive daily closes)|Too few separate, fully observed forecast windows|latest uninterrupted history is too short/.test(message);
        const reason=historyShort ? 'Too little verified price history for separate training, range checks and testing.' :
            message.includes('median daily traded notional') ? 'Below the live liquidity threshold.' :
            message.includes('not currently verified') ? 'Market unavailable on the verified venue.' :
            message.includes('Nasdaq could not corroborate') ? 'Nasdaq could not corroborate ten recent closing prices for this listing.' :
            'Public sources or model eligibility checks did not yield a validated score.';
        summary.options[id]={metric:'unavailable',reason};
        console.log(id, reason, message);
    }
}
async function batch(ids) {
    // Warm whichever shared feeds earlier symbols used before starting the next pair.
    for(let i=0;i<ids.length;i+=2) await Promise.all(ids.slice(i,i+2).map(check));
}
const [firstUS,...otherUS]=Object.keys(LISTED_MARKETS);
const [firstCoin,...otherCoins]=[...VERIFIED_MARKETS];
const fullList=[firstUS,firstCoin,...otherUS,...otherCoins];
const selected=process.argv.slice(3);
if (selected.length) {
    if (selected.some(id=>!fullList.includes(id))) throw new Error('Unknown research option.');
    await batch([...new Set(selected)]);
} else {
    await check(firstUS);
    await check(firstCoin);
    await batch(fullList.slice(2));
}
// Repeat every transient failure once. A below-turnover or short-history decision is final for the edition.
const retryIds=Object.entries(summary.options).filter(([,row])=>row.metric==='unavailable'&&
    (row.reason.startsWith('Public sources or model')||row.reason.startsWith('Nasdaq could not corroborate'))).map(([id])=>id).sort();
if(retryIds.length){
    database.exec('DELETE FROM feed_cache WHERE payload IS NULL');
    console.log('Retrying public-source checks:',retryIds.join(', '));
    await batch(retryIds);
}
summary.transientRetries=retryIds;
if(capture)summary.replay=capture();
if (day(Date.now())!==summary.checkedOn) throw new Error('UTC cutoff changed, rerun with the new data day.');
if (codeHash(financeFiles)!==summary.financeCodeHash) throw new Error('Model sources changed during validation; rerun from the final checkout.');
// A broad provider outage cannot establish that every member failed a data criterion.
if (!selected.length && [Object.keys(LISTED_MARKETS),[...VERIFIED_MARKETS]].some(group=>
    group.every(id=>summary.options[id].metric==='unavailable' &&
        summary.options[id].reason==='Public sources or model eligibility checks did not yield a validated score.'))) {
    throw new Error('A complete provider group could not be validated. The previous dated snapshot has been retained.');
}
summary.options=Object.fromEntries(Object.entries(summary.options).sort(([a],[b])=>a.localeCompare(b,'en')));
if(panelDirectory){
    mkdirSync(panelDirectory,{recursive:true});
    for(const [symbol,panel] of publicPanels){
        if(summary.options[symbol].metric==='range-coverage'){
            writeFileSync(resolve(panelDirectory,symbol+'.json'),JSON.stringify(panel),{flag:'wx',mode:0o600});
        }
    }
}
mkdirSync(dirname(output),{recursive:true});
const temporary=output+'.'+process.pid+'.tmp';
writeFileSync(temporary,JSON.stringify(summary,null,2)+'\n');
renameSync(temporary,output);
database.close();
