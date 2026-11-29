import {addWeatherDays,localWeatherDate} from './weather.ts';

/** Calendar dates included in an outlook issued today, in the provider's time zone. */
export function nextWeek(now:number,timeZone='UTC',days=7) {
    const today=localWeatherDate(now,timeZone);
    return {start:addWeatherDays(today,1),end:addWeatherDays(today,days)};
}

export function monthlyTarget(now:number) {
    const issued=new Date(now),year=issued.getUTCFullYear(),month=issued.getUTCMonth()+1;
    return {index:year*12+month,end:new Date(Date.UTC(year,month+1,0)).toISOString().slice(0,10)};
}
export const annualTarget=(issueYear:number)=>issueYear+1;

// Stored solar receipts identify their target using a full English month and year.
const months=['January','February','March','April','May','June','July','August','September','October','November','December'];
export function solarPeriodEnd(target:string) {
    const [name,year]=target.split(' '),index=months.indexOf(name);
    if(index<0||!/^\d{4}$/.test(year??''))return undefined;
    return new Date(Date.UTC(Number(year),index+1,0)).toISOString().slice(0,10);
}
