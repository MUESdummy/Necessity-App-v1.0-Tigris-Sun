import { HISTORY_DAYS, type MarketDay } from './forecast-evidence.ts';
import { marketField, type USMarket } from './forecast-markets.ts';
import { DAY } from './trial.ts';
import { isUSSession, lastUSReference, shiftUSSession } from './us-sessions.ts';
export { lastUSReference, usMaturity } from './us-sessions.ts';

type JSONReader = (url:string)=>Promise<unknown>;
const api='https://query1.finance.yahoo.com/v8/finance/chart/';
export const usHistoryURL=(symbol:USMarket)=>api+symbol+'?range=5y&interval=1d';
export const matchesUSHistory=(url:URL,symbol:USMarket)=>url.origin==='https://query1.finance.yahoo.com' &&
    url.pathname==='/v8/finance/chart/'+symbol && url.searchParams.get('interval')==='1d' && url.searchParams.get('range')==='5y';

type Series = { chart?: { error?: unknown; result?: {
    meta?: { symbol?:string; currency?:string; instrumentType?:string; dataGranularity?:string; exchangeTimezoneName?:string };
    indicators?: { quote?: Partial<Record<'low'|'high'|'open'|'close'|'volume',unknown[]>>[] };
    timestamp?: number[];
    events?: { splits?: Record<string,{date?:number}> };
}[] } };

function verifiedChart(raw:unknown,symbol:USMarket) {
    const envelope=(raw as Series|null)?.chart;
    const item=envelope?.result?.[0],meta=item?.meta;
    if(envelope?.error!==null || envelope?.result?.length!==1 || meta?.symbol!==symbol || meta.currency!=='USD' ||
        meta.instrumentType!==(marketField(symbol)==='etfs'?'ETF':'EQUITY') || meta.dataGranularity!=='1d' ||
        meta.exchangeTimezoneName!=='America/New_York') throw new Error('Price provider did not verify the US instrument and USD daily series.');
    if(!item || !Array.isArray(item.timestamp) || item.timestamp.length>2200 || item.indicators?.quote?.length!==1)
        throw new Error('Unexpected price provider series.');
    return item;
}

function bars(raw:unknown,symbol:USMarket,start:number,end:number) {
    const item=verifiedChart(raw,symbol), quote=item.indicators!.quote![0], timestamps=item.timestamp!;
    const fields=['open','high','low','close','volume'] as const;
    if(fields.some(f=>!Array.isArray(quote[f]) || quote[f]!.length!==timestamps.length)) throw new Error('Incomplete OHLCV fields.');
    const days=new Map<number,MarketDay>();
    timestamps.forEach((epoch,i)=>{
        if(!Number.isSafeInteger(epoch))throw new Error('Invalid session timestamp.');
        const at=Math.floor(epoch/86400)*DAY;
        if(at<start || at>=end)return;
        const values=fields.map(f=>quote[f]![i]);
        if(values.some(v=>typeof v!=='number'||!Number.isFinite(v)||v<=0))throw new Error('Invalid completed US session price or volume.');
        const [open,high,low,close,volume]=values as number[];
        if(high<Math.max(open,close,low)||low>Math.min(open,close)||days.has(at)||!isUSSession(at))
            throw new Error('US session date, uniqueness or price range failed verification.');
        days.set(at,{at,high,low,close,volume});
    });
    return days;
}

export async function usPriceTape(symbol:USMarket,anchor:number,fetchJSON:JSONReader) {
    const last=lastUSReference(anchor)-DAY, first=shiftUSSession(last,1-HISTORY_DAYS);
    const url=usHistoryURL(symbol), data=bars(await fetchJSON(url),symbol,first,last+DAY);
    const prices:MarketDay[]=[];
    for(let at=first;at<=last;at+=DAY){
        if(!isUSSession(at))continue;
        const bar=data.get(at);
        if(!bar)throw new Error('Price provider lacks a completed session required for '+symbol+' on '+new Date(at).toISOString().slice(0,10)+'.');
        prices.push(bar);
    }
    return {prices,urls:[url],provider:'Yahoo Finance' as const};
}

export async function usClosingPrice(symbol:USMarket,closesAt:number,now:number,fetchJSON:JSONReader) {
    const target=closesAt-DAY;
    if(now<closesAt || !isUSSession(target))throw new Error('Target is not a completed US trading session.');
    const reference=shiftUSSession(target,-12);
    // Include splits after the target, since historical close data is restated for splits.
    const url=api+symbol+'?'+new URLSearchParams({period1:String(reference/1000),period2:String(Math.ceil(now/1000)),interval:'1d',events:'splits'});
    const raw=await fetchJSON(url), item=verifiedChart(raw,symbol);
    for(const split of Object.values(item.events?.splits??{})) {
        if(!Number.isSafeInteger(split.date) || Math.floor(split.date!/86400)*DAY>reference)
            throw new Error('A share split prevents direct comparison to the recorded forecast.');
    }
    const targetBar=bars(raw,symbol,target,closesAt).get(target);
    if(!targetBar) throw new Error('The recorded source lacks the exact closing observation.');
    return {close:targetBar.close,sourceUrl:url};
}
