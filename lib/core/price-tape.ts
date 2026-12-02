import { CHANGE_DAYS,HISTORY_DAYS,LOOKBACK,MIN_CONTIGUOUS_FEATURES,contiguousTail,exchangeCandles,sourceNumber, type MarketDay } from './forecast-evidence.ts';
import {DAY} from './trial.ts';
import type {Market} from './forecast-markets.ts';

type FetchJSON=(url:string)=>Promise<unknown>;
type Target={symbol:Market;key:string;pair:string};
type Tape={prices:MarketDay[];urls:string[];provider:'Kraken'|'Coinbase Exchange'};
const kraken='https://api.kraken.com/0/public/OHLC',coinbase='https://api.exchange.coinbase.com/products/';
const minimum=MIN_CONTIGUOUS_FEATURES+LOOKBACK+CHANGE_DAYS;
// Four complete pages leave room for 200+ walk-forward 15-day outcomes after warm-up.
export const EXTENDED_CANDLE_DAYS=960;
export function hasKrakenTrades(row: unknown[]) {
    const trades = sourceNumber(row[7]);
    return Number.isSafeInteger(trades) && trades > 0 && sourceNumber(row[6]) > 0;
}
export function krakenOHLC(data:unknown,keys:ReadonlySet<string>):unknown[][] {
    const d=data as {error?:unknown;result?:Record<string,unknown>}|null;
    if(!Array.isArray(d?.error))throw new Error('Kraken response format was not recognized');
    if(d.error.length){
        const error=d.error.map(String).join(' ');
        throw new Error(/rate limit|throttl/i.test(error)?'Kraken rate-limited the request':/unknown asset pair|invalid arguments/i.test(error)?'Kraken rejected this pair identifier':/unavailable|busy|temporary/i.test(error)?'Kraken temporarily declined the request':'Kraken declined the market data request');
    }
    const ids=Object.keys(d.result??{}).filter(k=>k!=='last');
    if(ids.length!==1||!keys.has(ids[0]))throw new Error('Kraken returned a different market');
    const rows=d.result![ids[0]];
    if(!Array.isArray(rows)||rows.length<2||rows.length>1000||rows.some(r=>!Array.isArray(r)||r.length<8))throw new Error('Kraken returned incomplete candle data');
    // Kraken specifies the last element is always the uncommitted candle; drop it unconditionally,
    // even if an intermediary returned a stale response whose open bucket looks old to our clock.
    return rows.slice(0,-1);
}
export function krakenHistoryUrls(pair:string,key:string,anchor:number,symbol:Market) {
    return [kraken+'?'+new URLSearchParams({pair,interval:'1440'}),
        kraken+'?'+new URLSearchParams({pair:key,interval:'1440',since:String(anchor/1000-(HISTORY_DAYS+1)*86400)}),
        kraken+'?'+new URLSearchParams({pair:symbol+'/USD',interval:'1440'})];
}
export function coinbaseUrl(symbol:Market,start:number,end:number) {
    const utc=(t:number)=>new Date(t).toISOString().replace('.000Z','Z');
    return coinbase+symbol+'-USD/candles?granularity=86400&start='+utc(start)+'&end='+utc(end);
}
export async function verifiedPriceTape(m:Target,anchor:number,fetchJSON:FetchJSON, historyDays=HISTORY_DAYS):Promise<Tape> {
    if(!Number.isSafeInteger(anchor)||anchor%DAY!==0)throw new Error('Invalid daily price cutoff');
    const keys=new Set([m.key,m.pair,m.symbol+'USD',m.symbol+'/USD']);
    let krakenWhy='unavailable', shorterTape:Tape|undefined;
    for(const url of krakenHistoryUrls(m.pair,m.key,anchor,m.symbol)){
        try{
            const raw=krakenOHLC(await fetchJSON(url),keys);
            const prices=contiguousTail(exchangeCandles(raw.filter(hasKrakenTrades).map(r=>[r[0],r[3],r[2],r[1],r[4],r[6]]),anchor-HISTORY_DAYS*DAY,anchor),anchor);
            if(prices.length<minimum)throw new Error('Kraken lacked continuous closed candles through the latest cutoff');
            shorterTape={prices,urls:[url],provider:'Kraken'};
            if(historyDays<=HISTORY_DAYS)return shorterTape;
            break;
        }catch(e){krakenWhy=e instanceof Error?e.message:'unavailable';}
    }
    try{
        const product=m.symbol+'-USD',status=await fetchJSON(coinbase+product) as {id?:string;base_currency?:string;quote_currency?:string;status?:string;trading_disabled?:boolean}|null;
        if(status?.id!==product||status.base_currency!==m.symbol||status.quote_currency!=='USD'||status.status!=='online'||status.trading_disabled)throw new Error('Coinbase did not confirm an online exact USD product');
        const urls:string[]=[];
        for(let start=anchor-historyDays*DAY;start<anchor;start+=240*DAY)urls.push(coinbaseUrl(m.symbol,start,Math.min(anchor,start+240*DAY)));
        const blocks=await Promise.all(urls.map(async(url,i)=>{
            const start=anchor-(historyDays-i*240)*DAY,end=Math.min(anchor,start+240*DAY),rows=await fetchJSON(url);
            if(!Array.isArray(rows)||rows.length===0||rows.length>400)throw new Error('Coinbase returned an invalid daily page');
            return exchangeCandles(rows,start,end);
        }));
        const prices=contiguousTail(blocks.flat(),anchor,historyDays);
        if(prices.length<minimum)throw new Error('Coinbase lacked continuous closed candles through the latest cutoff');
        if(shorterTape&&prices.length<=shorterTape.prices.length)return shorterTape;
        return {prices,urls,provider:'Coinbase Exchange'};
    }catch(e){if(shorterTape)return shorterTape;throw new Error(krakenWhy+'. '+(e instanceof Error?e.message:'Coinbase unavailable')+'. No current complete price history was verified.');}
}
