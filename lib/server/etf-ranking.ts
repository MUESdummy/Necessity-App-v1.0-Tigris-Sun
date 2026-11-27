import { ETF_LISTINGS, listing, type ListedMarket, type MarketOption } from '../core/forecast-markets';
import { dailyFX, measuredTurnover } from '../core/etf-turnover';
import { DAY } from '../core/trial';
import { usPriceTape } from '../core/us-equity-tape';
import { cacheRead, boundedText } from './feeds';
import { getJSON } from './ent-data';

const ratesUrl='https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml';
export async function rankedETFs():Promise<MarketOption[]>{
    const anchor=Math.floor(Date.now()/DAY)*DAY, rows=(Object.keys(ETF_LISTINGS) as (keyof typeof ETF_LISTINGS)[]).map(symbol=>({
        symbol,name:ETF_LISTINGS[symbol],listingVenue:listing(symbol).venue,currency:listing(symbol).currency,
    }));
    const signal=AbortSignal.timeout(11_000);
    try{
        const result=await cacheRead('etf-turnover:v1:'+anchor,15*60_000,async()=>{
            const ratesPromise=(async()=>{
                try {
                    const r=await fetch(ratesUrl,{signal});
                    if(!r.ok)return [];
                    return dailyFX(await boundedText(r,400_000));
                }catch{return [];}
            })();
            const measured=await Promise.all(rows.map(async (row):Promise<MarketOption>=>{
                try {
                    const symbol:ListedMarket=row.symbol;
                    const url='https://query1.finance.yahoo.com/v8/finance/chart/'+symbol+'?range=3mo&interval=1d';
                    const tape=await usPriceTape(symbol,anchor,u=>getJSON(u,500_000,signal),30,url);
                    return {...row,...measuredTurnover(symbol,tape.prices,await ratesPromise)};
                }catch{return row;}
            }));
            return measured.sort((a,b)=>(b.medianDailyTurnoverUsd??-1)-(a.medianDailyTurnoverUsd??-1)||a.name.localeCompare(b.name));
        },signal);
        return result??rows;
    }catch{return rows;}
}
