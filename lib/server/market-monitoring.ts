import archived from '../../public/validation/market-accuracy-2026-12-02.json' with {type:'json'};
import {isMarket} from '../core/forecast-markets.ts';
import {ENT_MODEL,THEORY_REVISION} from '../core/ent-forecast.ts';
import {currentCopperScreens} from '../core/copper-availability.ts';
import {publicFinanceCodeHash} from '../core/option-accuracy.ts';
import {checkedMarketFeed,validMeasurement,currentObservation,copperScreensFromPublication,type MarketObservation,type MarketStatusFeed} from '../core/market-monitoring.ts';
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
type ArchivedEdition={checkedOn:string;financeModel:string;theoryRevision:string;financeCodeHash:string;
    replay?:{lastRetrievedAt:string};options:Record<string,unknown>};

/** Use only same-day, still-current measured closes for discovery while the data branch changes editions.
 * Every reservation continues to require the signed-in user's fresh server quote. */
export function catalogCopperScreens(feed:MarketStatusFeed|null,now:number,edition:ArchivedEdition=archived){
    const current=feed?.financeCodeHash===publicFinanceCodeHash?copperScreensFromPublication(feed,now):{};
    const captured=Date.parse(edition.replay?.lastRetrievedAt??'');
    if(edition.checkedOn!==new Date(now).toISOString().slice(0,10)||edition.financeCodeHash!==publicFinanceCodeHash||
       edition.financeModel!==ENT_MODEL||edition.theoryRevision!==THEORY_REVISION||!Number.isFinite(captured)||
       captured>now||new Date(captured).toISOString().slice(0,10)!==edition.checkedOn)return current;
    const local:MarketStatusFeed={schema:2,financeCodeHash:edition.financeCodeHash,checkedAt:captured,markets:{}};
    for(const [symbol,raw] of Object.entries(edition.options)){
        if(!isMarket(symbol)||!raw||typeof raw!=='object'||!('metric' in raw)||raw.metric!=='range-coverage')continue;
        const measurement={...raw,financeCodeHash:edition.financeCodeHash};
        if(!validMeasurement(symbol,measurement,now))continue;
        local.markets[symbol]={status:'measured',lastMeasured:measurement};
    }
    return currentCopperScreens(copperScreensFromPublication(local,now),current,now);
}

export async function latestCopperScreens(){
    return catalogCopperScreens(await readPublicFeed(),Date.now());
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
        measured:m?.financeCodeHash===feed.financeCodeHash?{hits:m.hits,cases:m.cases,jointHits:m.jointHits,studies:m.rollingOrigins.count,confidenceScore:m.confidenceScore,checkedAt:m.observation.checkedAt}:null};
}
