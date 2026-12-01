import {addWeatherDays, climateYear, compareForecast, compareWeather, localWeatherDate, weatherLocations, type WeatherLocation, type WeatherResult} from '../core/weather.ts';
import {readSharedFeed} from './feed-cache.ts';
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
function precipitationFor(source:WeatherResponse,offset:number,count:number,length:number){
    function total(model:string) {
        const field='precipitation_sum_'+model, values=source.daily[field];
        if(source.daily_units[field]!=='mm'||!Array.isArray(values)||values.length!==length)return null;
        const selected=values.slice(offset,offset+count);
        if(!selected.every(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0))return null;
        return selected.reduce((sum,v)=>sum+v,0);
    }
    const european=total('ecmwf_ifs025'),american=total('gfs_global');
    return european===null||american===null?null:{european,american};
}
function parseDays(raw:WeatherResponse,location:WeatherLocation,start:string,end:string,fields:string[],offset=0,count=daysBetween(start,end)) {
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
    if(times.some((date,i)=>date!==addWeatherDays(start,i)))throw new Error('Incomplete weather dates.');
    if(offset<0||offset+count>times.length)throw new Error('The requested weather dates are outside the forecast.');
    return times.slice(offset,offset+count).map((date:unknown,i:number)=>{
        const readings=values.map(column=>{
            const val=column[offset+i];
            if(typeof val!=='number'||!Number.isFinite(val)||val < -95||val>65)throw new Error('Invalid temperature reading.');
            return val;
        });
        return {date:date as string,readings};
    });
}

export type ForecastReceipt={
    forecastCheckedAt:string; forecastUrl:string;forecastRaw:string;forecastSha256:string;
    forecastReceiptSha256?:string;
};
export type PublishedWeather=ForecastReceipt & {
    climate:{url:string;checkedAt:string;rawSha256:string;thresholdSha256:string;days:number[][]};
};
type WeatherPublication=Record<string,PublishedWeather>;
const compiled:WeatherPublication=publication;
const heatFields=['temperature_2m_max_ecmwf_ifs025','temperature_2m_max_gfs_global'];
async function hashWeather(text:string) {
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
}
async function readRaw(url:URL,request:typeof fetch,signal:AbortSignal,seconds:number,forecastTime?:number){
    const options={signal,redirect:'manual' as const,headers:{accept:'application/json'},cf:{cacheEverything:true,cacheTtlByStatus:{'200-299':seconds,'400-599':0}}};
    const response=await request(url,options);
    if(response.status<200||response.status>=300)throw new Error('Weather provider HTTP '+response.status);
    if(forecastTime!==undefined){
        const date=response.headers.get('date'),age=response.headers.get('age');
        const lag=date===null?0:forecastTime-Date.parse(date);
        if(!Number.isFinite(lag)||lag< -5*60_000||lag>3600_000||
            (age!==null&&(!/^\d+$/.test(age)||Number(age)>3600)))throw new Error('Outdated forecast response.');
    }
    return boundedText(response,500_000);
}
function forecastReadings(raw:string,location:WeatherLocation,start:string,end:string,selectedStart:string,count:number){
    const source:WeatherResponse=JSON.parse(raw), offset=daysBetween(start,selectedStart)-1;
    return {days:parseDays(source,location,start,end,heatFields,offset,count).map(x=>({date:x.date,european:x.readings[0],american:x.readings[1]})),
        precipitation:precipitationFor(source,offset,count,daysBetween(start,end))};
}
function historyReadings(raw:string,location:WeatherLocation){
    return parseDays(JSON.parse(raw),location,'1991-01-01','2020-12-31',['temperature_2m_max']).map(x=>({date:x.date,high:x.readings[0]}));
}
function archiveFor(location:WeatherLocation){return weatherURL(true,location,'1991-01-01','2020-12-31');}
function forecastWindow(location:WeatherLocation,now:number,length:number){
    const today=localWeatherDate(now,location.timezone);
    return {start:addWeatherDays(today,1),end:addWeatherDays(today,length)};
}
async function verifiedClimate(saved:PublishedWeather|undefined,url:URL,now:number) {
    const data=saved?.climate;
    if(!data||data.url!==url.href||!Number.isFinite(Date.parse(data.checkedAt))||Date.parse(data.checkedAt)>now||
        !Array.isArray(data.days)||data.days.length!==366||
        !data.days.every(pair=>Array.isArray(pair)&&pair.length===2&&pair.every(n=>Number.isFinite(n)&&n>=-95&&n<=65)&&pair[1]>=pair[0])||
        !/^[a-f0-9]{64}$/.test(data.rawSha256)||await hashWeather(JSON.stringify(data.days))!==data.thresholdSha256)return null;
    return data;
}
const hour=3_600_000;
const storedDays=9;
const maxCopyAge=48*hour;
const dataRepo='MUESdummy/Necessity-App-v1.0-Tigris-Sun';
const dailyFile='forecasts.json';
const dailyBranch='weather-data';
const dailySource='https://github.com/'+dataRepo+'/blob/'+dailyBranch+'/'+dailyFile;
const dailyEndpoints=[
    'https://raw.githubusercontent.com/'+dataRepo+'/'+dailyBranch+'/'+dailyFile,
    'https://api.github.com/repos/'+dataRepo+'/contents/'+dailyFile+'?ref='+dailyBranch,
];
function receiptHash(record:ForecastReceipt){
    return hashWeather(JSON.stringify([record.forecastUrl,record.forecastCheckedAt,record.forecastSha256]));
}

