import { DAY } from './trial.ts';
import { isUSSession } from './us-sessions.ts';
import historicSessions from './historical-us-closures.json' with {type:'json'};

const historicClosures = new Set(historicSessions.closures.XNYS);
const historicalStart = Date.parse(historicSessions.start);
const modernStart = Date.parse(historicSessions.end) + DAY;

/** Gold's fund history predates the calendar used by the daily stock and ETF models.
 * Rebuild these older closures with scripts/exchange-closures.py --historical-us. */
export function isHistoricalUSSession(at:number) {
    if(!Number.isSafeInteger(at) || at%DAY!==0)return false;
    if(at>=modernStart)return isUSSession(at);
    if(at<historicalStart)throw new Error('The historical US exchange calendar starts in 2004.');
    const date=new Date(at),weekDay=date.getUTCDay();
    return weekDay!==0 && weekDay!==6 && !historicClosures.has(date.toISOString().slice(0,10));
}

export type GoldMarketBridge = { moves: ReadonlyMap<number,number>; latest: string|null };
export type GoldBridgeEvidence = {
    status:'provider'|'archived-publication'|'unavailable'; through:string|null;
    sourceUrl:string; issueDay:number; fingerprint:string|null;
};
export type GoldBridgeSnapshot = {
    issueDate:string; through:string; sourceUrl:string; fingerprint:string;
    moves:[number,number][];
};
const launch = Date.UTC(2004,10,18);
export const goldTapeUrl = (now:number) =>
    'https://query1.finance.yahoo.com/v8/finance/chart/GLD?period1='+launch/1000
    +'&period2='+Math.floor(now/DAY)*86400+'&interval=1d&events=splits';

type Chart = { chart?: { error?:unknown; result?: {meta?:Record<string,unknown>;
    timestamp?: number[]; indicators?:{quote?:{close?:unknown[]}[]}; events?:{splits?:Record<string,unknown>}}[] } };
const key = (at:number) => new Date(at).getUTCFullYear()*12+new Date(at).getUTCMonth();
const monthStart = (key:number) => Date.UTC(Math.floor(key/12),key%12,1);
const iso = (at:number) => new Date(at).toISOString().slice(0,10);

/** Compare a completed GLD close with its own preceding full-month average. Only
 * relative moves cross the boundary between ETF shares and the gold benchmark. */
export function goldBridgeSnapshot(raw:unknown,now:number,fingerprint:string,publicationLag:0|1=0):GoldBridgeSnapshot {
    const chart=(raw as Chart|null)?.chart, item=chart?.result?.[0], meta=item?.meta;
    if(chart?.error!==null || chart.result?.length!==1 || meta?.symbol!=='GLD' || meta.exchangeName!=='PCX'
        || meta.currency!=='USD' || meta.instrumentType!=='ETF' || meta.dataGranularity!=='1d'
        || meta.exchangeTimezoneName!=='America/New_York' || Object.keys(item?.events?.splits??{}).length)
        throw new Error('Gold fund listing or continuous price basis could not be verified.');
    const times=item!.timestamp, quotes=item!.indicators?.quote, closes=quotes?.[0].close;
    if(!Array.isArray(times) || times.length>7500 || !times.length || quotes?.length!==1 || !Array.isArray(closes)
        || times.length!==closes.length || !/^[0-9a-f]{64}$/.test(fingerprint))throw new Error('Incomplete gold fund history.');
    const today=Math.floor(now/DAY)*DAY, issueDay=new Date(today).getUTCDate();
    const prices=new Map<number,number>(); let lastStamp=-1;
    for(let i=0;i<times.length;i++){
        const stamp=times[i]*1000, at=Math.floor(stamp/DAY)*DAY;
        if(!Number.isSafeInteger(stamp)||stamp<=lastStamp)throw new Error('Invalid or duplicate gold fund trading date.');
        lastStamp=stamp;
        if(at>=today || at<launch)continue;
        const hour=new Date(stamp).getUTCHours();
        if(hour<13||hour>21||!isHistoricalUSSession(at)||prices.has(at))throw new Error('Unexpected gold fund trading session.');
        const close=closes[i];
        if(typeof close==='number'&&Number.isFinite(close)&&close>0)prices.set(at,close);
    }
    const moves:[number,number][]=[]; let through='';
    for(let origin=key(launch)+1;origin<key(today)-publicationLag;origin++){
        const referenceEnd=monthStart(origin+1);
        const issueStart=monthStart(origin+1+publicationLag);
        // Replay the same calendar day as today's request, clipped to month-end.
        const cutoff=Math.min(issueStart+(issueDay-1)*DAY,monthStart(origin+2+publicationLag)-DAY);
        // Leave one full UTC day for reporting and apply the same lag in every replay.
        let asOf=cutoff-2*DAY;
        while(asOf>=referenceEnd && !isHistoricalUSSession(asOf))asOf-=DAY;
        const proxy=prices.get(asOf);
        if(asOf<referenceEnd || proxy===undefined)continue;
        let sum=0,count=0,complete=true;
        for(let at=monthStart(origin);at<referenceEnd;at+=DAY) {
            if(!isHistoricalUSSession(at))continue;
            const price=prices.get(at);
            if(price===undefined){complete=false;break;}
            sum+=price;count++;
        }
        if(!complete||!count)continue;
        moves.push([origin,Math.log(proxy/(sum/count))]);
        if(origin===key(today)-1-publicationLag)through=iso(asOf);
    }
    if(!through || !moves.length)throw new Error('A verified gold fund close is unavailable for this issue date.');
    return {issueDate:iso(today),through,sourceUrl:goldTapeUrl(now),fingerprint,moves};
}
