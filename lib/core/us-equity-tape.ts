import {checkedUSListings,checkNasdaqCloses,isCheckedUSListing,nasdaqHistoryUrl,NasdaqHistoryError,type PriceCrossCheck} from './nasdaq-close-check.ts';
import { HISTORY_DAYS, type MarketDay } from './forecast-evidence.ts';
import { listing, marketField, type ListedMarket } from './forecast-markets.ts';
import { historicalHongKongBars } from './hk-market-history.ts';
import { HORIZON, type MarketHorizon } from './market-horizon.ts';
import { DAY } from './trial.ts';
import { listingReference, listingSession, shiftListingSession } from './listing-sessions.ts';
export { lastUSReference, usMaturity } from './us-sessions.ts';

type JSONReader = (url:string)=>Promise<unknown>;
const api='https://query1.finance.yahoo.com/v8/finance/chart/';
export const usHistoryURL=(symbol:ListedMarket)=>api+symbol+'?range=5y&interval=1d';
export const matchesUSHistory=(url:URL,symbol:ListedMarket)=>url.origin==='https://query1.finance.yahoo.com' &&
    url.pathname==='/v8/finance/chart/'+symbol && url.searchParams.get('interval')==='1d' && url.searchParams.get('range')==='5y';

type Series = { chart?: { error?: unknown; result?: {
    meta?: { exchangeName?:string; symbol?:string; currency?:string; instrumentType?:string; dataGranularity?:string; exchangeTimezoneName?:string };
    indicators?: { quote?: Partial<Record<'low'|'high'|'open'|'close'|'volume',unknown[]>>[] };
    timestamp?: number[];
    events?: { splits?: Record<string,{date?:number}> };
}[] } };

function verifiedChart(raw:unknown,symbol:ListedMarket) {
    const envelope=(raw as Series|null)?.chart;
    const item=envelope?.result?.[0],meta=item?.meta;
    const {currency,zone}=listing(symbol);
    if(envelope?.error!==null || envelope?.result?.length!==1 || meta?.symbol!==symbol || meta.currency!==currency ||
        meta.instrumentType!==(marketField(symbol)==='etfs'?'ETF':'EQUITY') || meta.dataGranularity!=='1d' ||
        meta.exchangeTimezoneName!==zone) throw new Error('The price provider could not verify this listing, trading currency and exchange time zone.');
    if(isCheckedUSListing(symbol)&&meta.exchangeName!==checkedUSListings[symbol].exchange)throw new Error('The price provider returned another exchange for this listing.');
    if(!item || !Array.isArray(item.timestamp) || item.timestamp.length>2200 || item.indicators?.quote?.length!==1)
        throw new Error('Unexpected price provider series.');
    return item;
}

