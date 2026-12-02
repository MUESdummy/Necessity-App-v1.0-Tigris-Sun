import { listingSession, shiftListingSession, type SessionCalendar } from './listing-sessions.ts';
import { DAY } from './trial.ts';

export const MIN_DOMAINS = 10;
export const MIN_CONTIGUOUS_FEATURES = 612;
export const HISTORY_DAYS = 720;
export const LOOKBACK = 84;
export const CHANGE_DAYS = 14;
export {HORIZON} from './market-horizon.ts';
import {HORIZON, type MarketHorizon} from './market-horizon.ts';
export type Point = { at: number; value: number };
/** `at` is UTC midnight at the beginning of the bucket. */
export type MarketDay = { at: number; close: number; high: number; low: number; volume: number };
export type Lens = { id: string; domain: string; family: string; provider: string; sourceUrl: string; lag: number; maxDelay: number; mode: 'log' | 'diff' | 'level' | 'monthly-survey'; sign: 1 | -1; interpretation: string };
const fred = (id: string, domain: string, family: string, lag: number, mode: Lens['mode'], sign: Lens['sign'], provider: string, interpretation: string): Lens => ({ id, domain, family, provider: `${provider} via FRED`, sourceUrl: 'https://fred.stlouisfed.org/series/' + id, lag, maxDelay: 12, mode, sign, interpretation });
// H.10 is released weekly. Both bilateral FX quotes share a dollar family with the broad index.
const euro = fred('DEXUSEU','Euro-area FX transmission','dollar',9,'log',1,'Federal Reserve H.10','USD per euro: euro strength proxies easier external dollar conditions, not European growth.');
const yen = fred('DEXJPUS','Japanese FX transmission','dollar',9,'log',-1,'Federal Reserve H.10','JPY per USD: yen depreciation proxies dollar strength. A safe-haven yen can behave differently.');
const claims = {...fred('ICSA','US household labor stress','households',7,'log',-1,'US Department of Labor','Initial unemployment insurance claims proxy US job separation and household stress; coverage excludes many workers.'),maxDelay:10};
export const GEOPOLITICS: Lens = {id:'GPRD',domain:'Global geopolitical risk coverage',family:'geopolitics',provider:'Dario Caldara & Matteo Iacoviello (CC BY)',sourceUrl:'https://www.matteoiacoviello.com/gpr.htm',lag:9,maxDelay:10,mode:'level',sign:-1,interpretation:'Share of newspaper coverage involving adverse geopolitical events. It measures reported attention to risk, not conflict likelihood or unbiased severity.'};
export const EU_SURVEY: Lens = {id:'EU-CONSUMER',domain:'EU household expectations',family:'households',provider:'European Commission DG ECFIN via Eurostat',sourceUrl:'https://ec.europa.eu/eurostat/databrowser/view/ei_bsco_m/default/table?lang=en',lag:7,maxDelay:35,mode:'monthly-survey',sign:1,interpretation:'Monthly survey balance for consumers in the EU27. It measures responses about households and the economy; it is not a global population survey.'};
export const CROSS_MARKET_LENSES: readonly Lens[]=[euro,yen,claims,GEOPOLITICS,EU_SURVEY];
export const FRED_LENSES: readonly Lens[] = [
    euro, yen, claims,
    fred('SP500', 'Equity demand', 'risk', 2, 'log', 1, 'S&P Dow Jones Indices', 'Rising large-cap equity prices proxy risk appetite.'),
    fred('VIXCLS', 'Option-implied volatility', 'risk', 2, 'level', -1, 'Cboe', 'An unusually high VIX proxies stress in the equity options market.'),
    fred('DGS2', 'Short-term rate expectations', 'rates', 4, 'diff', -1, 'Federal Reserve', 'Rising two-year yields proxy tighter expected financial conditions.'),
    fred('T10Y2Y', 'Yield curve', 'rates', 4, 'diff', 1, 'Federal Reserve', 'A steepening 10y–2y curve is treated as a hypothesis of easing relative funding pressure.'),
    fred('DTWEXBGS', 'US dollar strength', 'dollar', 9, 'log', -1, 'Federal Reserve', 'A stronger broad dollar proxies tighter external financial conditions.'),
    fred('BAMLH0A0HYM2', 'Corporate credit risk', 'risk', 4, 'diff', -1, 'ICE Data Indices', 'Widening high-yield spreads proxy rising credit stress.'),
    fred('DCOILWTICO', 'Energy costs', 'energy', 7, 'log', -1, 'US Energy Information Administration', 'Faster crude price rises proxy an input-cost shock; they can also reflect demand.'),
    fred('T5YIE', 'Inflation expectations', 'rates', 4, 'diff', -1, 'St. Louis Fed', 'Higher breakeven inflation proxies tightening risk; the risk premium also moves it.'),
    fred('SOFR', 'Secured funding', 'dollar', 4, 'diff', -1, 'New York Fed', 'Rising secured overnight funding rates proxy more expensive dollar funding.'),
];
export const ONCHAIN: Lens = {id:'btc-transactions',domain:'Blockchain settlement activity',family:'crypto-use',provider:'Coin Metrics Community (BTC)',sourceUrl:'https://docs.coinmetrics.io/api-reference',lag:3,maxDelay:7,mode:'log',sign:1,interpretation:'Bitcoin transaction count proxies network use, not unique humans or the selected asset’s own usage.'};
export const STABLES: Lens = {id:'stablecoins',domain:'Stablecoin supply',family:'crypto-liquidity',provider:'DefiLlama',sourceUrl:'https://defillama.com/stablecoins',lag:3,maxDelay:7,mode:'log',sign:1,interpretation:'Growth in outstanding USD-pegged units proxies settlement capacity, not deployable buy orders.'};
export const ATTENTION: Lens = {id:'btc-attention',domain:'Public attention',family:'crypto-use',provider:'Wikimedia Pageviews (Bitcoin)',sourceUrl:'https://wikitech.wikimedia.org/wiki/Analytics/AQS/Pageviews',lag:4,maxDelay:7,mode:'log',sign:1,interpretation:'Human-classified Bitcoin page views proxy attention. Attention can rise on negative news.'};
export const LENSES: readonly Lens[] = [...FRED_LENSES, GEOPOLITICS, EU_SURVEY, ONCHAIN, STABLES, ATTENTION];
export type LensData = { lens: Lens; points: Point[]; retrievedAt: number; requestUrl: string; fingerprint: string };
export type UsedLens = Lens & { count: number; latest: number; value: number; score: number; requestUrl: string; retrievedAt: number; fingerprint: string };
export type DailyFeatures = { at: number; block: number; close: number; scale: number; x: number[]; trend: number; stress: number; scores: number[]; support: number; disruption: number; tau: number };

