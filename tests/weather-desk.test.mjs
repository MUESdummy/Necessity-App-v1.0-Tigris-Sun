import test from 'node:test';
import assert from 'node:assert/strict';
import {weatherLocation,weatherLocations,addWeatherDays,localWeatherDate,compareWeather} from '../lib/core/weather.ts';
import {runWeatherForecast as runPublishedWeather,captureWeather} from '../lib/server/weather-data.ts';
const runWeatherForecast=(place,request,now)=>runPublishedWeather(place,request,now,{});

const first='1991-01-01', last='2020-12-31';
const dates=Array.from({length:10958},(_,i)=>addWeatherDays(first,i));
assert.equal(dates.at(-1),last);
const climate=dates.map(date=>({date,high:20}));
const fixture=(targetStart,eu,us)=>eu.map((european,i)=>({date:addWeatherDays(targetStart,i),european,american:us[i]}));
test('three consecutive highs exceed the local threshold, a tie and separated hot days break persistence',()=>{
    const pattern=fixture('2028-02-26',[21,22,25,20,32,20,23],[22,20,22,20,22,20,25]);
    const result=compareWeather(climate,pattern);
    assert.equal(result.days[3].date,'2028-02-29');
    assert.equal(result.days[3].threshold,20);
    assert.deepEqual(result.runs,{european:3,american:1});
    assert.deepEqual(result.hotDays,{european:5,american:4});
    assert.equal(result.disagreementDays,1);
});

test('seasonal comparisons wrap across December and pick the right tail of prior years',()=>{
    const seasonal=climate.map(row=>({...row,high:['01','12'].includes(row.date.slice(5,7))?40:1}));
    const result=compareWeather(seasonal,fixture('2031-12-30',Array(7).fill(41),Array(7).fill(37)));
    assert.ok(result.days.every(day=>day.threshold===40));
    assert.equal(result.runs.european,7);
    assert.equal(result.runs.american,0);
    assert.equal(result.disagreementDays,7);
    assert.throws(()=>compareWeather(seasonal.slice(-100),result.days),/Incomplete/);
});

test('land coordinates use bounded numeric inputs and named places use local dates',()=>{
    assert.equal(weatherLocation('custom','-33.9','151.2').timezone,'GMT');
    for(const args of [['custom','0','181'],['custom','91','0'],['custom','',''],['constructor','0','0'],['custom','NaN','1'],['custom','1e0','0']]){
        assert.equal(weatherLocation(...args),null);
    }
    assert.equal(localWeatherDate(Date.UTC(2026,10,27,21,30),weatherLocations.sydney.timezone),'2026-11-28');
    assert.equal(localWeatherDate(Date.UTC(2026,10,27,21,30),weatherLocations.chicago.timezone),'2026-11-27');
});

