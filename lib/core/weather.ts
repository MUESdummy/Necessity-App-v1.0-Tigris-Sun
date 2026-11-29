export type WeatherLocation = {name:string; latitude:number; longitude:number; timezone:string};

export const weatherLocations = {
    riyadh:{name:'Riyadh, Saudi Arabia',latitude:24.7136,longitude:46.6753,timezone:'Asia/Riyadh'},
    delhi:{name:'Delhi, India',latitude:28.61,longitude:77.21,timezone:'Asia/Kolkata'},
    tokyo:{name:'Tokyo, Japan',latitude:35.68,longitude:139.69,timezone:'Asia/Tokyo'},
    athens:{name:'Athens, Greece',latitude:37.98,longitude:23.73,timezone:'Europe/Athens'},
    lagos:{name:'Lagos, Nigeria',latitude:6.52,longitude:3.38,timezone:'Africa/Lagos'},
    cairo:{name:'Cairo, Egypt',latitude:30.04,longitude:31.24,timezone:'Africa/Cairo'},
    chicago:{name:'Chicago, United States',latitude:41.88,longitude:-87.63,timezone:'America/Chicago'},
    mexico:{name:'Mexico City, Mexico',latitude:19.43,longitude:-99.13,timezone:'America/Mexico_City'},
    sydney:{name:'Sydney, Australia',latitude:-33.87,longitude:151.21,timezone:'Australia/Sydney'},
    cape:{name:'Cape Town, South Africa',latitude:-33.92,longitude:18.42,timezone:'Africa/Johannesburg'},
    sao:{name:'São Paulo, Brazil',latitude:-23.55,longitude:-46.63,timezone:'America/Sao_Paulo'},
    buenos:{name:'Buenos Aires, Argentina',latitude:-34.60,longitude:-58.38,timezone:'America/Argentina/Buenos_Aires'},
} satisfies Record<string,WeatherLocation>;

export function weatherLocation(target:string|null,lat:string|null,lon:string|null):WeatherLocation|null {
    if(target && Object.hasOwn(weatherLocations,target)) return weatherLocations[target as keyof typeof weatherLocations];
    const decimal=/^-?\d{1,3}(?:\.\d{1,5})?$/;
    if(target!=='custom'||!lat||!lon||!decimal.test(lat)||!decimal.test(lon)) return null;
    const latitude=Number(lat),longitude=Number(lon);
    if(Math.abs(latitude)>90||Math.abs(longitude)>180)return null;
    return {name:`Land near ${latitude}°, ${longitude}°`,latitude,longitude,timezone:'GMT'};
}

const dayMs=86400000;
export function addWeatherDays(iso:string,days:number) {
    return new Date(Date.parse(iso+'T00:00:00Z')+days*dayMs).toISOString().slice(0,10);
}
export function localWeatherDate(now:number,timezone:string) {
    const parts=new Intl.DateTimeFormat('en-GB',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(now));
    const part=(name:string)=>parts.find(v=>v.type===name)?.value;
    return `${part('year')}-${part('month')}-${part('day')}`;
}
export function weatherSeasonIndex(iso:string) {
    // Use a fixed leap calendar for a consistent February 29 and a circular New Year window.
    return (Date.parse('2000-'+iso.slice(5)+'T00:00:00Z')-Date.UTC(2000,0,1))/dayMs;
}

export type ClimateDay={date:string;high:number};
export type ModelDay={date:string;european:number;american:number};
export type WeatherDay = ModelDay & {threshold:number;median:number};
function quantile(sorted:number[],p:number) {return sorted[Math.ceil(p*sorted.length)-1];}
function hotRun(days:boolean[]) {
    let longest=0,run=0;
    for(const hot of days){run=hot?run+1:0;longest=Math.max(run,longest);}
    return longest;
}
export function weatherAgreement(days: WeatherDay[]) {
    return {sharedRun: hotRun(days.map(d => d.european > d.threshold && d.american > d.threshold))};
}
function climateSamples(history:ClimateDay[]) {
    const samples=Array.from({length:366},()=>[] as number[]);
    for(const row of history){
        const year=Number(row.date.slice(0,4));
        if(year>=1991&&year<=2020) samples[weatherSeasonIndex(row.date)].push(row.high);
    }
    return (center:number):[number,number]=>{
        const nearby=Array.from({length:15},(_,i)=>samples[(366+center+i-7)%366]).flat().sort((a,b)=>a-b);
        if(nearby.length<425)throw new Error('Incomplete seasonal temperature history.');
        return [quantile(nearby,0.5),quantile(nearby,0.9)];
    };
}
export function climateYear(history:ClimateDay[]) {
    const sample=climateSamples(history);
    return Array.from({length:366},(_,i)=>sample(i));
}
export function compareWeather(history:ClimateDay[],forecast:ModelDay[]) {
    return compareForecast(forecast,climateSamples(history));
}
export function compareForecast(forecast:ModelDay[],sample:(index:number)=>number[]) {
    if(forecast.length!==7)throw new Error('The forecast must span seven full days.');
    const days:WeatherDay[]=forecast.map(day=>{
        const [median,threshold]=sample(weatherSeasonIndex(day.date));
        if(!Number.isFinite(median)||!Number.isFinite(threshold)||threshold<median)throw new Error('Invalid climate publication.');
        return {...day,median,threshold};
    });
    const european=days.map(day=>day.european>day.threshold),american=days.map(day=>day.american>day.threshold);
    const runs={european:hotRun(european),american:hotRun(american)};
    const hotDays={european:european.filter(Boolean).length,american:american.filter(Boolean).length};
    const disagreementDays=days.filter((_,i)=>european[i]!==american[i]).length;
    return {days,runs,hotDays,disagreementDays,...weatherAgreement(days)};
}

export type WeatherResult=ReturnType<typeof compareWeather>&{
    location:WeatherLocation; checkedAt:string; forecastUrl:string; archiveUrl:string;
    forecastMode?:'live'|'verified copy';
    forecastPublicationUrl?:string;
    precipitation?:{european:number;american:number}|null;
};
