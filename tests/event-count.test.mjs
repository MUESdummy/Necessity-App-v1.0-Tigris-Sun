import test from 'node:test';
import assert from 'node:assert/strict';
import { EVENT_DAYS, EVENT_DAY, eventEstimate } from '../lib/core/event-count.ts';
import { catalogURL, parseCatalog, runEventForecast } from '../lib/server/event-data.ts';

test('constant counts have zero rolling errors and future boundary is strictly after issue date', async () => {
    const now = Date.UTC(2026,10,27,16);
    const end = Math.floor(now / EVENT_DAY)*EVENT_DAY;
    const records = Array.from({length:EVENT_DAYS},(_,i) => ({
        publication_date:new Date(end-(i+1)*EVENT_DAY).toISOString().slice(0,10), document_number:String(i), type:'Proposed Rule', agencies:[{slug:'environmental-protection-agency'}],
    }));
    const output = await runEventForecast('epa-proposals',async (u) => {
        const from=u.searchParams.get('conditions[publication_date][gte]'), until=u.searchParams.get('conditions[publication_date][lte]');
        assert.ok(until<='2026-11-26');
        const chunk=records.filter(row=>row.publication_date>=from && row.publication_date<=until);
        return Response.json({count:chunk.length,results:chunk});
    },now);
    assert.equal(output.estimate,7);
    assert.deepEqual([output.lower,output.upper,output.mae,output.previousWeekMae,output.cases,output.hits],[7,7,0,0,208,208]);
    assert.deepEqual([output.targetStart,output.targetEnd],['2026-11-28','2026-12-04']);
});

test('seismic filters distinguish the region, enforce magnitude and exclude the incomplete day', () => {
    const japan = catalogURL('japan-m50',0,EVENT_DAY);
    assert.equal(japan.searchParams.get('minlatitude'),'29');
    assert.equal(japan.searchParams.get('minmagnitude'),'5.0');
    assert.equal(japan.searchParams.get('endtime'),'1970-01-01T23:59:59.999Z');
    assert.equal(catalogURL('world-m55',0,EVENT_DAY).searchParams.get('minlatitude'),null);
});

test('truncation, stale data, short series and duplicate source records cause abstention', async () => {
    assert.throws(() => parseCatalog('faa-proposals',{count:3,results:[]}));
    assert.throws(() => parseCatalog('world-m55',{type:'FeatureCollection',metadata:{status:200,count:2000},features:Array(2000).fill({})}));
    assert.throws(() => eventEstimate([1]));
    assert.throws(() => eventEstimate(Array(EVENT_DAYS).fill(0)));
    const row={document_number:'1',publication_date:'2026-11-25',type:'Proposed Rule',agencies:[{slug:'environmental-protection-agency'}]};
    await assert.rejects(runEventForecast('epa-proposals',async () => Response.json({count:2,results:[row,row]}),Date.UTC(2026,10,27)),/Inconsistent/);
});

test('withholds last day before historical target, keeping future spike out of fitted counts', () => {
    const counts = Array(EVENT_DAYS).fill(1);
    counts[EVENT_DAYS - 1] = 17;
    const result = eventEstimate(counts);
    assert.equal(result.mae,16/208); // the spike is unknown when making the last forecast
    assert.equal(result.previousWeekMae,16/208);
    assert.equal(result.hits,207);
    assert.equal(result.estimate,7+16/52);
});

test('accepts an untruncated USGS GeoJSON response with optional count omitted', () => {
    const payload={type:'FeatureCollection',metadata:{status:200,limit:2000},features:[{id:'us1',properties:{type:'earthquake',time:123,mag:5.2},geometry:{type:'Point',coordinates:[142,38,5]}}]};
    assert.deepEqual(parseCatalog('japan-m50',payload),[{id:'us1',time:123}]);
    assert.throws(() => parseCatalog('japan-m50',{...payload,metadata:{status:200,count:5}}));
});


test('rejects records outside the selected event definition even if the provider returns a successful query', () => {
    const quake = {id:'us-1', properties:{type:'earthquake',mag:5.0,time:123}, geometry:{type:'Point',coordinates:[129,29,12]}};
    const geo = row => ({type:'FeatureCollection',metadata:{status:200},features:[row]});
    assert.equal(parseCatalog('japan-m50',geo(quake)).length,1);
    assert.throws(() => parseCatalog('world-m55',geo(quake)));
    assert.throws(() => parseCatalog('japan-m50',geo({...quake,geometry:{type:'Point',coordinates:[150,29,12]}})));
    const doc = {document_number:'1',publication_date:'2026-11-25',type:'Proposed Rule',agencies:[{slug:'environmental-protection-agency'}]};
    const register = row => ({count:1,results:[row]});
    assert.equal(parseCatalog('epa-proposals',register(doc)).length,1);
    assert.throws(() => parseCatalog('faa-proposals',register(doc)));
    assert.throws(() => parseCatalog('epa-proposals',register({...doc,type:'Rule'})));
    assert.throws(() => parseCatalog('epa-proposals',register({...doc,publication_date:'2026-02-30'})));
});
