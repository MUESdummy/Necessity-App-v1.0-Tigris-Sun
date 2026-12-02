import { cacheRead, boundedText, boundedBytes } from './feeds';
import { db } from './db';
import { readSharedFeedGroup } from './feed-cache';
import { sha256 } from '../core/analysis';
import { DAY } from '../core/trial';
import { EXCHANGE, MARKETS, VERIFIED_MARKETS, isListedMarket, isMarket, type Market, type MarketOption } from '../core/forecast-markets';
import { EXTENDED_CANDLE_DAYS, verifiedPriceTape } from '../core/price-tape';
import { HttpError } from './http';
import { gprPoints } from '../core/gpr';
import { surveyPoints } from '../core/eu-survey';
import { EU_SURVEY, GEOPOLITICS, STABLES, FRED_LENSES, orderedSeries, dateUTC, sourceNumber, type Point, type LensData } from '../core/forecast-evidence';
import { attentionPoints, transactionPoints, marketLenses, type MarketLens } from '../core/market-sources';
export { marketLenses };

const HOUR=3600000;
const PARALLEL=5;
const listedLookback=1670;
const ttl=4*HOUR;
const PRODUCTS_URL=`${EXCHANGE}/AssetPairs`;
type MarketPair=MarketOption&{pair:string;key:string};
const isoDay=(t:number)=>new Date(t).toISOString().slice(0,10);


async function dataText(url: string, media: 'json'|'csv', limit?: number, signal?:AbortSignal) {
    const response=await fetch(url,{headers:{Accept:media==='json'?'application/json':'text/csv, text/plain;q=0.8', 'User-Agent':'NecessityResearchDemo/1.0 (https://necessity-markets.c9f6jspny4.chatgpt.site; public data research)'},signal:signal?AbortSignal.any([signal,AbortSignal.timeout(7500)]):AbortSignal.timeout(7500)});
    if(!response.ok)throw new Error('Upstream status '+response.status);
    const ct=response.headers.get('content-type')??'';
    const declaredTextJSON=url.startsWith('https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?')&&ct.includes('text/html');
    if(media==='json'&&!ct.includes('json')&&!declaredTextJSON)throw new Error('Upstream response is not JSON');
    if(media==='csv'&&ct.includes('html'))throw new Error('Upstream response is not CSV');
    return boundedText(response,limit);
}
export async function getJSON(url:string, limit?:number, signal?:AbortSignal):Promise<unknown>{return JSON.parse(await dataText(url,'json',limit,signal));}
async function load<T>(key:string, ms:number, fn:()=>Promise<T>,signal?:AbortSignal):Promise<T|null>{
    return cacheRead(`ent-v1:${key}`,ms,async()=>{
        try {return await fn();}
        catch(e){console.warn('ENT source failed',key,e instanceof Error?e.message.slice(0,110):'unknown');throw e;}
    },signal);
}

type KrakenEnvelope = { error?: unknown; result?: Record<string,unknown> };
function krakenResult(data: unknown) {
    const {error,result}=data as KrakenEnvelope;
    if(!Array.isArray(error)||error.length||!result||typeof result!=='object')throw new Error('Kraken did not confirm the requested pair data');
    return result;
}
export async function activeMarkets(signal?:AbortSignal):Promise<MarketPair[]> {
    const rows=await load('kraken-markets',300000,async()=>{
        const active=krakenResult(await getJSON(PRODUCTS_URL,4_000_000,signal));
        const byMarket=new Map<Market,MarketPair>();
        for (const [key,value] of Object.entries(active)) {
            const p=value as {status?:string;wsname?:string;altname?:string};
            if(p?.status!=='online'||typeof p.wsname!=='string'||typeof p.altname!=='string'||!(/^[A-Z0-9]{4,24}$/.test(p.altname)))continue;
            const [base,quote]=p.wsname.split('/'), symbol=base==='XBT'?'BTC':base==='XDG'?'DOGE':base;
            if(quote!=='USD'||!isMarket(symbol))continue;
            byMarket.set(symbol,{symbol,name:MARKETS[symbol],pair:p.altname,key});
        }
        const list=Object.keys(MARKETS).map(s=>byMarket.get(s as Market)).filter((p):p is MarketPair=>!!p);
        if(!list.length)throw new Error('No supported USD products are online');
        return {list,retrievedAt:Date.now()};
    },signal);
    return rows&&Date.now()-rows.retrievedAt<=30*60000?rows.list.filter(m=>VERIFIED_MARKETS.has(m.symbol)):[];
}
export async function marketHistory(market:MarketPair,anchor:number,signal?:AbortSignal) {
    let cause:unknown;
    const fetched=await load(`verified-usd-tape-v3:${market.symbol}:${anchor}`,ttl,async()=>{
        try{return await verifiedPriceTape(market,anchor,url=>getJSON(url,undefined,signal),EXTENDED_CANDLE_DAYS);}
        catch(e){cause=e;throw e;}
    },signal);
    if(!fetched || fetched.prices.at(-1)?.at!==anchor-DAY)throw new HttpError(503,cause instanceof Error?cause.message:'Current exchange price history is being refreshed or the exchange temporarily declined access. Retry shortly; no copper was used.');
    return fetched;
}