const formatters=new Map<string,Intl.DateTimeFormat>();
function sessionDate(epoch:number,zone:string){
    let formatter=formatters.get(zone);
    if(!formatter){formatter=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'});formatters.set(zone,formatter);}
    const fields=Object.fromEntries(formatter.formatToParts(epoch*1000).map(p=>[p.type,p.value]));
    return Date.UTC(Number(fields.year),Number(fields.month)-1,Number(fields.day));
}
function bars(raw:unknown,symbol:ListedMarket,start:number,end:number,skipUnverified=false) {
    const item=verifiedChart(raw,symbol), quote=item.indicators!.quote![0], timestamps=item.timestamp!;
    const fields=['open','high','low','close','volume'] as const;
    if(fields.some(f=>!Array.isArray(quote[f]) || quote[f]!.length!==timestamps.length)) throw new Error('Incomplete OHLCV fields.');
    const days=new Map<number,MarketDay>();
    const openingPrices=new Map<number,number>();
    timestamps.forEach((epoch,i)=>{
        if(!Number.isSafeInteger(epoch))throw new Error('Invalid session timestamp.');
        const {calendar,zone}=listing(symbol),at=sessionDate(epoch,zone);
        if(at<start || at>=end)return;
        const values=fields.map(f=>quote[f]![i]);
        if(values.some(v=>typeof v!=='number'||!Number.isFinite(v)||v<=0)){
            if(skipUnverified)return;
            throw new Error('Invalid completed session price or volume.');
        }
        const [open,high,low,close,volume]=values as number[];
        const previous=days.get(at);
        if(previous){
            if(openingPrices.get(at)!==open || previous.high!==high || previous.low!==low || previous.close!==close || previous.volume!==volume)
                throw new Error('Conflicting duplicate exchange session.');
            return;
        }
        if(high<Math.max(open,close,low)||low>Math.min(open,close)||!listingSession(calendar,at)){
            if(skipUnverified)return;
            throw new Error('Trading date, uniqueness or price range failed verification.');
        }
        days.set(at,{at,high,low,close,volume});
        openingPrices.set(at,open);
    });
    return days;
}

export async function usPriceTape(symbol:ListedMarket,anchor:number,fetchJSON:JSONReader,count=HISTORY_DAYS,url=usHistoryURL(symbol),skipUnverified=false) {
    const calendar=listing(symbol).calendar;
    const last=listingReference(symbol,anchor)-DAY, first=shiftListingSession(calendar,last,1-count);
    const data=bars(await fetchJSON(url),symbol,first,last+DAY,skipUnverified);
    let urls=[url], supplementalCount=0;
    if(skipUnverified&&(symbol==='2800.HK'||symbol==='2828.HK')&&data.has(last)&&data.size<count) {
        try {
            const history=await historicalHongKongBars(symbol,first,last,data,fetchJSON);
            for(const [at,bar] of history.supplement) {
                if(!listingSession(calendar,at))continue;
                data.set(at,bar);
                supplementalCount++;
            }
            if(supplementalCount)urls=[url,...history.urls];
        } catch { /* Incomplete secondary feeds leave only the original observed sessions. */ }
    }
    const prices:MarketDay[]=[];
    for(let at=first;at<=last;at+=DAY){
        if(!listingSession(calendar,at))continue;
        const bar=data.get(at);
        if(!bar){
            if(skipUnverified&&at<last)continue;
            throw new Error('Price provider lacks a completed session required for '+symbol+' on '+new Date(at).toISOString().slice(0,10)+'.');
        }
        prices.push(bar);
    }
    let priceCrossCheck:PriceCrossCheck|undefined;
    if(skipUnverified&&count>=HISTORY_DAYS&&isCheckedUSListing(symbol)){
        try {
            const independent=await fetchJSON(nasdaqHistoryUrl(symbol,last));
            priceCrossCheck=checkNasdaqCloses(symbol,last,data,independent);
        } catch {throw new NasdaqHistoryError();}
        urls.push(priceCrossCheck.url);
    }
    return {prices,urls,provider:'Yahoo Finance' as const,supplementalCount,priceCrossCheck};
}

export async function usClosingPrice(symbol:ListedMarket,closesAt:number,now:number,fetchJSON:JSONReader,horizon:MarketHorizon=HORIZON) {
    const target=closesAt-DAY;
    const {calendar,zone}=listing(symbol);
    if(now<closesAt || !listingSession(calendar,target))throw new Error('Target is not a completed trading session.');
    const reference=shiftListingSession(calendar,target,-horizon);
    // Include splits after the target, since historical close data is restated for splits.
    const url=api+symbol+'?'+new URLSearchParams({period1:String((reference-DAY)/1000),period2:String(Math.ceil(now/1000)),interval:'1d',events:'splits'});
    const raw=await fetchJSON(url), item=verifiedChart(raw,symbol);
    for(const split of Object.values(item.events?.splits??{})) {
        if(!Number.isSafeInteger(split.date) || sessionDate(split.date!,zone)>reference)
            throw new Error('A share split prevents direct comparison to the recorded forecast.');
    }
    const targetBar=bars(raw,symbol,target,closesAt).get(target);
    if(!targetBar) throw new Error('The recorded source lacks the exact closing observation.');
    return {close:targetBar.close,sourceUrl:url};
}
