import {addWeatherDays, climateYear, compareForecast, compareWeather, localWeatherDate, weatherLocations, type WeatherLocation, type WeatherResult} from '../core/weather.ts';
import {runMetWeather} from './met-weather.ts';
import {boundedText} from './response-size.ts';
import {withinResearchBudget} from './research-deadline.ts';
import publication from './weather-publication.json' with {type:'json'};

type WeatherResponse={
    latitude:number; longitude:number; timezone:string;
    daily_units:Record<string,string>; daily:Record<string,unknown>;
};

function weatherURL(archive:boolean,location:WeatherLocation,start:string,end:string) {
    const url=new URL(archive?'https://archive-api.open-meteo.com/v1/archive':'https://api.open-meteo.com/v1/forecast');
    url.search=new URLSearchParams({
        latitude:String(location.latitude),longitude:String(location.longitude),timezone:location.timezone,
        daily:archive?'temperature_2m_max':'temperature_2m_max,precipitation_sum',temperature_unit:'celsius',cell_selection:'land',start_date:start,end_date:end,
        models:archive?'era5_land':'ecmwf_ifs025,gfs_global',
    }).toString();
    return url;
}
function daysBetween(start:string,end:string) {
    return Math.round((Date.parse(end+'T00:00:00Z')-Date.parse(start+'T00:00:00Z'))/86400000)+1;
}
function weeklyPrecipitation(source:WeatherResponse){
    function total(model:string) {
        const field='precipitation_sum_'+model, values=source.daily[field];
        if(source.daily_units[field]!=='mm'||!Array.isArray(values)||values.length!==7||
            !values.every(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0))return null;
        return (values as number[]).reduce((sum,v)=>sum+v,0);
    }
    const european=total('ecmwf_ifs025'),american=total('gfs_global');
    return european===null||american===null?null:{european,american};
}
function parseDays(raw:WeatherResponse,location:WeatherLocation,start:string,end:string,fields:string[]) {
    const times=raw?.daily?.time;
    const difference=Math.abs(raw?.longitude-location.longitude);
    if(typeof raw?.timezone!=='string'||!Number.isFinite(raw?.latitude)||Math.abs(raw.latitude)>90||
        !Number.isFinite(raw?.longitude)||Math.abs(raw.longitude)>180||
        Math.abs(raw.latitude-location.latitude)>0.65||Math.min(difference,360-difference)>0.65||
        !Array.isArray(times)||times.length!==daysBetween(start,end)||
        times[0]!==start||times.at(-1)!==end||raw.daily_units?.time!=='iso8601'){
        throw new Error('The weather source returned a different location or date range.');
    }
    if(new Intl.DateTimeFormat('en',{timeZone:location.timezone}).resolvedOptions().timeZone!==
       new Intl.DateTimeFormat('en',{timeZone:raw.timezone}).resolvedOptions().timeZone){
        throw new Error('The source returned a different time zone.');
    }
    const values=fields.map(field=>{
        const column=raw.daily[field];
        if(raw.daily_units[field]!=='°C'||!Array.isArray(column)||column.length!==times.length)throw new Error('Missing temperature records.');
        return column as unknown[];
    });
    return times.map((date:unknown,i:number)=>{
        if(date!==addWeatherDays(start,i))throw new Error('Incomplete weather dates.');
        const readings=values.map(column=>{
            const val=column[i];
            if(typeof val!=='number'||!Number.isFinite(val)||val < -95||val>65)throw new Error('Invalid temperature reading.');
            return val;
        });
        return {date:date as string,readings};
    });
}

