import {addWeatherDays, compareWeather, localWeatherDate, type WeatherLocation, type WeatherResult} from '../core/weather.ts';
import {boundedText} from './response-size.ts';
import {withinResearchBudget} from './research-deadline.ts';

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

export async function runWeatherForecast(location:WeatherLocation,request:typeof fetch=fetch,now=Date.now()):Promise<WeatherResult>{
    const today=localWeatherDate(now,location.timezone), start=addWeatherDays(today,1),end=addWeatherDays(today,7);
    const forecastUrl=weatherURL(false,location,start,end),archiveUrl=weatherURL(true,location,'1991-01-01','2020-12-31');
    return withinResearchBudget(45_000,async signal=>{
        const read=async(url:URL,first:string,last:string,fields:string[])=>{
            // Public upstream readings can be shared across visitors. Keep the live model refresh short.
            const options={signal,headers:{accept:'application/json'},cf:{cacheEverything:true,cacheTtlByStatus:{'200-299':url===archiveUrl?86400:900,'400-599':0}}};
            const response=await request(url,options);
            if(!response.ok)throw new Error('Weather records are unavailable.');
            const source:WeatherResponse=JSON.parse(await boundedText(response,500_000));
            const days=parseDays(source,location,first,last,fields);
            return {days,precipitation:url===forecastUrl?weeklyPrecipitation(source):null};
        };
        const [forecast,history]=await Promise.all([
            read(forecastUrl,start,end,['temperature_2m_max_ecmwf_ifs025','temperature_2m_max_gfs_global']),
            read(archiveUrl,'1991-01-01','2020-12-31',['temperature_2m_max']),
        ]);
        const comparison=compareWeather(history.days.map(x=>({date:x.date,high:x.readings[0]})),
            forecast.days.map(x=>({date:x.date,european:x.readings[0],american:x.readings[1]})));
        return {...comparison,precipitation:forecast.precipitation,location,checkedAt:new Date(now).toISOString(),archiveUrl:archiveUrl.href,forecastUrl:forecastUrl.href};
    },()=>new Error('The weather sources exceeded the research deadline.'));
}
