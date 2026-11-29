// node --use-env-proxy scripts/sync-weather-publication.mjs
// Data-only build operation. Write the whole verified publication atomically.
import {readFile,writeFile,rename,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {captureWeather} from '../lib/server/weather-data.ts';
import {weatherLocations} from '../lib/core/weather.ts';

const output=fileURLToPath(new URL('../lib/server/weather-publication.json',import.meta.url));
const old=JSON.parse(await readFile(output,'utf8')),next={};
const entries=Object.entries(weatherLocations);
for(const [key,location] of entries){
    let result;
    for(let attempt=0;attempt<3;attempt++)try{
        result=await captureWeather(location,old[key]);break;
    }catch(error){
        if(!/HTTP 429/.test(error.message)||attempt===2)throw error;
        console.log(key,'provider rate limit; waiting for next allowance');
        await delay(61_000);
    }
    next[key]=result;
    const dates=JSON.parse(result.forecastRaw).daily.time;
    console.log(key,result.forecastCheckedAt,dates[0],dates.at(-1),'366 seasonal thresholds');
}
const temporary=output+'.'+randomUUID()+'.new';
try{
    await writeFile(temporary,JSON.stringify(next)+'\n',{flag:'wx'});
    await rename(temporary,output);
}finally{await rm(temporary,{force:true});}
