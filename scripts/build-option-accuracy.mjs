// Use Node 24.5+: node --use-env-proxy scripts/build-option-accuracy.mjs [output-path] [specific option IDs...]
// Outputs public aggregate scores. Only the public feed cache exists in this process.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { dirname, extname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(process.argv[2] ?? root+'public/validation/option-accuracy.json');
const day = time => new Date(time).toISOString().slice(0,10);
const database = new DatabaseSync(':memory:');
database.exec('CREATE TABLE feed_cache(key TEXT PRIMARY KEY, payload TEXT, fetched_at INTEGER NOT NULL, lease_until INTEGER NOT NULL)');
function statement(sql, values=[]) {
    const query = database.prepare(sql);
    return { bind: (...args) => statement(sql,args), first: async () => query.get(...values) ?? null, run: async () => query.run(...values) };
}
globalThis.__publicValidationCache = { prepare: statement };
const moduleSource = code => ({url:'data:text/javascript,'+encodeURIComponent(code),shortCircuit:true});
registerHooks({
    resolve(specifier, context, next) {
        if (specifier === 'cloudflare:workers') return moduleSource('export const env = {DB:globalThis.__publicValidationCache};');
        if (specifier === '@/app/chatgpt-auth') return moduleSource('export function getChatGPTUser(){throw new Error("No identity binding in public validator");}');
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

const { US_MARKETS, VERIFIED_MARKETS } = await import('../lib/core/forecast-markets.ts');
const { ENT_MODEL, THEORY_REVISION } = await import('../lib/core/ent-forecast.ts');
const { computeEntForecast } = await import('../lib/server/ent-trial.ts');
const { eventTargets } = await import('../lib/core/event-count.ts');
const { cryptoLiquidity } = await import('../lib/core/liquidity.ts');
const { activeMarkets,marketHistory } = await import('../lib/server/ent-data.ts');
const { runEventForecast } = await import('../lib/server/event-data.ts');

function codeHash(files) {
    const hash=createHash('sha256');
    for (const name of files) hash.update(name+'\0').update(readFileSync(root+name)).update('\0');
    return hash.digest('hex');
}
const financeFiles=[
    'lib/core/forecast-diagnostics.ts','lib/core/financial-evidence-review.ts',
    'lib/core/analysis.ts','lib/core/transmission.ts','lib/core/ent-bundle.ts','lib/core/context-feeds.ts','lib/core/market-context.ts',
    'lib/server/market-context.ts','lib/server/feeds.ts','lib/server/feed-cache.ts','lib/server/response-size.ts','lib/server/research-deadline.ts',
    'lib/core/ent-forecast.ts','lib/core/forecast-evidence.ts','lib/core/forecast-markets.ts','lib/core/market-sources.ts',
    'lib/core/price-tape.ts','lib/core/us-equity-tape.ts','lib/core/us-sessions.ts','lib/core/liquidity.ts',
    'lib/core/forecast-outcome.ts','lib/core/predictions.ts','lib/core/token-policy.ts','lib/core/trial.ts','lib/core/gpr.ts','lib/core/eu-survey.ts','lib/server/ent-data.ts','lib/server/ent-trial.ts'
];
const eventFiles=['lib/core/event-count.ts','lib/server/event-data.ts','lib/server/response-size.ts','lib/server/research-deadline.ts'];
const started=Date.now();
const summary={
    checkedOn:day(started), financeModel:ENT_MODEL, theoryRevision:THEORY_REVISION, financeCodeHash:codeHash(financeFiles),
    financeFiles, eventModel:'eight-week-mean-one-day-gap-v1', eventCodeHash:codeHash(eventFiles), eventFiles,
    financialMetric:'Historical target closes inside the issued range, from non-overlapping walk-forward cases.',
    eventMetric:'Mean absolute error in observed event counts across successive seven-day holdouts.',
    options:{},
};
async function measure(id) {
    if (Object.hasOwn(eventTargets,id)) {
        const result=await runEventForecast(id);
        return {metric:'weekly-count-mae', cases:result.cases, mae:result.mae, previousWeekMae:result.previousWeekMae,
            through:result.observedEnd, source:result.source, sourceUrl:result.sourceUrl};
    }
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
    const forecast=await computeEntForecast(id,async()=>{});
    const {cases,ent,standard,noChange}=forecast.backtest;
    const hits=cases.filter(row=>row.actual>=row.ent.lower && row.actual<=row.ent.upper).length;
    if (!cases.length || ent.rangeHits!==hits || ent.count!==cases.length) throw new Error('Range totals do not reproduce.');
    return {metric:'range-coverage',hits,cases:ent.count,through:day(cases.at(-1).resolvesAt),source:forecast.historyProvider,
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
        const reason=message.includes('median daily traded notional') ? 'Below the live liquidity threshold.' :
            message.includes('not currently verified') ? 'Market unavailable on the verified venue.' :
            'Public sources or model eligibility checks did not yield a validated score.';
        summary.options[id]={metric:'unavailable',reason};
        console.log(id, reason);
    }
}
async function batch(ids) {
    // Warm whichever shared feeds earlier symbols used before starting the next pair.
    for(let i=0;i<ids.length;i+=2) await Promise.all(ids.slice(i,i+2).map(check));
}
const [firstUS,...otherUS]=Object.keys(US_MARKETS);
const [firstCoin,...otherCoins]=[...VERIFIED_MARKETS];
const fullList=[firstUS,firstCoin,...Object.keys(eventTargets),...otherUS,...otherCoins];
const selected=process.argv.slice(3);
if (selected.length) {
    if (selected.some(id=>!fullList.includes(id))) throw new Error('Unknown research option.');
    await batch([...new Set(selected)]);
} else {
    await check(firstUS);
    await check(firstCoin);
    await batch(fullList.slice(2));
}
if (day(Date.now())!==summary.checkedOn) throw new Error('UTC cutoff changed, rerun with the new data day.');
if (codeHash(financeFiles)!==summary.financeCodeHash || codeHash(eventFiles)!==summary.eventCodeHash) throw new Error('Model sources changed during validation; rerun from the final checkout.');
// A broad provider outage cannot establish that every member failed a data criterion.
if (!selected.length && [Object.keys(US_MARKETS),[...VERIFIED_MARKETS],Object.keys(eventTargets)].some(group=>
    group.every(id=>summary.options[id].metric==='unavailable' &&
        summary.options[id].reason==='Public sources or model eligibility checks did not yield a validated score.'))) {
    throw new Error('A complete provider group could not be validated. The previous dated snapshot has been retained.');
}
summary.options=Object.fromEntries(Object.entries(summary.options).sort(([a],[b])=>a.localeCompare(b,'en')));
mkdirSync(dirname(output),{recursive:true});
const temporary=output+'.'+process.pid+'.tmp';
writeFileSync(temporary,JSON.stringify(summary,null,2)+'\n');
renameSync(temporary,output);
database.close();
