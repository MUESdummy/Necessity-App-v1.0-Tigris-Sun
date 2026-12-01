import {publicFinanceCodeHash} from '../core/option-accuracy.ts';
import {checkedMarketFeed,currentObservation,copperScreensFromPublication,type MarketObservation,type MarketStatusFeed} from '../core/market-monitoring.ts';
import type {Market} from '../core/forecast-markets.ts';
import {boundedText} from './response-size.ts';
export type {MarketObservation} from '../core/market-monitoring.ts';

// Keep both transports inside the ticker's 14-second total deadline.
const endpoints=[
    {url:'https://raw.githubusercontent.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/weather-data/market-status.json',timeout:5000},
    {url:'https://api.github.com/repos/MUESdummy/Necessity-App-v1.0-Tigris-Sun/contents/market-status.json?ref=weather-data',timeout:8000},
];
export function marketFeedReader(request:typeof fetch=fetch,now:()=>number=Date.now){
    let cached:MarketStatusFeed|null=null,retryAfter=0,pending:Promise<MarketStatusFeed|null>|undefined;
    async function read(){
        for(const {url,timeout} of endpoints){
            try{
                const response=await request(url,{redirect:'manual',signal:AbortSignal.timeout(timeout),
                    headers:{accept:'application/vnd.github.raw+json','user-agent':'NecessityApp/1.0'}});
                if(!response.ok)continue;
                const data=await checkedMarketFeed(JSON.parse(await boundedText(response,400_000)),now());
                if(data.financeCodeHash!==publicFinanceCodeHash||now()-data.checkedAt>=24*3600000||
                    (cached&&data.checkedAt<cached.checkedAt))continue;
                cached=data;retryAfter=now()+5*60000;
                return cached;
            }catch{ /* The second transport serves the same checksummed publication. */ }
        }
        retryAfter=now()+60000;
        return cached&&now()-cached.checkedAt<=24*3600000?cached:null;
    }
    return async()=>{
        if(now()<retryAfter)return cached&&now()-cached.checkedAt<=24*3600000?cached:null;
        pending??=read().finally(()=>{pending=undefined;});
        return pending;
    };
}
export const readPublicFeed=marketFeedReader((input,init)=>fetch(input,init),()=>Date.now());
export async function latestCopperScreens(){
    const feed=await readPublicFeed();
    return copperScreensFromPublication(feed,Date.now());
}
export async function latestMarketObservations(symbols:Market[]):Promise<Partial<Record<Market,MarketObservation>>>{
    if(!symbols.length)return {};
    const feed=await readPublicFeed(),result:Partial<Record<Market,MarketObservation>>={};
    if(feed)for(const id of new Set(symbols)){
        const observation=currentObservation(id,feed,Date.now());
        if(observation)result[id]=observation;
    }
    return result;
}
export async function latestMarketStatus(id:Market){
    const feed=await readPublicFeed();
    const row=feed?.markets[id];
    if(!feed||!row)return null;
    const m=row.lastMeasured;
    return {checkedAt:feed.checkedAt,status:row.status,reason:row.reason,
        measured:m?.financeCodeHash===feed.financeCodeHash?{hits:m.hits,cases:m.cases,jointHits:m.jointHits,checkedAt:m.observation.checkedAt}:null};
}
