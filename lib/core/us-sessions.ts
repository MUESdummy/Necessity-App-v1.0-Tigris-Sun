import {HORIZON, type MarketHorizon} from './market-horizon.ts';
import { DAY } from './trial.ts';

// US cash-market full-day closures. Early closes still produce a daily observation.
// Calendar references: https://www.nyse.com/markets/hours-calendars
// January 9, 2025 was an additional full-day closure for the Carter national day of mourning.
const special = Date.UTC(2025, 0, 9);
const holidaySets = new Map<number, Set<number>>();

function holidays(year: number) {
    const cached = holidaySets.get(year);
    if (cached) return cached;
    // Meeus/Jones/Butcher Gregorian Easter date, used for Good Friday.
    const a=year%19, b=Math.floor(year/100), c=year%100, d=Math.floor(b/4), e=b%4;
    const f=Math.floor((b+8)/25), g=Math.floor((b-f+1)/3);
    const h=(19*a+b-d-g+15)%30, i=Math.floor(c/4), k=c%4;
    const l=(32+2*e+2*i-h-k)%7, m=Math.floor((a+11*h+22*l)/451);
    const easterCode=h+l-7*m+114;
    const goodFriday=Date.UTC(year, Math.floor(easterCode/31)-1, easterCode%31+1)-2*DAY;
    const weekday=(t:number)=>new Date(t).getUTCDay();
    const nth=(month:number,dow:number,index:number)=>{
        const first=Date.UTC(year,month,1);
        return first+((dow-weekday(first)+7)%7+7*(index-1))*DAY;
    };
    const fixed=(month:number,date:number)=>{
        const time=Date.UTC(year,month,date),dow=weekday(time);
        return time+(dow===0?1:dow===6?-1:0)*DAY;
    };
    const jan=Date.UTC(year,0,1),mayLast=Date.UTC(year,5,0);
    const days=new Set([jan+(weekday(jan)===0?DAY:0), nth(0,1,3), nth(1,1,3), goodFriday,
        mayLast-((weekday(mayLast)+6)%7)*DAY, fixed(5,19), fixed(6,4), nth(8,1,1), nth(10,4,4), fixed(11,25), special]);
    holidaySets.set(year,days);
    return days;
}

export function isUSSession(at: number) {
    if (!Number.isSafeInteger(at) || at % DAY !== 0) return false;
    const d=new Date(at),y=d.getUTCFullYear();
    if(y<2022 || y>2028) throw new Error('US market calendar coverage is 2022 through 2028.');
    const dow=d.getUTCDay();
    return dow!==0 && dow!==6 && !holidays(y).has(at);
}
export function shiftUSSession(at:number, steps:number) {
    if (!Number.isSafeInteger(at) || at%DAY!==0 || !Number.isSafeInteger(steps) || Math.abs(steps)>800) throw new Error('Invalid trading-session shift.');
    const direction=Math.sign(steps);
    for(let i=0;i<Math.abs(steps);i++){
        do {at+=direction*DAY;} while(!isUSSession(at));
    }
    return at;
}
// Daily observations use the next UTC midnight as their cutoff, including half-days.
export const lastUSReference=(anchor:number)=>shiftUSSession(anchor,-1)+DAY;
export const usMaturity=(referenceAt:number,horizon:MarketHorizon=HORIZON)=>shiftUSSession(referenceAt-DAY,horizon)+DAY;
