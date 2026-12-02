import {HORIZON, type MarketHorizon} from './market-horizon.ts';
import snapshot from './listing-closures.json' with {type:'json'};
import { listing, type ListedMarket } from './forecast-markets.ts';
import { isUSSession } from './us-sessions.ts';
import { DAY } from './trial.ts';

export type SessionCalendar=ReturnType<typeof listing>['calendar'];
const closures = new Map(Object.entries(snapshot.closures).map(([venue,days])=>[venue,new Set(days)]));
export function listingSession(calendar:SessionCalendar, at:number){
    if(calendar==='US')return isUSSession(at);
    if(!Number.isSafeInteger(at)||at%DAY!==0)return false;
    const date=new Date(at),key=date.toISOString().slice(0,10);
    if(key<snapshot.start||key>snapshot.end)throw new Error('The exchange calendar does not cover this date.');
    return date.getUTCDay()!==0&&date.getUTCDay()!==6&&!closures.get(calendar)!.has(key);
}
export function shiftListingSession(calendar:SessionCalendar,at:number,steps:number){
    if(!Number.isSafeInteger(at)||at%DAY!==0||!Number.isInteger(steps)||Math.abs(steps)>1600)throw new Error('Invalid trading-session shift.');
    for(let i=0;i<Math.abs(steps);i++)do {at+=Math.sign(steps)*DAY;} while(!listingSession(calendar,at));
    return at;
}
export const listingReference=(symbol:ListedMarket,anchor:number)=>shiftListingSession(listing(symbol).calendar,anchor,-1)+DAY;
export const listingMaturity=(symbol:ListedMarket,reference:number,horizon:MarketHorizon=HORIZON)=>shiftListingSession(listing(symbol).calendar,reference-DAY,horizon)+DAY;
