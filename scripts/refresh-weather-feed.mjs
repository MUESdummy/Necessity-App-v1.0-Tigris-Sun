import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {weatherLocations} from '../lib/core/weather.ts';
import {captureWeatherReceipt,validatedDailyReceipt} from '../lib/server/weather-data.ts';

export async function refreshWeatherFeed(previous,{now=Date.now,request=fetch,places=weatherLocations}={}){
    const forecasts={},updated=[],retained=[],unavailable=[];
    for(const [key,place] of Object.entries(places)){
        const at=now();
        try{
            forecasts[key]=await captureWeatherReceipt(place,at,request);
            updated.push(key);
        }catch{
            try{
                if(previous?.schema!==1)throw new Error('No previous feed.');
                const {record}=await validatedDailyReceipt(previous.forecasts?.[key],place,at);
                forecasts[key]=record;
                retained.push(key);
            }catch{
                unavailable.push(key);
                // Keep the original dated receipt for audit. The runtime still
                // rejects it when its age or covered dates no longer qualify.
                const record=previous?.schema===1?previous.forecasts?.[key]:null;
                const original=Date.parse(record?.forecastCheckedAt);
                if(Number.isFinite(original)&&original<=at){
                    try{forecasts[key]=(await validatedDailyReceipt(record,place,original)).record;}
                    catch{/* Incomplete or altered records are not republished. */}
                }
            }
        }
    }
    return {feed:{schema:1,forecasts},updated,retained,unavailable};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const [previousPath,outputPath]=process.argv.slice(2);
    if(!previousPath||!outputPath)throw new Error('Pass the previous feed path and the output path.');
    let previous;
    try{previous=JSON.parse(await readFile(previousPath,'utf8'));}
    catch(error){if(error.code!=='ENOENT')throw error;}
    const {feed,updated,retained,unavailable}=await refreshWeatherFeed(previous);
    console.log('Updated:',updated.join(', ')||'none');
    if(retained.length)console.warn('::warning::Kept eligible previous observations for '+retained.join(', '));
    if(unavailable.length)console.warn('::warning::No current observations for '+unavailable.join(', '));
    if(!updated.length)throw new Error('No fresh weather observations. Kept the previously published branch.');
    await writeFile(outputPath,JSON.stringify(feed)+'\n');
}
