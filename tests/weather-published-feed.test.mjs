import test from 'node:test';
import assert from 'node:assert/strict';
import bundled from '../lib/server/weather-publication.json' with {type:'json'};
import {weatherLocations} from '../lib/core/weather.ts';
import {runWeatherForecast} from '../lib/server/weather-data.ts';
import {refreshWeatherFeed} from '../scripts/refresh-weather-feed.mjs';

const {riyadh,cairo,delhi}=weatherLocations;
const copy=bundled.riyadh,at=Date.parse(copy.forecastCheckedAt)+60_000;
const receipt=Object.fromEntries(Object.entries(copy).filter(([field])=>field!=='climate'));
const localOutdated={riyadh:{...copy,forecastCheckedAt:new Date(at-3*86400000).toISOString()}};
const dataURL='https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/blob/weather-data/forecasts.json';
const rawURL='https://raw.githubusercontent.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/weather-data/forecasts.json';
const apiURL='https://api.github.com/repos/MUESdummy/Necessity-App-v1.0-Tigris-Sun/contents/forecasts.json?ref=weather-data';

test('daily archived model highs cover all seven dates after a host-wide provider outage',async()=>{
    for(const endpoint of [rawURL,apiURL]){
        const urls=[];
        const result=await runWeatherForecast(riyadh,{now:at,archive:localOutdated,request:async(url,init)=>{
            urls.push(url.href);
            if(url.href===endpoint){
                assert.equal(init.redirect,'manual');
                return Response.json({schema:1,forecasts:{riyadh:receipt}});
            }
            return new Response(null,{status:503});
        }});
        assert.equal(result.forecastPublicationUrl,dataURL);
        assert.equal(result.checkedAt,copy.forecastCheckedAt);
        assert.equal(result.forecastUrl,receipt.forecastUrl);
        assert.equal(result.days.length,7);
        assert.ok(urls.includes(endpoint));
        assert.ok(!urls.some(url=>url.startsWith('https://api.met.no/')));
    }
});

test('a forecast redirect body is ignored and only the separately configured daily mirror may supply the receipt',async()=>{
    const calls=[],feed=JSON.stringify({schema:1,forecasts:{riyadh:receipt}});
    const redirect=new Response(feed,{status:307,headers:{Location:'https://other.example.invalid/weather'}});
    const result=await runWeatherForecast(riyadh,{now:at,archive:localOutdated,request:async(url,init)=>{
        calls.push(url.href);
        assert.equal(init.redirect,'manual');
        if(url.href===rawURL)return redirect;
        if(url.href===apiURL)return new Response(feed);
        return new Response(null,{status:503});
    }});
    assert.equal(result.forecastPublicationUrl,dataURL);
    assert.equal(redirect.bodyUsed,false);
    assert.ok(calls.indexOf(rawURL)>=0&&calls.indexOf(apiURL)>calls.indexOf(rawURL));
    assert.ok(!calls.some(url=>url.includes('example.invalid')));
});

test('a valid local forecast avoids both GitHub hosts',async()=>{
    let network=0;
    const result=await runWeatherForecast(riyadh,{now:at,request:async url=>{
        assert.equal(url.hostname,'api.open-meteo.com');network++;
        return new Response(null,{status:429});
    }});
    assert.equal(network,1);
    assert.equal(result.forecastMode,'verified copy');
    assert.equal(result.forecastPublicationUrl,undefined);
});

test('daily fallback rejects stale, mismatched and altered records and incompatible publications',async()=>{
    const valid={schema:1,forecasts:{riyadh:receipt}};
    for(const [now,payload] of [
        [at+48*3600000,valid], [at,{...valid,schema:2}], [at,{schema:1,forecasts:{}}],
        ...[{...receipt,forecastRaw:receipt.forecastRaw+' '}, {...receipt,forecastReceiptSha256:''},
            {...receipt,forecastCheckedAt:new Date(at-10).toISOString()},bundled.cairo]
            .map(record=>[at,{schema:1,forecasts:{riyadh:record}}]),
    ]){
        await assert.rejects(runWeatherForecast(riyadh,{now,archive:localOutdated,request:async url=>
            url.href===rawURL||url.href===apiURL?Response.json(payload):new Response(null,{status:503})}));
    }
});

test('publisher refreshes each healthy city, keeps eligible originals and drops expired city receipts',async()=>{
    const now=Math.max(at,Date.parse(bundled.cairo.forecastCheckedAt)+60_000);
    const previous={schema:1,forecasts:{cairo:bundled.cairo,delhi:{...bundled.delhi,forecastCheckedAt:'2000-01-01T00:00:00Z'}}};
    const outcome=await refreshWeatherFeed(previous,{now:()=>now,places:{riyadh,cairo,delhi},request:async url=>{
        assert.equal(url.hostname,'api.open-meteo.com');
        return url.searchParams.get('latitude')===String(riyadh.latitude)?
            new Response(receipt.forecastRaw):new Response(null,{status:429});
    }});
    assert.deepEqual(outcome.updated,['riyadh']);
    assert.deepEqual(outcome.retained,['cairo']);
    assert.deepEqual(outcome.unavailable,['delhi']);
    assert.equal(outcome.feed.forecasts.cairo.forecastCheckedAt,bundled.cairo.forecastCheckedAt);
    assert.deepEqual(Object.keys(outcome.feed.forecasts.cairo).sort(),Object.keys(receipt).sort());
    assert.deepEqual(Object.keys(outcome.feed.forecasts.riyadh).sort(),Object.keys(receipt).sort());
    assert.equal(outcome.feed.forecasts.riyadh.forecastCheckedAt,new Date(now).toISOString());
});

test('an expired but authentic weather record keeps its original timestamp during a partial source outage',async()=>{
    const now=at+72*3600000;
    const previous={schema:1,forecasts:{riyadh:receipt}};
    const result=await refreshWeatherFeed(previous,{now:()=>now,places:{riyadh},request:async()=>new Response(null,{status:503})});
    assert.deepEqual(result.feed.forecasts.riyadh,receipt);
    assert.deepEqual(result.updated,[]);
    assert.deepEqual(result.unavailable,['riyadh']);
});