async function fetchForecast(location:WeatherLocation,now:number,request:typeof fetch,signal:AbortSignal,length:number){
    const {start,end}=forecastWindow(location,now,length),url=weatherURL(false,location,start,end);
    const forecastRaw=await readRaw(url,request,signal,900,now);
    const record={forecastCheckedAt:new Date(now).toISOString(),forecastUrl:url.href,forecastRaw,forecastSha256:await hashWeather(forecastRaw)};
    // Validate the requested week before writing a response to the shared cache.
    forecastReadings(forecastRaw,location,start,end,start,7);
    return {...record,forecastReceiptSha256:await receiptHash(record)};
}

async function checkedForecast(record:ForecastReceipt,location:WeatherLocation,now:number,selectedStart:string){
    const checked=Date.parse(record.forecastCheckedAt),age=now-checked;
    if(!Number.isFinite(age)||age<0||age>maxCopyAge)throw new Error('The weather copy has expired.');
    const {start}=forecastWindow(location,checked,7);
    const end=new URL(record.forecastUrl).searchParams.get('end_date')??'';
    const length=daysBetween(start,end);
    if((length!==7&&length!==storedDays)||weatherURL(false,location,start,end).href!==record.forecastUrl||
        await hashWeather(record.forecastRaw)!==record.forecastSha256)throw new Error('The weather source does not match its recorded query.');
    if(record.forecastReceiptSha256){
        if(await receiptHash(record)!==record.forecastReceiptSha256)throw new Error('The weather retrieval details do not match.');
    }else if(length!==7||age>18*hour){
        throw new Error('The legacy weather copy has expired.');
    }
    return forecastReadings(record.forecastRaw,location,start,end,selectedStart,7);
}

/** Nine complete pairs are required before a receipt can enter a published daily feed. */
export async function captureWeatherReceipt(location:WeatherLocation,now=Date.now(),request:typeof fetch=fetch,signal=AbortSignal.timeout(20_000)) {
    const forecast=await fetchForecast(location,now,request,signal,storedDays);
    const {start,end}=forecastWindow(location,now,storedDays);
    forecastReadings(forecast.forecastRaw,location,start,end,start,storedDays);
    return forecast;
}

/** A live check requires the user's seven local dates; the nine-day rule is for reusable copies. */
export async function currentWeatherWeek(location:WeatherLocation,now:number,request:typeof fetch,signal:AbortSignal){
    const record=await fetchForecast(location,now,request,signal,7);
    const {start,end}=forecastWindow(location,now,7);
    return {record,selection:forecastReadings(record.forecastRaw,location,start,end,start,7)};
}

export async function validatedDailyReceipt(value:unknown,location:WeatherLocation,now:number) {
    const record=value as ForecastReceipt|null;
    if(!record||typeof record.forecastReceiptSha256!=='string'||!record.forecastReceiptSha256||
        typeof record.forecastRaw!=='string'||record.forecastRaw.length>50_000)throw new Error('Incomplete daily weather receipt.');
    const {start}=forecastWindow(location,now,7);
    const selection=await checkedForecast(record,location,now,start);
    const {start:origin,end}=forecastWindow(location,Date.parse(record.forecastCheckedAt),storedDays);
    if(record.forecastUrl!==weatherURL(false,location,origin,end).href)throw new Error('Incorrect daily publication window.');
    forecastReadings(record.forecastRaw,location,origin,end,origin,storedDays);
    const {forecastCheckedAt,forecastUrl,forecastRaw,forecastSha256,forecastReceiptSha256}=record;
    return {record:{forecastCheckedAt,forecastUrl,forecastRaw,forecastSha256,forecastReceiptSha256},selection};
}

export async function readDailyCopy(key:string,location:WeatherLocation,now:number,request:typeof fetch,signal:AbortSignal){
    for(const endpoint of dailyEndpoints){
        try{
            const response=await request(new URL(endpoint),{redirect:'manual',
                signal:AbortSignal.any([signal,AbortSignal.timeout(8500)]),
                headers:{accept:'application/vnd.github.raw+json','user-agent':'NecessityApp/1.0'}});
            if(response.status<200||response.status>=300)continue;
            const feed=JSON.parse(await boundedText(response,300_000));
            if(feed?.schema!==1||!Object.hasOwn(feed.forecasts??{},key))continue;
            return await validatedDailyReceipt(feed.forecasts[key],location,now);
        }catch{signal.throwIfAborted();}
    }
    throw new Error('No verified daily weather copy covers the requested dates.');
}