function pointsBetween(points: Point[], start:number, anchor:number, minimum=300) {
    const p=orderedSeries(points).filter(p=>p.at>=start&&p.at<anchor);
    if(p.length<minimum)throw new Error('Too few source observations for a historical test');
    return p;
}
function csvPoints(text:string,id:string,field:string='observation_date') {
    const rows=text.trim().replace(/^\uFEFF/,'').split(/\r?\n/);
    const split=(r:string)=>r.split(',').map(s=>s.trim().replace(/^"|"$/g,''));
    const h=split(rows.shift()??''), i=h.indexOf(id),j=h.findIndex(c=>c.toLowerCase()===field||c.toLowerCase()==='date');
    if(i===-1||j===-1)throw new Error('CSV header does not match the requested series');
    const points:Point[]=[];
    for(const row of rows){
        const r=split(row),v=r[i];
        if(!v||v==='.'||v==='NA')continue;
        const d=r[j],us=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d);
        points.push({at:dateUTC(us?`${us[3]}-${us[1]}-${us[2]}`:d),value:sourceNumber(v)});
    }
    return points;
}

async function getLens(lens:MarketLens, anchor:number, lookback:number, signal?:AbortSignal):Promise<LensData> {
    const start=anchor-(lookback+(lens.id===EU_SURVEY.id?790:0))*DAY;
    try{
        let points:Point[], url:string, provider=lens.provider, sourceUrl=lens.sourceUrl;
        if(FRED_LENSES.some(l=>l.id===lens.id)) {
            const readFred=async(from:number)=>{
                const url='https://fred.stlouisfed.org/graph/fredgraph.csv?'+new URLSearchParams({id:lens.id,cosd:isoDay(from),coed:isoDay(anchor-DAY)});
                return {url,points:csvPoints(await dataText(url,'csv',undefined,signal),lens.id)};
            };
            try {
                ({url,points}=await readFred(start));
            } catch(error) {
                signal?.throwIfAborted();
                if(lens.id==='VIXCLS'){
                    url='https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv';
                    points=csvPoints(await dataText(url,'csv',undefined,signal),'CLOSE');provider='Cboe (direct)';sourceUrl='https://www.cboe.com/tradable_products/vix/vix_historical_data/';
                } else if(lookback<listedLookback) {
                    // The same series may be available for the longer exchange-session request.
                    // pointsBetween still enforces this forecast's original observation window.
                    ({url,points}=await readFred(anchor-listedLookback*DAY));
                } else throw error;
            }
        } else if(lens.id===EU_SURVEY.id) {
            url='https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/ei_bsco_m?'+new URLSearchParams({lang:'EN',freq:'M',indic:'BS-CSMCI',s_adj:'SA',unit:'BAL',geo:'EU27_2020',sinceTimePeriod:isoDay(start).slice(0,7)});
            points=surveyPoints(await getJSON(url,undefined,signal));
        } else if(lens.id===GEOPOLITICS.id) {
            url='https://www.matteoiacoviello.com/gpr_files/data_gpr_daily_recent.dta';
            const response=await fetch(url,{headers:{Accept:'application/octet-stream, */*;q=0.1'},signal:signal?AbortSignal.any([signal,AbortSignal.timeout(8500)]):AbortSignal.timeout(8500)});
            if(!response.ok)throw new Error('Geopolitical risk source returned '+response.status);
            points=gprPoints(await boundedBytes(response,4_000_000),start,anchor);
        } else if(lens.activityAsset) {
            url='https://community-api.coinmetrics.io/v4/timeseries/asset-metrics?'+new URLSearchParams({assets:lens.activityAsset,metrics:'TxCnt',frequency:'1d',start_time:isoDay(start),end_time:isoDay(anchor-DAY),page_size:'1000'});
            try {
                points=transactionPoints(await getJSON(url,undefined,signal),lens.activityAsset);
            } catch(e) {
                if(lens.activityAsset!=='btc')throw e;
                url='https://api.blockchain.info/charts/n-transactions?timespan=4years&format=json&sampled=false';
                const raw=await getJSON(url,undefined,signal) as {values?:Array<{x:number;y:number}>};
                if(!Array.isArray(raw.values))throw new Error('Invalid blockchain chart');
                points=raw.values.map(p=>{
                    const count=sourceNumber(p.y);
                    if(!Number.isSafeInteger(count)||count<0)throw new Error('Invalid blockchain transaction count');
                    return {at:sourceNumber(p.x)*1000,value:count};
                });
                provider=lens.id==='btc-market-transactions'?'Blockchain.com (BTC market proxy)':'Blockchain.com (BTC)';sourceUrl='https://www.blockchain.com/explorer/charts/n-transactions';
            }
        } else if(lens.id===STABLES.id) {
            url='https://stablecoins.llama.fi/stablecoincharts/all';
            const raw=await getJSON(url,4_000_000,signal);
            if(!Array.isArray(raw))throw new Error('Invalid stablecoin supply chart');
            points=raw.filter(r=>r?.totalCirculating?.peggedUSD!=null).map(r=>{
                const supply=sourceNumber(r.totalCirculating.peggedUSD);
                if(!(supply>=0))throw new Error('Invalid stablecoin supply');
                return {at:sourceNumber(r.date)*1000,value:supply};
            });
        } else if(lens.attentionArticle) {
            const day=(t:number)=>isoDay(t).replaceAll('-','');
            url=`https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia.org/all-access/user/${encodeURIComponent(lens.attentionArticle)}/daily/${day(start)}/${day(anchor-DAY)}`;
            points=attentionPoints(await getJSON(url,undefined,signal),lens.attentionArticle);
        } else throw new Error('Unknown evidence source');
        points=pointsBetween(points,start,anchor,lens.id==='ICSA'?90:lens.id===EU_SURVEY.id?46:300);
        return {lens:{...lens,provider,sourceUrl},points,retrievedAt:Date.now(),requestUrl:url,fingerprint:await sha256(points)};
    }catch(error){
        console.warn('ENT source failed',lens.id,error instanceof Error?error.message.slice(0,110):'unknown');
        throw error;
    }
}

export async function collectLenses(anchor:number,onBatch:(complete:number,available:number)=>Promise<void>, lenses: readonly MarketLens[] = marketLenses('BTC'), symbol:Market='BTC', signal?:AbortSignal) {
    const gathered:Array<LensData|null>=[];
    for(let i=0;i<lenses.length;i+=PARALLEL){
        signal?.throwIfAborted();
        const lookback=isListedMarket(symbol)?listedLookback:EXTENDED_CANDLE_DAYS+40;
        const wave=new Map(lenses.slice(i,i+PARALLEL).map(lens=>[`ent-v1:verified-series-v2:${lens.id}:${anchor}:${lookback}`,lens]));
        const rows=await readSharedFeedGroup(db(),[...wave.keys()],ttl,key=>getLens(wave.get(key)!,anchor,lookback,signal),signal);
        gathered.push(...rows);
        await onBatch(gathered.length,gathered.filter(Boolean).length);
    }
    return gathered.filter((v):v is LensData=>v!==null);
}