export function dateUTC(value: string) {
    const at = /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(value + 'T00:00:00Z') : NaN;
    return Number.isFinite(at) && new Date(at).toISOString().slice(0,10) === value ? at : NaN;
}
/** Providers use both JSON numbers and decimal strings. Other JSON types are never observations. */
export function sourceNumber(value: unknown): number {
    if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
    if (typeof value !== 'string' || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value)) return NaN;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : NaN;
}
export function orderedSeries(input: Point[]) {
    const seen = new Map<number, number>();
    for (const {at, value} of input) {
        if (!Number.isSafeInteger(at) || at % DAY !== 0 || !Number.isFinite(value)) throw new Error('Invalid source timestamp or value');
        if (seen.has(at) && seen.get(at) !== value) throw new Error('Conflicting source observations');
        seen.set(at, value);
    }
    return [...seen].sort((a,b)=>a[0]-b[0]).map(([at,value])=>({at,value}));
}
export function exchangeCandles(raw: unknown, lo: number, hi: number): MarketDay[] {
    if (!Array.isArray(raw)) throw new Error('Exchange candle response was not an array');
    if (raw.length>2200) throw new Error(`Exchange response contained ${raw.length} candles, exceeding the processing limit`);
    const out: MarketDay[]=[];
    for (const row of raw) {
        if (!Array.isArray(row) || row.length < 6) throw new Error('Incomplete exchange candle');
        const [t, low, high, open, close, volume] = row.slice(0,6).map(sourceNumber);
        const at = t * 1000;
        if (!Number.isSafeInteger(at) || at % DAY !== 0) throw new Error('Invalid exchange timestamp');
        if (at < lo || at >= hi) continue;
        if (![low,high,open,close,volume].every(Number.isFinite) || !(low > 0 && high >= Math.max(low, open, close) && Math.min(open, close) >= low && volume > 0)) throw new Error('Invalid completed exchange prices');
        out.push({at,close,high,low,volume});
    }
    return out;
}
export function contiguousTail(input: MarketDay[], closeTime: number, limit = HISTORY_DAYS) {
    const rows = new Map<number, MarketDay>();
    for (const p of input) {
        const old = rows.get(p.at);
        if (old && (old.close !== p.close || old.high !== p.high || old.low !== p.low || old.volume !== p.volume)) throw new Error('Conflicting exchange buckets');
        rows.set(p.at,p);
    }
    const result: MarketDay[]=[];
    for(let t=closeTime-DAY;result.length<limit;t-=DAY){const row=rows.get(t);if(!row)break;result.push(row);}
    return result.reverse();
}
export const clip = (x: number, limit = 3) => Math.min(limit, Math.max(-limit, x));
export const mean = (x: number[]) => x.reduce((a,b)=>a+b,0)/x.length;
/** Normalization uses strictly prior measurements. Missing data never becomes zero. */
export function trailingScores(values: (number|null)[]) {
    let sum=0,sum2=0,n=0;
    return values.map((v,i)=>{
        const after = v!==null && n>=LOOKBACK-6 ? clip((v-sum/n)/Math.max(1e-6, Math.sqrt(Math.max(0,sum2/n-(sum/n)**2)))) : null;
        if (v!==null){sum+=v;sum2+=v*v;n++;}
        if(i>=LOOKBACK){const old=values[i-LOOKBACK];if(old!==null){sum-=old;sum2-=old*old;n--;}}
        return after;
    });
}
export function alignLens(data: LensData, times: number[]) {
    const {lens,points}=data;
    let j=-1;
    const aligned = times.map(t=>{
        const cut=t-lens.lag*DAY;
        while (j+1<points.length && points[j+1].at<=cut)j++;
        const p=points[j];
        return p && cut-p.at<=lens.maxDelay*DAY ? p : null;
    });
    if(lens.mode==='monthly-survey'){
        // A monthly release is one observation, even if it remains in force for many daily origins.
        const releases=new Map<number,number>();
        for(let i=24;i<points.length;i++){
            const prior=points.slice(i-24,i);
            if(points[i].at-prior[0].at>765*DAY)continue;
            const avg=mean(prior.map(p=>p.value)),sd=Math.sqrt(mean(prior.map(p=>(p.value-avg)**2)));
            releases.set(points[i].at,clip((points[i].value-avg)/Math.max(1e-6,sd))*lens.sign);
        }
        return {aligned,scores:aligned.map(p=>p?releases.get(p.at)??null:null)};
    }
    const raw=aligned.map((p,i)=>{
        if (!p) return null;
        if (lens.mode==='level')return p.value;
        const prior=aligned[i-CHANGE_DAYS];
        if(!prior)return null;
        if(lens.mode==='diff')return p.value-prior.value;
        return p.value>0&&prior.value>0?Math.log(p.value/prior.value):null;
    });
    return { aligned, scores: trailingScores(raw).map(x=>x===null?null:x*lens.sign) };
}
/** Combine within related families before balancing support and stress. */
export function entState(trend: number, liquidity: number, stress: number, scores: number[], family: string[]) {
    const groups=new Map<string,number[]>();
    groups.set('spot',[trend,liquidity]);
    scores.forEach((score,i)=>{const a=groups.get(family[i])??[];a.push(score);groups.set(family[i],a);});
    const blocks=[...groups.values()].map(mean);
    const support=.2+mean(blocks.map(z=>Math.max(0,z)/3));
    const average=mean(blocks);
    const dispersion=Math.sqrt(mean(blocks.map(z=>(z-average)**2)))/3;
    const disruption=.2+mean(blocks.map(z=>Math.max(0,-z)/3)) + .25*dispersion + .25*Math.max(0,stress)/3;
    return {support,disruption,tau:support/(disruption+.05)};
}
export type MarketCalendar='daily'|'us-exchange'|SessionCalendar;
export function prepareFeatures(prices: MarketDay[], evidence: LensData[], sessions: MarketCalendar='daily', horizon:MarketHorizon=HORIZON) {
    if(prices.length===0)throw new Error('No completed exchange observations.');
    const calendar=sessions==='us-exchange'?'US':sessions;
    if(prices.some((p,i)=>!Number.isFinite(p.close)||p.close<=0||p.at%DAY!==0||(calendar!=='daily' ? !listingSession(calendar,p.at)||(i>0&&p.at<=prices[i-1].at) : i>0&&p.at-prices[i-1].at!==DAY) || !Number.isFinite(p.volume) || p.volume<=0 || !Number.isFinite(p.high) || !Number.isFinite(p.low) || p.high<p.close || p.low>p.close || p.low<=0))throw new Error('Price history is not continuous.');
    const times=prices.map(p=>p.at+DAY), logs=prices.map(p=>Math.log(p.close));
    const columns=evidence.map(d=>({ d, ...alignLens(d,times) })).filter(c=>c.scores.length-1-c.scores.lastIndexOf(null)>=MIN_CONTIGUOUS_FEATURES);
    const seen=new Set<string>();
    for(const c of columns){if(seen.has(c.d.lens.domain))throw new Error('Duplicate evidence domain.');seen.add(c.d.lens.domain);}
    if(columns.length+1<MIN_DOMAINS)throw new Error(`Only ${columns.length+1} of ${MIN_DOMAINS} required evidence domains have fresh observations and sufficient history.`);
    const missing=CROSS_MARKET_LENSES.filter(required=>!columns.some(c=>c.d.lens.id===required.id));
    if(missing.length)throw new Error('Joint forecast paused: required current evidence or continuous history is missing for '+missing.map(l=>l.domain).join(', ')+'.');
    const momentum=trailingScores(logs.map((p,i)=>i>=CHANGE_DAYS?p-logs[i-CHANGE_DAYS]:null));
    const liquidity=trailingScores(prices.map(p=>Math.log(p.volume)+Math.log(p.close)));
    const stress=trailingScores(prices.map(p=>Math.log(p.high/p.low)));
    const spreads=logs.map((p,i)=>i?Math.min(1,Math.abs(p-logs[i-1])):0);
    const rows: DailyFeatures[]=[];
    const families=columns.map(c=>c.d.lens.family);
    let lastBreak=-1,readyAfter=0,block=0;
    for(let i=0;i<prices.length;i++){
        if(i&&calendar!=='daily'&&(prices[i].at!==shiftListingSession(calendar,prices[i-1].at,1)||Math.abs(logs[i]-logs[i-1])>Math.log(5))){
            const unitBreak=Math.abs(logs[i]-logs[i-1])>Math.log(5);
            const longGap=prices[i].at>shiftListingSession(calendar,prices[i-1].at,6);
            // Short omissions may leave a few older readings out of the 84-observation
            // normalization, but each usable 14-observation trend and 30-return scale
            // must use contiguous prices. A large break restarts every lookback.
            readyAfter=Math.max(readyAfter,i+(unitBreak||longGap?LOOKBACK+CHANGE_DAYS:30));block++;
        }
        const t=momentum[i],l=liquidity[i],g=stress[i],scores=columns.map(c=>c.scores[i]);
        if(i<30||t===null||l===null||g===null||scores.some(x=>x===null)){lastBreak=i;rows.length=0;continue;}
        if(i<readyAfter)continue;
        const scale=Math.max(.005,Math.sqrt(mean(spreads.slice(i-29,i+1).map(x=>x*x))))*Math.sqrt(horizon);
        const vals=scores as number[];
        rows.push({at:times[i],block,close:prices[i].close,scale,trend:t,stress:g,scores:vals,x:[t,l,g,...vals],...entState(t,l,g,vals,families)});
    }
    const used: UsedLens[]=columns.map(c=>({ ...c.d.lens, count:c.d.points.length, latest:c.aligned.at(-1)!.at, value:c.aligned.at(-1)!.value, score:c.scores.at(-1)!, requestUrl:c.d.requestUrl,retrievedAt:c.d.retrievedAt,fingerprint:c.d.fingerprint }));
    if(rows.at(-1)?.at!==times.at(-1))throw new Error('The latest uninterrupted history is too short after a missing or inconsistent price.');
    return {rows,used,families,excluded:evidence.filter(d=>!used.some(u=>u.id===d.lens.id)).map(d=>d.lens.id), firstAligned:times[lastBreak+1]??null};
}
