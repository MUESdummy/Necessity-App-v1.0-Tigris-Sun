import { isMarket, isListedMarket, type Market } from './forecast-markets.ts';
import { outcomeVenue } from './forecast-outcome.ts';
import { isCheckedUSListing, nasdaqHistoryUrl, type PriceCrossCheck } from './nasdaq-close-check.ts';
import { copperConfidence } from './copper-confidence.ts';
import { HORIZON } from './market-horizon.ts';
import { MAX_SPLIT_CASES, type RollingOrigins } from './ent-forecast.ts';
import { listingReference, shiftListingSession } from './listing-sessions.ts';
import { DAY } from './trial.ts';
import {measuredCopperState,type CopperScreens} from './copper-availability.ts';
import {coinbaseUrl} from './price-tape.ts';

export const marketStatusURL='https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/weather-data/market-status.json';
export type MarketObservation={
    instrument:Market;referenceAt:number;referencePrice:number;venue:string;sourceUrl:string;checkedAt:number;
    barDate:string;state?:string;ratio?:number;threshold?:number;memory?:number;
};
export type MarketMeasurement={
    horizon:typeof HORIZON;rollingOrigins:RollingOrigins;confidenceScore:number|null;
    financeCodeHash:string;hits:number;cases:number;jointHits:number;copperEligible:boolean;through:string;
    tapeHash:string;receiptHash:string;observation:MarketObservation;sourceConfirmation?:PriceCrossCheck;
};
export type MarketStatus={status:'measured'|'unavailable';reason?:string;lastMeasured?:MarketMeasurement};
export type MarketStatusFeed={schema:2;checkedAt:number;financeCodeHash:string;markets:Partial<Record<Market,MarketStatus>>};
const hash=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export async function marketFeedHash(feed:MarketStatusFeed){
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(feed)));
    return [...new Uint8Array(bytes)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
export function validMeasurement(id:Market,value:unknown,at:number):value is MarketMeasurement{
    const m=value as MarketMeasurement|null;
    if(!m||!hash(m.financeCodeHash)||!hash(m.receiptHash)||!hash(m.tapeHash)||
        !Number.isSafeInteger(m.cases)||m.cases<12||m.cases>MAX_SPLIT_CASES||!Number.isSafeInteger(m.hits)||m.hits<0||m.hits>m.cases||
        !Number.isSafeInteger(m.jointHits)||m.jointHits<0||m.jointHits>m.hits||m.horizon!==HORIZON||
        typeof m.through!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(m.through))return false;
    const r=m.rollingOrigins;
    if(!r||!Number.isSafeInteger(r.count)||r.count<1||r.count>256||!Number.isSafeInteger(r.jointHits)||r.jointHits<0||r.jointHits>r.count||
        !Number.isSafeInteger(r.firstOrigin)||!Number.isSafeInteger(r.lastOrigin)||r.firstOrigin>r.lastOrigin||
        r.firstOrigin%DAY!==0||r.lastOrigin%DAY!==0||r.lastOrigin+HORIZON*DAY>Date.parse(m.through)||
        r.lastOrigin-r.firstOrigin<(r.count-1)*DAY||
        ![r.pointErrorPercent,r.matchedPointErrorPercent,r.noChangePointErrorPercent].every(n=>Number.isFinite(n)&&n>=0))return false;
    const decision=copperConfidence(m.jointHits,m.cases,r);
    if(m.copperEligible!==decision.eligible||m.confidenceScore!==decision.confidenceScore)return false;
    const o=m.observation;
    if(!o||o.instrument!==id||!Number.isSafeInteger(o.referenceAt)||o.referenceAt<=0||o.referenceAt%DAY!==0||
        !Number.isSafeInteger(o.checkedAt)||o.checkedAt<o.referenceAt||o.checkedAt>at||
        !Number.isFinite(o.referencePrice)||o.referencePrice<=0||
        typeof o.venue!=='string'||typeof o.sourceUrl!=='string'||o.sourceUrl.length>1500||
        o.barDate!==new Date(o.referenceAt-DAY).toISOString().slice(0,10)||
        !(Date.parse(m.through)<=o.referenceAt)||
        outcomeVenue({instrument:id,historyUrl:o.sourceUrl,historyProvider:o.venue})!==o.venue)return false;
    try{
        const url=new URL(o.sourceUrl);
        if(url.username||url.password||url.hash)return false;
        const anchor=Math.floor(o.checkedAt/DAY)*DAY;
        if(o.referenceAt!==(isListedMarket(id)?listingReference(id,anchor):anchor))return false;
        if(isCheckedUSListing(id)){
            const cross=m.sourceConfirmation,last=o.referenceAt-DAY;
            if(!cross||cross.source!=='Nasdaq'||cross.url!==nasdaqHistoryUrl(id,last)||cross.sessions!==10||
                !Number.isFinite(cross.maxDifferenceUsd)||cross.maxDifferenceUsd<0||cross.maxDifferenceUsd>.01)return false;
            if(cross.publicCopy){
                const copy=cross.publicCopy,captured=Date.parse(copy.capturedAt);
                if(copy.url!=='https://raw.githubusercontent.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/weather-data/market-nasdaq.json'||
                    !hash(copy.sha256)||!Number.isFinite(captured)||new Date(captured).toISOString()!==copy.capturedAt||
                    captured<Date.parse(cross.through)+DAY||captured>o.checkedAt||o.checkedAt-captured>=2*DAY)return false;
            }
            const through=Date.parse(cross.through);
            if((through!==last&&through!==shiftListingSession('US',last,-1))||
                Date.parse(cross.from)!==shiftListingSession('US',through,-9))return false;
        }
    }catch{return false;}
    // Schema 2 reports the same state bounds required when a forecast is issued.
    return typeof o.ratio==='number'&&Number.isFinite(o.ratio)&&o.ratio>0&&
        typeof o.threshold==='number'&&Number.isFinite(o.threshold)&&o.threshold>1&&
        typeof o.memory==='number'&&Math.abs(o.memory)<=1;
}
/** Multi-page Coinbase receipts keep the oldest request first. Link directly
 * to the measured day without changing the published receipt or its hash. */
export function measuredCloseUrl(id:Market,o:Pick<MarketObservation,'referenceAt'|'sourceUrl'|'venue'>){
    return o.venue==='Coinbase Exchange'?coinbaseUrl(id,o.referenceAt-DAY,o.referenceAt):o.sourceUrl;
}
export async function checkedMarketFeed(envelope:{feed:MarketStatusFeed;sha256:string},now:number){
    const f=envelope?.feed;
    if(!f||f.schema!==2||!hash(f.financeCodeHash)||!Number.isSafeInteger(f.checkedAt)||f.checkedAt<=0||f.checkedAt>now||
        !f.markets||typeof f.markets!=='object'||Array.isArray(f.markets)||await marketFeedHash(f)!==envelope.sha256)throw Error('Invalid financial publication.');
    for(const [id,row] of Object.entries(f.markets)){
        if(!isMarket(id)||!row||!['measured','unavailable'].includes(row.status)||
            (row.status==='unavailable'&&(typeof row.reason!=='string'||row.reason.length>240||!row.reason.trim()))||
            (row.status==='measured'&&(!row.lastMeasured||row.lastMeasured.financeCodeHash!==f.financeCodeHash))||
            (row.lastMeasured&&!validMeasurement(id,row.lastMeasured,f.checkedAt)))throw Error('Invalid market publication row: '+id);
    }
    return f;
}
export function currentObservation(id:Market,feed:MarketStatusFeed,now:number){
    const row=feed.markets[id],o=row?.lastMeasured?.observation;
    if(!o||row?.status!=='measured'||now<feed.checkedAt||now-feed.checkedAt>24*3600000||now-o.checkedAt>24*3600000)return;
    const anchor=Math.floor(now/DAY)*DAY;
    try{if(o.referenceAt!==(isListedMarket(id)?listingReference(id,anchor):anchor))return;}catch{return;}
    const {instrument,referenceAt,referencePrice,barDate,venue,checkedAt,ratio,threshold,memory}=o;
    return {instrument,referenceAt,referencePrice,barDate,venue,sourceUrl:measuredCloseUrl(id,o),checkedAt,ratio,threshold,memory};
}

export function copperScreensFromPublication(feed:MarketStatusFeed|null,now:number):CopperScreens {
    const result:CopperScreens={};
    if(!feed||feed.checkedAt>now||now-feed.checkedAt>=DAY)return result;
    for(const [symbol,row] of Object.entries(feed.markets)){
        if(!isMarket(symbol)||!row)continue;
        const observed=currentObservation(symbol,feed,now);
        const checkedAt=observed?.checkedAt??feed.checkedAt;
        const validUntil=Math.min(checkedAt+DAY,Math.floor(now/DAY)*DAY+DAY);
        let state:NonNullable<CopperScreens[Market]>['state']='unavailable';
        if(observed&&row.lastMeasured)state=measuredCopperState(row.lastMeasured.copperEligible,row.lastMeasured.confidenceScore);
        else if(row.status==='measured')state='awaiting-check';
        else if(row.status==='unavailable'&&Math.floor(feed.checkedAt/DAY)===Math.floor(now/DAY)){
            if(row.reason==='Below the live liquidity threshold.')state='low-turnover';
            if(row.reason==='Too little verified price history for separate training, range checks and testing.')state='short-history';
        }
        result[symbol]={checkedAt,validUntil,state};
    }
    return result;
}
