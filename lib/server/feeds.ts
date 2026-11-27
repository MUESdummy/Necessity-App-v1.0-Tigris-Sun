import { boundedText } from './response-size';
export { boundedText, boundedBytes } from './response-size';
import { env } from 'cloudflare:workers';
import { db } from './db';
import { INSTRUMENTS, type Instrument } from '../core/research';
import { readSharedFeed } from './feed-cache';
export type Quote = {
    instrument: string;
    name?: string; unit?: string;
    price: number | null;
    source: string;
    sourceUrl: string;
    observedAt: string | null;
    fetchedAt: string;
    status: 'live' | 'stale' | 'unavailable';
    reason?: string;
};
export function cacheRead<T>(key:string,ttl:number,fetcher:()=>Promise<T>,signal?:AbortSignal) {
    return readSharedFeed(db(),key,ttl,fetcher,signal);
}
export async function fetchJSON(url: string) {
    const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(6500) });
    if (!response.ok)
        throw new Error('Data source returned HTTP ' + response.status);
    if (!response.headers.get('content-type')?.includes('json'))
        throw new Error('Data source returned a non-JSON response');
    const text = await boundedText(response);
    return JSON.parse(text);
}
export async function marketQuotes(): Promise<Quote[]> {
    const cryptoQuotes = await Promise.all((['BTC', 'ETH'] as const).map(async (instrument):Promise<Quote> => {
        const item = INSTRUMENTS[instrument], sourceUrl = `https://api.exchange.coinbase.com/products/${item.product}/ticker`;
        const cached = await cacheRead(`quote:${instrument}`, 30000, async () => {
            const quote = await fetchJSON(sourceUrl);
            const price = Number(quote.price);
            const observed = Date.parse(quote.time);
            if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(observed) || observed > Date.now() + 30000)
                throw new Error('Invalid quote');
            return { price, observedAt: quote.time, fetchedAt: new Date().toISOString() };
        });
        if (!cached)
            return { instrument, price: null, source: 'Coinbase Exchange', sourceUrl, observedAt: null, fetchedAt: new Date().toISOString(), status: 'unavailable', reason: 'The price feed is not responding.' };
        const fresh = Date.now() - Date.parse(cached.observedAt) <= 120000 && Date.now() - Date.parse(cached.fetchedAt) <= 90000;
        return { instrument, ...cached, source: 'Coinbase Exchange', sourceUrl, status: fresh ? 'live' : 'stale' };
    }));
    return [...cryptoQuotes, ...await otherMarkets()];
}
export async function newsDiscovery(instrument: Instrument) {
    const term = INSTRUMENTS[instrument].news;
    if (!term)
        return { articles: [], status: 'unavailable', fetchedAt: null, reason: 'A unique instrument must be resolved first.' };
    const query = new URLSearchParams({ query: term, mode: 'artlist', format: 'json', maxrecords: '8', sort: 'datedesc', timespan: '1d' });
    const cached = await cacheRead(`news:${instrument}`, 900000, async () => {
        const data = await fetchJSON(`https://api.gdeltproject.org/api/v2/doc/doc?${query}`);
        if (!Array.isArray(data.articles))
            throw new Error('Invalid articles');
        const articles = data.articles.filter((x: any) => typeof x.title === 'string' && typeof x.url === 'string' && x.url.startsWith('https://')).map((x: any) => ({ title: x.title.slice(0, 240), url: x.url, domain: x.domain, seenAt: x.seendate, sourceCountry: x.sourcecountry || null }));
        return { articles, fetchedAt: new Date().toISOString() };
    });
    return cached ? { ...cached, status: Date.now() - Date.parse(cached.fetchedAt) > 1800000 ? 'stale' : 'available', reason: 'Discovery only. Claims and publisher independence have not been verified.' } : { articles: [], status: 'unavailable', fetchedAt: null, reason: 'News discovery is currently unavailable.' };
}

async function otherMarkets():Promise<Quote[]> {
 const key=(env as unknown as {TWELVE_DATA_API_KEY?:string}).TWELVE_DATA_API_KEY;
 const items=[{symbol:'AAPL',name:'Apple',unit:'USD / share'},{symbol:'XAU/USD',name:'Gold · troy oz',unit:'USD / troy oz'},{symbol:'WTI/USD',name:'WTI crude · barrel',unit:'USD / barrel'}];
 return Promise.all(items.map(async item=>{
  const base={instrument:item.symbol,name:item.name,unit:item.unit,source:'Twelve Data',sourceUrl:'https://twelvedata.com',fetchedAt:new Date().toISOString()};
  if(!key)return {...base,price:null,status:'unavailable' as const,observedAt:null,reason:'A licensed market data connection is required.'};
  const data=await cacheRead('td:'+item.symbol,30000,async()=>{
   const q=await fetchJSON('https://api.twelvedata.com/quote?'+new URLSearchParams({symbol:item.symbol,apikey:key,timezone:'UTC'}));
   const price=Number(q.close),timestamp=Number(q.timestamp)*1000;
   if(!Number.isFinite(price)||price<=0||!Number.isFinite(timestamp)||timestamp<=0||timestamp>Date.now()+30000)throw new Error('Invalid quote');
   return {price,observedAt:new Date(timestamp).toISOString(),fetchedAt:new Date().toISOString()};
  });
  if(!data)return {...base,price:null,status:'unavailable' as const,observedAt:null,reason:'This symbol is unavailable on the connected data plan.'};
  return {...base,...data,status:(Date.now()-Date.parse(data.observedAt)<120000&&Date.now()-Date.parse(data.fetchedAt)<90000?'live':'stale') as 'live'|'stale'};
 }));
}
