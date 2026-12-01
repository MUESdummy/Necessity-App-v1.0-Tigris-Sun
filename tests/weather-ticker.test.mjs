import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {context} from '../scripts/qa/isolated-runtime.mjs';
import {weatherLocations} from '../lib/core/weather.ts';
import {captureWeatherReceipt} from '../lib/server/weather-data.ts';
import bundled from '../lib/server/weather-publication.json' with {type:'json'};

test('weather ticker can recover both models from a verified daily release after a slow transfer',async()=>{
    const {readTicker}=await import('../lib/server/ticker-evidence.ts');
    const place=weatherLocations.riyadh,day=86_400_000;
    const now=Date.parse(bundled.riyadh.forecastCheckedAt)+4*day;
    const simulatedModels=async url=>{
        const days=Array.from({length:9},(_,i)=>
            new Date(Date.parse(url.searchParams.get('start_date')+'T00:00:00Z')+i*day).toISOString().slice(0,10));
        return Response.json({latitude:place.latitude,longitude:place.longitude,timezone:place.timezone,
            daily_units:{time:'iso8601',temperature_2m_max_ecmwf_ifs025:'°C',temperature_2m_max_gfs_global:'°C'},
            daily:{time:days,temperature_2m_max_ecmwf_ifs025:days.map(()=>24),temperature_2m_max_gfs_global:days.map(()=>26)}});
    };
    const receipt=await captureWeatherReceipt(place,now-3600_000,simulatedModels);
    const urlDate=JSON.parse(receipt.forecastRaw).daily.time;
    const original=globalThis.fetch;
    try{
        globalThis.fetch=async(input,opts={})=>{
            if(new URL(input).hostname!=='raw.githubusercontent.com')return new Response(null,{status:503});
            await delay(3800,undefined,{signal:opts.signal});
            return Response.json({schema:1,forecasts:{riyadh:receipt}});
        };
        const value=await context.run({now},()=>readTicker(new URLSearchParams({kind:'weather',target:'riyadh'})));
        assert.deepEqual(value.readings.map(r=>r.value),['24 °C','26 °C']);
        assert.ok(value.readings.every(r=>urlDate.includes(r.period)&&r.url===receipt.forecastUrl));
        assert.match(value.note,/published model file/);
    }finally{globalThis.fetch=original;}
});
