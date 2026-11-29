import {shiftListingSession} from './listing-sessions.ts';
import type {MarketDay} from './forecast-evidence.ts';
import {DAY} from './trial.ts';

/** Yahoo exchange identity and Nasdaq history category of each new US listing. */
export const checkedUSListings={
    XLP:{exchange:'PCX',category:'etf'}, XLV:{exchange:'PCX',category:'etf'},
    IEF:{exchange:'NGM',category:'etf'}, JPM:{exchange:'NYQ',category:'stocks'},
} as const;
export type CheckedUSSymbol=keyof typeof checkedUSListings;
export const isCheckedUSListing=(symbol:string):symbol is CheckedUSSymbol=>Object.hasOwn(checkedUSListings,symbol);
const iso=(at:number)=>new Date(at).toISOString().slice(0,10);
const sessions=10;
export type PriceCrossCheck={source:'Nasdaq';url:string;from:string;through:string;sessions:number;maxDifferenceUsd:number;publicCopy?:{url:string;capturedAt:string;sha256:string}};
export class NasdaqHistoryError extends Error {
    constructor(){super('Nasdaq could not corroborate the recent daily closing prices. No forecast was issued for this listing.');}
}
type Row={date?:unknown;close?:unknown};
type Report={status?:{rCode?:unknown};data?:{symbol?:unknown;totalRecords?:unknown;tradesTable?:{headers?:{close?:unknown};rows?:Row[]}}};
export function nasdaqHistoryUrl(symbol:CheckedUSSymbol,last:number) {
    const from=shiftListingSession('US',last,-sessions-1);
    const params=new URLSearchParams({assetclass:checkedUSListings[symbol].category,fromdate:iso(from),todate:iso(last+DAY),limit:'40'});
    return 'https://api.nasdaq.com/api/quote/'+symbol+'/historical?'+params;
}

/** Check the most recent ten consecutive common, unadjusted closes to the nearest cent.
 * Some Nasdaq files arrive one completed US session later than the primary tape. */
export function checkNasdaqCloses(symbol:CheckedUSSymbol,last:number,primary:Map<number,MarketDay>,raw:unknown):PriceCrossCheck {
    const report=raw as Report|null,table=report?.data?.tradesTable,rows=table?.rows;
    if(report?.status?.rCode!==200||report.data?.symbol!==symbol||table?.headers?.close!=='Close/Last'||
        !Array.isArray(rows)||rows.length!==Number(report.data.totalRecords)||rows.length<sessions||rows.length>40)throw new NasdaqHistoryError();
    const closes=new Map<number,number>();
    for(const row of rows){
        const date=typeof row?.date==='string'&&/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(row.date);
        if(!date||typeof row.close!=='string'||!/^\$?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(row.close))throw new NasdaqHistoryError();
        const key=date[3]+'-'+date[1]+'-'+date[2],at=Date.parse(key+'T00:00:00Z'),price=Number(row.close.replace(/[$,]/g,''));
        if(!Number.isFinite(at)||iso(at)!==key||!Number.isFinite(price)||price<=0||closes.has(at))throw new NasdaqHistoryError();
        // Ignore a newer, possibly intraday observation returned above the requested last session.
        closes.set(at,price);
    }
    let through=last;
    if(!closes.has(last))through=shiftListingSession('US',last,-1);
    let at=through,maxCents=0;
    for(let i=0;i<sessions;i++){
        const observed=closes.get(at),record=primary.get(at);
        if(observed===undefined||!record)throw new NasdaqHistoryError();
        const cents=Math.abs(Math.round(observed*100)-Math.round(record.close*100));
        if(cents>1)throw new NasdaqHistoryError();
        maxCents=Math.max(maxCents,cents);
        if(i+1<sessions)at=shiftListingSession('US',at,-1);
    }
    return {source:'Nasdaq',url:nasdaqHistoryUrl(symbol,last),from:iso(at),through:iso(through),sessions,maxDifferenceUsd:maxCents/100};
}
