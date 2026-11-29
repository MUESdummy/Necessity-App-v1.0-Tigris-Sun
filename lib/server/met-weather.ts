import type {WeatherLocation} from '../core/weather.ts';
import type {MetWeatherDay,MetWeatherResult} from '../core/met-weather.ts';
import {boundedText} from './response-size.ts';

const HOUR=3_600_000,DAY=24*HOUR;
const base='https://api.met.no/weatherapi/locationforecast/2.0/complete';
const userAgent='NecessityApp/1.0 (https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun)';
type Period={
    time?:string;
    data?:{next_6_hours?:{details?:{air_temperature_max?:number;air_temperature_min?:number;precipitation_amount?:number}}};
};
type Feed={
    type?:string;geometry?:{type?:string;coordinates?:number[]};
    properties?:{meta?:{updated_at?:string;units?:Record<string,string>};timeseries?:Period[]};
};

export function parseMetWeather(payload:unknown,location:WeatherLocation,now:number,sourceUrl:string):MetWeatherResult {
    const feed=payload as Feed|null,coord=feed?.geometry?.coordinates;
    const meta=feed?.properties?.meta,issuedAt=meta?.updated_at,issued=Date.parse(issuedAt??'');
    const records=feed?.properties?.timeseries;
    if(feed?.type!=='Feature'||feed.geometry?.type!=='Point'||!Array.isArray(coord)||coord.length<2||
        !coord.slice(0,2).every(Number.isFinite)||Math.abs(coord[0]-location.longitude)>.002||
        Math.abs(coord[1]-location.latitude)>.002||!Array.isArray(records)||records.length===0||
        !issuedAt||!Number.isFinite(issued)||issued>now+5*60_000||now-issued>18*HOUR||
        meta?.units?.air_temperature_min!=='celsius'||meta.units.air_temperature_max!=='celsius'||meta.units.precipitation_amount!=='mm')
        throw Error('The alternative weather source did not match this location, issue time or units.');
    const start=(Math.floor(now/DAY)+1)*DAY;
    const periods=new Map<number,{low:number;high:number;precipitation:number}>();
    for(const row of records){
        const at=Date.parse(row?.time??'');
        if(!Number.isFinite(at))throw Error('Bad forecast time.');
        if(at<start||at>=start+7*DAY||(at-start)%(6*HOUR)!==0)continue;
        const period=row.data?.next_6_hours?.details;
        const low=period?.air_temperature_min,high=period?.air_temperature_max,rain=period?.precipitation_amount;
        if(periods.has(at)||typeof low!=='number'||typeof high!=='number'||typeof rain!=='number'||
            ![low,high,rain].every(Number.isFinite)||low< -95||high>65||low>high||rain<0)
            throw Error('A six-hour weather record is missing, inconsistent or duplicated.');
        periods.set(at,{low,high,precipitation:rain});
    }
    if(periods.size!==28)throw Error('The forecast does not contain seven complete UTC days.');
    const days:MetWeatherDay[]=Array.from({length:7},(_,i)=>{
        const at=start+i*DAY;
        const entries=Array.from({length:4},(_,j)=>periods.get(at+j*6*HOUR)!);
        return {date:new Date(at).toISOString().slice(0,10),low:Math.min(...entries.map(r=>r.low)),
            high:Math.max(...entries.map(r=>r.high)),precipitation:entries.reduce((sum,r)=>sum+r.precipitation,0)};
    });
    return {kind:'met',location,days,issuedAt,checkedAt:new Date(now).toISOString(),sourceUrl};
}

export async function runMetWeather(location:WeatherLocation,request:typeof fetch=fetch,now=Date.now(),signal?:AbortSignal):Promise<MetWeatherResult>{
    const url=new URL(base);
    url.search=new URLSearchParams({lat:location.latitude.toFixed(4),lon:location.longitude.toFixed(4)}).toString();
    const timeout=AbortSignal.timeout(11_000);
    // Rounded coordinates improve shared cache reuse. Upstream Expires controls freshness.
    const options={headers:{Accept:'application/json','User-Agent':userAgent},redirect:'manual' as const,
        signal:signal?AbortSignal.any([signal,timeout]):timeout,cf:{cacheEverything:true}};
    const response=await request(url,options);
    if(response.status<200||response.status>=300)throw Error('The alternative weather provider is unavailable.');
    return parseMetWeather(JSON.parse(await boundedText(response,400_000)),location,now,url.href);
}