export type PublishedWeather={
    forecastCheckedAt:string; forecastUrl:string;forecastRaw:string;forecastSha256:string;
    climate:{url:string;checkedAt:string;rawSha256:string;thresholdSha256:string;days:number[][]};
};
type WeatherPublication=Record<string,PublishedWeather>;
const compiled:WeatherPublication=publication;
const heatFields=['temperature_2m_max_ecmwf_ifs025','temperature_2m_max_gfs_global'];
async function hashWeather(text:string) {
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
}
async function readRaw(url:URL,request:typeof fetch,signal:AbortSignal,seconds:number){
    const options={signal,headers:{accept:'application/json'},cf:{cacheEverything:true,cacheTtlByStatus:{'200-299':seconds,'400-599':0}}};
    const response=await request(url,options);
    if(!response.ok)throw new Error('Weather provider HTTP '+response.status);
    return boundedText(response,500_000);
}
function forecastReadings(raw:string,location:WeatherLocation,start:string,end:string){
    const source:WeatherResponse=JSON.parse(raw);
    return {days:parseDays(source,location,start,end,heatFields).map(x=>({date:x.date,european:x.readings[0],american:x.readings[1]})),
        precipitation:weeklyPrecipitation(source)};
}
function historyReadings(raw:string,location:WeatherLocation){
    return parseDays(JSON.parse(raw),location,'1991-01-01','2020-12-31',['temperature_2m_max']).map(x=>({date:x.date,high:x.readings[0]}));
}
function archiveFor(location:WeatherLocation){return weatherURL(true,location,'1991-01-01','2020-12-31');}
function forecastWindow(location:WeatherLocation,now:number){
    const today=localWeatherDate(now,location.timezone);
    return {start:addWeatherDays(today,1),end:addWeatherDays(today,7)};
}
async function verifiedClimate(saved:PublishedWeather|undefined,url:URL) {
    const data=saved?.climate;
    if(!data||data.url!==url.href||!Array.isArray(data.days)||data.days.length!==366||
        !/^[a-f0-9]{64}$/.test(data.rawSha256)||await hashWeather(JSON.stringify(data.days))!==data.thresholdSha256)return null;
    return data;
}
// Refresh forecasts from their exact queries; the fixed 1991–2020 baseline can be reused
// after verifying its location/units/model query and content checksum.
export async function captureWeather(location:WeatherLocation,current?:PublishedWeather,now=Date.now(),request:typeof fetch=fetch):Promise<PublishedWeather> {
    const {start,end}=forecastWindow(location,now),url=weatherURL(false,location,start,end),archiveUrl=archiveFor(location);
    const signal=AbortSignal.timeout(55_000);
    const readClimate=async()=>{
        const existing=await verifiedClimate(current,archiveUrl);
        if(existing)return existing;
        const raw=await readRaw(archiveUrl,request,signal,86400);
        const days=climateYear(historyReadings(raw,location));
        return {url:archiveUrl.href,checkedAt:new Date().toISOString(),rawSha256:await hashWeather(raw),
            thresholdSha256:await hashWeather(JSON.stringify(days)),days};
    };
    const [forecastRaw,climate]=await Promise.all([readRaw(url,request,signal,900),readClimate()]);
    const parsed=forecastReadings(forecastRaw,location,start,end);
    if(!parsed.precipitation)throw new Error('Incomplete recorded rainfall forecast.');
    return {forecastCheckedAt:new Date(now).toISOString(),forecastUrl:url.href,forecastRaw,forecastSha256:await hashWeather(forecastRaw),climate};
}
async function pairedWeatherForecast(location:WeatherLocation,request:typeof fetch,now:number,archive:WeatherPublication):Promise<WeatherResult>{
    const today=localWeatherDate(now,location.timezone), start=addWeatherDays(today,1),end=addWeatherDays(today,7);
    const forecastUrl=weatherURL(false,location,start,end),archiveUrl=archiveFor(location);
    const key=Object.entries(weatherLocations).find(([,l])=>l.latitude===location.latitude&&l.longitude===location.longitude&&l.timezone===location.timezone)?.[0];
    const saved=key?archive[key]:undefined;
    return withinResearchBudget(26_000,async signal=>{
        const readForecast=async()=>{
            try{
                const raw=await readRaw(forecastUrl,request,AbortSignal.any([signal,AbortSignal.timeout(15_000)]),900);
                return {...forecastReadings(raw,location,start,end),mode:'live' as const,checkedAt:new Date(now).toISOString()};
            }catch(error){
                if(!saved)throw error;
                const elapsed=now-Date.parse(saved.forecastCheckedAt);
                if(!Number.isFinite(elapsed)||elapsed<0||elapsed>18*3600000||saved.forecastUrl!==forecastUrl.href||
                    await hashWeather(saved.forecastRaw)!==saved.forecastSha256)throw error;
                return {...forecastReadings(saved.forecastRaw,location,start,end),mode:'verified copy' as const,checkedAt:saved.forecastCheckedAt};
            }
        };
        const readClimate=async()=>{
            const known=await verifiedClimate(saved,archiveUrl);
            if(known)return {table:known.days} as const;
            return {history:historyReadings(await readRaw(archiveUrl,request,signal,86400),location)} as const;
        };
        const [forecast,climate]=await Promise.all([readForecast(),readClimate()]);
        const comparison=climate.table?compareForecast(forecast.days,index=>climate.table[index]):compareWeather(climate.history,forecast.days);
        return {...comparison,precipitation:forecast.precipitation,location,forecastMode:forecast.mode,
            checkedAt:forecast.checkedAt,archiveUrl:archiveUrl.href,forecastUrl:forecastUrl.href};
    },()=>new Error('The weather sources exceeded the research deadline.'));
}

export async function runWeatherForecast(location:WeatherLocation,request:typeof fetch=fetch,now=Date.now(),archive:WeatherPublication=compiled) {
    try {
        return await pairedWeatherForecast(location,request,now,archive);
    } catch {
        return withinResearchBudget(12_000,signal=>runMetWeather(location,request,now,signal),
            ()=>new Error('The alternative weather source exceeded the research deadline.'));
    }
}
