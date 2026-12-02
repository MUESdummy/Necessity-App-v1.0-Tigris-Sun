import {isCheckedUSListing,NasdaqHistoryError} from '../core/nasdaq-close-check.ts';
import {corroboratedUSTape} from './nasdaq-transport.ts';
import {marketConsensus} from '../core/public-consensus.ts';
import { withinResearchBudget } from './research-deadline';
import { db } from './db';
import { sha256 } from '../core/analysis';
import { DAY } from '../core/trial';
import type {MarketHorizon} from '../core/market-horizon';
import { ENT_MODEL, V5_ENT_MODEL, MIN_ALIGNED, THEORY_REVISION, modelFromPanel, type EntForecast } from '../core/ent-forecast';
import { ENT_BUNDLE } from '../core/ent-bundle';
import { reviewMarketEvidence } from '../core/financial-evidence-review';
import { prepareFeatures, CHANGE_DAYS, LOOKBACK, MIN_DOMAINS, HORIZON } from '../core/forecast-evidence';
import { MARKETS, isListedMarket, listing, type Market } from '../core/forecast-markets';
import { cacheRead } from './feeds';
import { HttpError } from './http';
import { activeMarkets, marketHistory, collectLenses, marketLenses, getJSON } from './ent-data';

import { usPriceTape } from '../core/us-equity-tape';
import { listingReference, listingMaturity } from '../core/listing-sessions';
import { cryptoLiquidity } from '../core/liquidity';
import { compactPanel } from '../core/copper-research';
import { researchContext } from './market-context';

export type Progress = { stage: 'prices'|'sources'|'validation'; symbol: Market; startedAt: number; checked: number; available: number; total: number };
export type EntTrialRow = { token_hash:string; payload:string|null; lease_until:number; user_id:string|null; progress:string|null };
export async function trialRun(tokenHash:string) {
    return db().prepare('SELECT token_hash,payload,lease_until,user_id,progress FROM ent_trials WHERE token_hash=?').bind(tokenHash).first<EntTrialRow>();
}
export function progressOf(row:EntTrialRow|null):Progress|null {
    return row?.progress&&row.lease_until>Date.now()&&!row.payload?JSON.parse(row.progress):null;
}
type Notify = (stage: Progress['stage'], checked: number, available: number, total: number) => Promise<void>;

const budgetError=()=>new HttpError(503,'The research time limit was reached. Please retry. No copper was used.');

async function evaluateMarket(symbol: Market, budget:AbortSignal, notify?: Notify, horizon:MarketHorizon=HORIZON) {
    const begin=Date.now();
    const signal=AbortSignal.any([budget,AbortSignal.timeout(40_000)]);
    const lenses = marketLenses(symbol);
    const anchor=Math.floor(begin/DAY)*DAY, minimum=MIN_ALIGNED+LOOKBACK+CHANGE_DAYS;
    async function pricesForMarket(){
        if(isListedMarket(symbol)){
            try {
                const referenceAt=listingReference(symbol,anchor);
                if(isCheckedUSListing(symbol))
                    return await corroboratedUSTape(symbol,anchor,url=>getJSON(url,2_500_000,signal),signal);
                const tape=await cacheRead('listed-tape-1080:v3:'+symbol+':'+referenceAt,4*3_600_000,
                    ()=>usPriceTape(symbol,anchor,url=>getJSON(url,2_500_000,signal),1080,undefined,true),signal);
                if(tape?.prices.at(-1)?.at!==referenceAt-DAY)throw new Error('Missing required session');
                return tape;
            }
            catch(error) { if(error instanceof NasdaqHistoryError)throw new HttpError(503,error.message);throw new HttpError(503,'The price provider could not verify the complete trading-session history for '+symbol+'. Please retry. No copper was used.'); }
        }
        const active=await activeMarkets(signal);
        if(!active.length)throw new HttpError(503,'The exchange did not confirm its USD market list. Please try again.');
        const selected=active.find(m=>m.symbol===symbol);
        if(!selected)throw new HttpError(422,`${MARKETS[symbol]} is not currently verified as an active USD market.`);
        return marketHistory(selected,anchor,signal);
    }
    await notify?.('sources',0,0,lenses.length);
    const [history, inputs,research]=await Promise.all([
        pricesForMarket(),
        collectLenses(anchor,async (checked,available)=>{ await notify?.('sources',checked,available,lenses.length); },lenses,symbol,signal),
        researchContext(symbol,begin,signal),
    ]);
    if(signal.aborted)throw new HttpError(503,'The research time limit was reached. Please retry. No copper was used.');
    const {prices,urls,provider}=history;
    if(!prices.length)throw new HttpError(503,'The exchange did not return the latest completed daily price. Try again shortly.');
    if(prices.length<minimum)throw new HttpError(503,`Only ${prices.length} consecutive daily closes were available for ${symbol}. There is too little history for this test.`);
    if(!isListedMarket(symbol)&&prices.some((p,i)=>i>0&&Math.abs(Math.log(p.close/prices[i-1].close))>Math.log(5)))throw new HttpError(422,'The exchange series contains a price break that needs a manual check.');
    const liquidity=isListedMarket(symbol)?undefined:cryptoLiquidity(prices,provider);
    if(liquidity&&liquidity.medianDailyNotionalUSD<liquidity.minimumUSD)
        throw new HttpError(422,`${symbol} has about $${Math.round(liquidity.medianDailyNotionalUSD).toLocaleString('en-US')} median daily traded notional on ${provider} over 30 completed days. The demo requires $1,000,000. No copper was used.`);
    if(inputs.length+1<MIN_DOMAINS)throw new HttpError(503,`Only ${inputs.length+1} evidence domains answered. At least ${MIN_DOMAINS} are required.`);
    await notify?.('validation',lenses.length,inputs.length,lenses.length);
    const dataDone=Date.now();
    let computed, panel;
    try {
        panel=prepareFeatures(prices,inputs,isListedMarket(symbol)?listing(symbol).calendar:'daily',horizon);
        computed=modelFromPanel(panel,undefined,horizon);
    }
    catch(e){throw new HttpError(503,(e instanceof Error?e.message:'Evaluation could not be completed.'));}
    const {excluded,...result}=computed;
    const sourceChecks=lenses.map(l=>{
        const src=inputs.find(x=>x.lens.id===l.id);
        return {id:l.id,domain:l.domain,used:!!src&&!excluded.includes(l.id),provider:src?.lens.provider??l.provider,...(!src?{reason:'Source unavailable'}:excluded.includes(l.id)?{reason:'Freshness or continuous history check failed'}:{})};
    });
    const issuedAt=Date.now();
    if(issuedAt-begin>=45_000)throw new HttpError(503,'The research time limit was reached. Please retry. No copper was used.');
    if(issuedAt>=anchor+DAY)throw new HttpError(503,'The daily cutoff changed during calculation. Please retry with the new day.');
    return {result, prices, urls, provider, priceCrossCheck:'priceCrossCheck' in history?history.priceCrossCheck:undefined, supplementalCount:'supplementalCount' in history?history.supplementalCount:0, sourceChecks, research, liquidity, begin, dataDone, issuedAt, panel};
}