function feeds(change=()=>{}){
    return async url=>{
        const archive=url.hostname==='archive-api.open-meteo.com',q=url.searchParams;
        const time=archive?dates:Array.from({length:7},(_,i)=>addWeatherDays(q.get('start_date'),i));
        const fields=archive?['temperature_2m_max']:['temperature_2m_max_ecmwf_ifs025','temperature_2m_max_gfs_global'];
        const result={timezone:q.get('timezone'),latitude:Number(q.get('latitude')),longitude:Number(q.get('longitude')),daily:{time:[...time]},daily_units:{time:'iso8601'}};
        fields.forEach((key,i)=>{result.daily_units[key]='°C';result.daily[key]=Array(time.length).fill(archive?20:24+i);});
        change(result,archive);
        return Response.json(result);
    };
}
test('request spans tomorrow through seven full local days and fetches the 1991–2020 normal',async()=>{
    const res=await runWeatherForecast(weatherLocations.sydney,feeds(),Date.UTC(2026,11,29,22,30));
    assert.deepEqual([res.days[0].date,res.days.at(-1).date],['2026-12-31','2027-01-06']);
    assert.deepEqual(res.runs,{european:7,american:7});
    assert.equal(new URL(res.archiveUrl).searchParams.get('start_date'),first);
    assert.equal(new URL(res.archiveUrl).searchParams.get('end_date'),last);
});
test('withhold the outlook when units, geography, dates or readings fail validation',async()=>{
    for(const mutate of [(r)=>{r.latitude=0;},(r)=>{r.daily.time[1]=r.daily.time[0];},r=>{r.daily_units.temperature_2m_max='°F';},
        r=>{r.daily.temperature_2m_max[1]=null;},r=>{r.timezone='America/Chicago';}]){
        await assert.rejects(runWeatherForecast(weatherLocations.sydney,feeds((row,archive)=>{if(archive)mutate(row);}),Date.UTC(2026,11,29)));
    }
});
test('weekly precipitation reports each model’s seven readings, retaining heat when a rainfall record is absent',async()=>{
    const wet=feeds((r,archive)=>{
        if(archive)return;
        for(const [model,daily] of [['ecmwf_ifs025',2],['gfs_global',0]]){
            const field='precipitation_sum_'+model;
            r.daily[field]=Array(7).fill(daily);
            r.daily_units[field]='mm';
        }
    });
    const time=Date.UTC(2026,11,29,22,30);
    assert.deepEqual((await runWeatherForecast(weatherLocations.sydney,wet,time)).precipitation,{european:14,american:0});
    assert.equal((await runWeatherForecast(weatherLocations.sydney,feeds(),time)).precipitation,null);
});

test('forecast publication matches the original dates, temperatures, rain and seasonal thresholds, and expires',async()=>{
    const time=Date.UTC(2026,10,27,22,0);
    const location=weatherLocations.sydney;
    const original=feeds((r,archive)=>{
        if(archive)return;
        for(const m of ['ecmwf_ifs025','gfs_global']){
            r.daily_units['precipitation_sum_'+m]='mm';
            r.daily['precipitation_sum_'+m]=Array(7).fill(2);
        }
    });
    const expected=await runWeatherForecast(location,original,time);
    const saved=await captureWeather(location,undefined,time,original), archive={sydney:saved};
    const outage=async()=>Response.json({}, {status:429});
    const copied=await runPublishedWeather(location,outage,time+3600000,archive);
    assert.deepEqual(copied.days,expected.days);
    assert.deepEqual(copied.precipitation,expected.precipitation);
    assert.equal(copied.checkedAt,expected.checkedAt);assert.equal(copied.forecastMode,'verified copy');
    const queried=[];
    const live=await runPublishedWeather(location,async(url,options)=>{queried.push(url.hostname);return original(url,options);},time,archive);
    assert.deepEqual(queried,['api.open-meteo.com']);assert.equal(live.forecastMode,'live');
    await assert.rejects(runPublishedWeather(location,outage,time-1,archive));
    await assert.rejects(runPublishedWeather(location,outage,time+19*3600000,archive));
    await assert.rejects(runPublishedWeather(location,outage,time+86400000,archive));
    const nearMidnight=Date.UTC(2026,10,28,12,59);
    const recorded=await captureWeather(location,undefined,nearMidnight,original);
    await assert.rejects(runPublishedWeather(location,outage,nearMidnight+120000,{sydney:recorded}));
    await assert.rejects(runPublishedWeather(location,outage,time,{sydney:{...saved,forecastRaw:saved.forecastRaw+' '}}));
    await assert.rejects(runPublishedWeather(location,outage,time,{sydney:{...saved,climate:{...saved.climate,thresholdSha256:'wrong'}}}));
    await assert.rejects(runPublishedWeather({...location,longitude:150},outage,time,archive));
});

test('agreement on a warm spell requires the same three consecutive dates in both models',async()=>{
    const {compareForecast}=await import('../lib/core/weather.ts');
    const rows=Array.from({length:7},(_,i)=>({date:'2026-07-0'+(i+1),european:i<3?21:20,american:i>=4?21:20}));
    const result=compareForecast(rows,()=>[18,20]);
    assert.deepEqual(result.runs,{european:3,american:3});
    assert.equal(result.sharedRun,0);
    assert.equal(compareForecast(rows.map(row=>({...row,american:row.european})),()=>[18,20]).sharedRun,3);
});
