import assert from 'node:assert/strict';
import test from 'node:test';
import {runMetWeather} from '../lib/server/met-weather.ts';
import {weatherLocations} from '../lib/core/weather.ts';
const issue=Date.UTC(2026,10,27,21), start=Date.UTC(2026,10,28);
const place=weatherLocations.sydney;
const unit={air_temperature_min:'celsius',air_temperature_max:'celsius',precipitation_amount:'mm'};
function payload(){
    const timeseries=Array.from({length:28},(_,i)=>({time:new Date(start+i*6*3600000).toISOString(),
        data:{next_6_hours:{details:{air_temperature_min:8+i%4,air_temperature_max:20+i%4,precipitation_amount:1+i%4}}}}));
    // Intervening overlapping windows must not be included twice.
    timeseries.push({time:new Date(start+3600000).toISOString(),data:{next_6_hours:{details:{air_temperature_min:1,air_temperature_max:40,precipitation_amount:500}}}});
    return {type:'Feature',geometry:{type:'Point',coordinates:[place.longitude,place.latitude]},
        properties:{meta:{updated_at:new Date(issue-3600000).toISOString(),units:{...unit}},timeseries}};
}
test('MET alternative returns actual seven-day UTC extrema and precipitation from four disjoint periods per day',async()=>{
    const r=await runMetWeather(place,async(url,init)=>{
        assert.equal(url.hostname,'api.met.no');assert.ok(init.headers['User-Agent'].includes('MUESdummy/Necessity-App-v1.0-Tigris-Sun'));
        assert.equal(url.searchParams.get('lat'),place.latitude.toFixed(4));
        return Response.json(payload());
    },issue);
    assert.equal(r.kind,'met');assert.equal(r.days.length,7);
    assert.deepEqual(r.days[0],{date:'2026-11-28',low:8,high:23,precipitation:10});
    assert.equal(r.days.at(-1).date,'2026-12-04');
    assert.equal(r.runs,undefined);assert.equal(r.confidence,undefined);
});
test('MET refuses missing periods, implausible dates or temperatures, wrong units, duplicate records and wrong coordinates',async()=>{
    for(const alter of [
        data=>data.properties.timeseries.splice(0,1),
        data=>data.properties.timeseries.push(data.properties.timeseries[3]),
        data=>data.geometry.coordinates.reverse(),
        data=>data.properties.meta.updated_at=new Date(issue-19*3600000).toISOString(),
        data=>data.properties.meta.updated_at=new Date(issue+3600000).toISOString(),
        data=>data.properties.meta.units.precipitation_amount='inches',
        data=>data.properties.timeseries[0].data.next_6_hours.details.air_temperature_min=45,
        data=>data.properties.timeseries[0].data.next_6_hours.details.precipitation_amount=-1,
    ]) {
        const data=payload();alter(data);
        await assert.rejects(runMetWeather(place,async()=>Response.json(data),issue));
    }
});