export async function computeEntForecast(symbol: Market, notify: Notify): Promise<EntForecast> {
    return withinResearchBudget(45_000,async signal=>(await forecastReceipt(symbol,signal,notify)).receipt,budgetError);
}

export async function gatherCopperPanel(symbol:Market,horizon:MarketHorizon=HORIZON) {
    return withinResearchBudget(45_000,async signal=>{
        const {receipt,panel}=await forecastReceipt(symbol,signal,async()=>{},horizon);
        return {receipt,rows:compactPanel(panel.rows)};
    },budgetError);
}

async function forecastReceipt(symbol: Market, signal:AbortSignal, notify: Notify, horizon:MarketHorizon=HORIZON) {
    const {result, prices, urls, provider, priceCrossCheck, supplementalCount, sourceChecks, research, liquidity, begin, dataDone, issuedAt, panel} = await evaluateMarket(symbol,signal,notify,horizon);
    const snapshot:Omit<EntForecast,'evidenceHash'>={ ...result, id:crypto.randomUUID(),model:horizon===12?V5_ENT_MODEL:ENT_MODEL,theoryRevision:THEORY_REVISION,theoryBundle:ENT_BUNDLE,instrument:symbol,days:horizon,
        ...(priceCrossCheck?{priceCrossCheck}:{}),...(liquidity?{liquidity}:{}),...(supplementalCount?{supplementalSessions:supplementalCount}:{}),research,horizonUnit:isListedMarket(symbol)?'trading sessions':'calendar days',source:isListedMarket(symbol)?urls[0]:provider==='Kraken'?'https://docs.kraken.com/api-reference/market-data/get-ohlc-data':'https://docs.cdp.coinbase.com/api-reference/exchange-api/rest-api/products/get-product-candles',historyUrl:urls[0],historyRequests:urls,historyProvider:provider, priceDays:prices.length,marketFingerprint:await sha256(prices),sourceChecks,
        dataTimeMs:dataDone-begin,computeTimeMs:issuedAt-dataDone,issuedAt,maturesAt:isListedMarket(symbol)?listingMaturity(symbol,result.referenceAt,horizon):result.referenceAt+horizon*DAY };
    snapshot.publicConsensus = marketConsensus(symbol);
    snapshot.evidenceReview = reviewMarketEvidence(result.backtest, sourceChecks, research, result.state);
    return {receipt:{...snapshot,evidenceHash:await sha256(snapshot)},panel};
}

/** Return only results for already matured historical predictions. */
async function checkHistory(symbol: Market, signal:AbortSignal) {
    const {result, provider} = await evaluateMarket(symbol,signal);
    const {ent, standard, noChange} = result.backtest;
    return {
        instrument: symbol, historyProvider: provider, referenceAt: result.referenceAt,
        domains: result.sources.length+1, holdoutFrom: result.fit.holdoutFrom,
        backtest: {ent, standard, noChange},
    };
}

export async function computeMarketCheck(symbol: Market): Promise<Awaited<ReturnType<typeof checkHistory>>> {
    return withinResearchBudget(45_000,signal=>cachedCheck(symbol,signal),budgetError);
}
async function cachedCheck(symbol:Market,signal:AbortSignal) {
    const cutoff = Math.floor(Date.now()/DAY)*DAY;
    const ttl = 10*60*1000;
    let cause: unknown;
    const cached = await cacheRead(`history-check:${ENT_MODEL}:${cutoff}:${symbol}`, ttl, async () => {
        try { return await checkHistory(symbol,signal); }
        catch (error) { cause = error; throw error; }
    },signal);
    if (cached && cached.referenceAt === (isListedMarket(symbol)?listingReference(symbol,cutoff):cutoff) && cached.instrument === symbol) return cached;
    if (cause instanceof HttpError) throw cause;
    throw new HttpError(503,'The historical check is temporarily unavailable. Please retry shortly.');
}