// Capture the original provider response and the fixed climate normal independently.
export async function captureWeather(location:WeatherLocation,current?:PublishedWeather,now=Date.now(),request:typeof fetch=fetch):Promise<PublishedWeather> {
    const archiveUrl=archiveFor(location),signal=AbortSignal.timeout(55_000);
    const readClimate=async()=>{
        const existing=await verifiedClimate(current,archiveUrl,now);
        if(existing)return existing;
        const raw=await readRaw(archiveUrl,request,signal,86400);
        const days=climateYear(historyReadings(raw,location));
        return {url:archiveUrl.href,checkedAt:new Date(now).toISOString(),rawSha256:await hashWeather(raw),
            thresholdSha256:await hashWeather(JSON.stringify(days)),days};
    };
    const [forecast,climate]=await Promise.all([captureWeatherReceipt(location,now,request,signal),readClimate()]);
    return {...forecast,climate};
}

type WeatherOptions={request?:typeof fetch;now?:number;archive?:WeatherPublication;database?:D1Database};
async function pairedWeatherForecast(location:WeatherLocation,request:typeof fetch,now:number,archive:WeatherPublication,database?:D1Database):Promise<WeatherResult>{
    const {start}=forecastWindow(location,now,7),archiveUrl=archiveFor(location);
    const key=Object.entries(weatherLocations).find(([,l])=>l.latitude===location.latitude&&l.longitude===location.longitude&&l.timezone===location.timezone)?.[0];
    const saved=key?archive[key]:undefined;
    return withinResearchBudget(26_000,async signal=>{
        const readForecast=async()=>{
            let attempted=false,live:ForecastReceipt|undefined,cached:ForecastReceipt|null=null;
            const refresh=async(fetchSignal=signal)=>{
                attempted=true;
                live=await fetchForecast(location,now,request,AbortSignal.any([fetchSignal,AbortSignal.timeout(10_000)]),key?storedDays:7);
                return live;
            };
            if(key&&database){
                // Leave time for a verified copy when another request holds the database lease.
                const waitExpired=new Error('Weather cache wait expired.');
                try{
                    cached=await withinResearchBudget(12_000,cacheDeadline=>{
                        const cacheSignal=AbortSignal.any([signal,cacheDeadline]);
                        return readSharedFeed(database,'weather-forecast-v2:'+key,15*60_000,()=>refresh(cacheSignal),cacheSignal);
                    },()=>waitExpired);
                }catch(error){
                    signal.throwIfAborted();
                    if(error!==waitExpired&&!attempted)await refresh().catch(()=>undefined);
                }
            }else await refresh().catch(()=>undefined);
            const candidates=[...new Set([live,cached,saved])].filter((r):r is ForecastReceipt=>Boolean(r));
            candidates.sort((a,b)=>Date.parse(b.forecastCheckedAt)-Date.parse(a.forecastCheckedAt));
            for(const record of candidates){
                try{
                    const selected=await checkedForecast(record,location,now,start);
                    return {...selected,mode:record===live?'live' as const:'verified copy' as const,
                        checkedAt:record.forecastCheckedAt,sourceUrl:record.forecastUrl};
                }catch{signal.throwIfAborted();}
            }
            if(key){
                const {record,selection}=await readDailyCopy(key,location,now,request,signal);
                return {...selection,mode:'verified copy' as const,checkedAt:record.forecastCheckedAt,
                    sourceUrl:record.forecastUrl,publicationUrl:dailySource};
            }
            throw new Error('No validated forecast covers the requested week.');
        };
        const readClimate=async()=>{
            const known=await verifiedClimate(saved,archiveUrl,now);
            if(known)return {table:known.days} as const;
            return {history:historyReadings(await readRaw(archiveUrl,request,signal,86400),location)} as const;
        };
        const [forecast,climate]=await Promise.all([readForecast(),readClimate()]);
        const comparison=climate.table?compareForecast(forecast.days,index=>climate.table[index]):compareWeather(climate.history,forecast.days);
        return {...comparison,precipitation:forecast.precipitation,location,forecastMode:forecast.mode,
            checkedAt:forecast.checkedAt,archiveUrl:archiveUrl.href,forecastUrl:forecast.sourceUrl,
            ...('publicationUrl' in forecast?{forecastPublicationUrl:forecast.publicationUrl}:{})};
    },()=>new Error('The weather sources exceeded the research deadline.'));
}

export async function runWeatherForecast(location:WeatherLocation,{request=fetch,now=Date.now(),archive=compiled,database}:WeatherOptions={}) {
    try {
        return await pairedWeatherForecast(location,request,now,archive,database);
    } catch {
        return withinResearchBudget(12_000,signal=>runMetWeather(location,request,now,signal),
            ()=>new Error('The alternative weather source exceeded the research deadline.'));
    }
}
