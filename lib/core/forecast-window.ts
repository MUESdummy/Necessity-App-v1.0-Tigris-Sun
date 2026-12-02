import {isListedMarket,listing,type Market} from './forecast-markets.ts';
import {HORIZON, type MarketHorizon} from './market-horizon.ts';
import {listingReference,listingMaturity} from './listing-sessions.ts';
import {DAY} from './trial.ts';
import {addWeatherDays} from './weather.ts';

export {monthlyTarget,nextWeek} from './forecast-period.ts';
const englishDay = new Intl.DateTimeFormat('en-GB',{weekday:'long',year:'numeric',month:'long',day:'numeric',timeZone:'UTC'});
export const fullDate=(isoDate:string)=>englishDay.format(new Date(isoDate+'T12:00:00Z'));

export function priceMaturity(symbol:Market,referenceAt:number,horizon:MarketHorizon=HORIZON) {
    return isListedMarket(symbol)?listingMaturity(symbol,referenceAt,horizon):referenceAt+horizon*DAY;
}
export function projectedReferenceClose(symbol:Market,now:number) {
    const anchor=Math.floor(now/DAY)*DAY;
    return isListedMarket(symbol)?listingReference(symbol,anchor):anchor;
}
export function projectedPriceMaturity(symbol:Market,now:number) {
    return priceMaturity(symbol,projectedReferenceClose(symbol,now));
}
export function fullTime(at:number,timeZone='UTC') {
    const format=new Intl.DateTimeFormat('en-GB',{timeZone,weekday:'long',year:'numeric',month:'long',day:'numeric',
        hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZoneName:'longOffset'});
    const parts=format.formatToParts(at);
    const date=parts.filter(p=>p.type!=='timeZoneName').map(p=>p.value).join('').trim();
    const offset=parts.find(p=>p.type==='timeZoneName')!.value.replace('GMT','UTC');
    return date+' '+(timeZone==='Asia/Riyadh'?'Mecca ('+offset+')':timeZone==='UTC'||timeZone==='GMT'?'UTC':timeZone+' ('+offset+')');
}
export function priceWindow(symbol:Market,cutoff:number) {
    const listed=isListedMarket(symbol);
    const session=fullDate(new Date(cutoff-DAY).toISOString().slice(0,10));
    const closingSession=listed?listing(symbol).venue+' trading session on '+session:null;
    return {time:fullTime(cutoff,'Asia/Riyadh'),at:cutoff,closingSession,
        label:listed?'Closing price verification cutoff':'Daily closing price cutoff',
        detail:closingSession?closingSession+'. Verification can follow once the closing price is published.':
            'The forecast ends at the close of the exchange’s UTC day.'};
}

export function selectedPriceWindow(symbol:Market,now:number,quote?:{expiresAt:number;maturesAt:number}){
    const locked=quote&&now<quote.expiresAt?quote:null;
    const window=priceWindow(symbol,locked?.maturesAt??projectedPriceMaturity(symbol,now));
    return {...window,label:(locked?'Quoted ':'Expected ')+window.label.toLowerCase()};
}

/** First instant after the included day. Midnight can shift to 01:00 at a DST transition. */
export function calendarBoundary(through:string,timeZone:string) {
    const tomorrow=addWeatherDays(through,1),utc=Date.parse(tomorrow+'T00:00:00Z');
    if(timeZone==='UTC'||timeZone==='GMT')return utc;
    const date=new Intl.DateTimeFormat('sv-SE',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'});
    let low=utc-DAY,high=utc+DAY;
    while(high-low>1){
        const mid=Math.floor((high+low)/2);
        if(date.format(mid)<tomorrow)low=mid;else high=mid;
    }
    return high;
}
export function calendarWindow(through:string,timeZone:string) {
    const at=calendarBoundary(through,timeZone);
    return {at,time:fullTime(at,timeZone)};
}
