import test from 'node:test';
import assert from 'node:assert/strict';
import {weatherLocation,weatherLocations,addWeatherDays,localWeatherDate,compareWeather} from '../lib/core/weather.ts';
import {runWeatherForecast as forecast,captureWeather} from '../lib/server/weather-data.ts';
const runPublishedWeather=(place,request,now,archive,database)=>forecast(place,{request,now,archive,database});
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
        const length=1+(Date.parse(q.get('end_date'))-Date.parse(q.get('start_date')))/86400000;
        const time=archive?dates:Array.from({length},(_,i)=>addWeatherDays(q.get('start_date'),i));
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
            r.daily[field]=Array(r.daily.time.length).fill(daily);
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
            r.daily['precipitation_sum_'+m]=r.daily.time.map((_,i)=>i+1);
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
    await assert.rejects(runPublishedWeather(location,outage,time+48*3600000+1,archive));
    const nearMidnight=Date.UTC(2026,10,28,12,59);
    const recorded=await captureWeather(location,undefined,nearMidnight,original);
    const rolled=await runPublishedWeather(location,outage,nearMidnight+120000,{sydney:recorded});
    assert.deepEqual([rolled.days[0].date,rolled.days.at(-1).date],['2026-11-30','2026-12-06']);
    assert.equal(rolled.checkedAt,recorded.forecastCheckedAt);
    assert.deepEqual(rolled.precipitation,{european:35,american:35});
    await assert.rejects(runPublishedWeather(location,outage,nearMidnight+120000,{sydney:{...recorded,forecastCheckedAt:new Date(nearMidnight+60000).toISOString()}}));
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

test('a shared forecast survives another request, a local midnight and a provider outage',async()=>{
    const {DatabaseSync}=await import('node:sqlite');
    const sql=new DatabaseSync(':memory:');
    sql.exec('CREATE TABLE feed_cache(key TEXT PRIMARY KEY,payload TEXT,fetched_at INTEGER NOT NULL,lease_until INTEGER NOT NULL)');
    const database={prepare:query=>({bind:(...values)=>({
        first:async()=>sql.prepare(query).get(...values)??null,
        run:async()=>sql.prepare(query).run(...values),
    })})};
    const now=Date.UTC(2026,10,29,20,58), place=weatherLocations.riyadh;
    const readings=feeds((row,archive)=>{
        if(archive)return;
        for(const model of ['ecmwf_ifs025','gfs_global']){
            row.daily_units['precipitation_sum_'+model]='mm';
            row.daily['precipitation_sum_'+model]=row.daily.time.map((_,i)=>i+1);
        }
    });
    try{
        // The bundled forecast is expired, but its verified fixed climate normal remains usable.
        const snapshot=await captureWeather(place,undefined,now-3*86400000,readings),archive={riyadh:snapshot};
        const live=await runPublishedWeather(place,readings,now,archive,database);
        assert.equal(live.forecastMode,'live');
        const hot=await runPublishedWeather(place,()=>assert.fail('Unexpected source request'),now+60_000,archive,database);
        assert.deepEqual(hot.days,live.days);
        assert.equal(hot.forecastMode,'verified copy');
        // Force the refresh to run rather than hitting the 15-minute cache.
        sql.exec('UPDATE feed_cache SET fetched_at=0');
        const hits=[],down=async url=>{hits.push(url.hostname);return Response.json({},{status:503});};
        const rolled=await runPublishedWeather(place,down,now+4*60000,archive,database);
        assert.deepEqual(hits,['api.open-meteo.com']);
        assert.deepEqual([rolled.days[0].date,rolled.days.at(-1).date],['2026-12-01','2026-12-07']);
        assert.equal(rolled.checkedAt,live.checkedAt);
        assert.equal(rolled.forecastUrl,live.forecastUrl);
        assert.deepEqual(rolled.precipitation,{european:35,american:35});
        await assert.rejects(runPublishedWeather(place,down,now+48*3600000+1,archive,database));
    }finally{sql.close();}
});

test('custom coordinates cannot inherit a preset during an outage, and stale HTTP responses cannot renew a copy',async()=>{
    const now=Date.UTC(2026,10,29,20),place=weatherLocations.riyadh;
    const outage=async()=>Response.json({},{status:503});
    const custom=weatherLocation('custom','24.7136','46.6753');
    await assert.rejects(forecast(custom,{request:outage,now}));
    const live=feeds();
    for(const header of [{date:new Date(now-2*3600000).toUTCString()},{age:'7200'},{date:'invalid'}]){
        const fetchOld=async url=>{
            if(url.hostname==='api.met.no')return outage();
            const response=await live(url);
            if(url.hostname==='api.open-meteo.com')for(const [k,v] of Object.entries(header))response.headers.set(k,v);
            return response;
        };
        await assert.rejects(runWeatherForecast(place,fetchOld,now));
    }
});

test('each bundled city reproduces its provider highs across a local midnight during an outage',async()=>{
    const {default:publication}=await import('../lib/server/weather-publication.json',{with:{type:'json'}});
    assert.deepEqual(Object.keys(publication).sort(),Object.keys(weatherLocations).sort());
    const down=async()=>new Response(null,{status:503});
    for(const [name,place] of Object.entries(weatherLocations)){
        const copy=publication[name],checked=Date.parse(copy.forecastCheckedAt),raw=JSON.parse(copy.forecastRaw);
        const tomorrow=addWeatherDays(localWeatherDate(checked,place.timezone),1);
        // Walk across this city's actual midnight, including seasonal clock changes.
        let afterMidnight=checked;
        while(localWeatherDate(afterMidnight,place.timezone)!==tomorrow)afterMidnight+=3600000;
        const result=await forecast(place,{now:afterMidnight,request:down,archive:publication});
        assert.equal(result.forecastMode,'verified copy',name);
        assert.equal(result.checkedAt,copy.forecastCheckedAt,name);
        assert.deepEqual(result.days.map(d=>d.date),raw.daily.time.slice(1,8),name);
        for(const [field,source] of [['european','ecmwf_ifs025'],['american','gfs_global']]){
            assert.deepEqual(result.days.map(d=>d[field]),raw.daily['temperature_2m_max_'+source].slice(1,8),name);
        }
    }
});

test('a negative rainfall record suppresses the comparison and retains both temperature series',async()=>{
    const now=Date.UTC(2026,10,29,9), place=weatherLocations.cairo;
    const model=feeds((r,archive)=>{
        if(archive)return;
        for(const provider of ['ecmwf_ifs025','gfs_global']){
            const field='precipitation_sum_'+provider;
            r.daily_units[field]='mm'; r.daily[field]=r.daily.time.map(()=>0);
        }
        r.daily.precipitation_sum_ecmwf_ifs025[3]=-0.1;
    });
    const saved=await captureWeather(place,undefined,now,model);
    const result=await forecast(place,{now,request:async()=>new Response(null,{status:503}),archive:{cairo:saved}});
    assert.equal(result.precipitation,null);
    assert.equal(result.days.length,7);
    assert.ok(result.days.every(d=>d.european===24&&d.american===25));
});
