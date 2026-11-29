import test from 'node:test';
import assert from 'node:assert/strict';
import { forecastSunspots, monthIndex, skySources } from '../lib/core/sky.ts';
import { attachRadio, nextPhases, parseSunspotCSV, runSky } from '../lib/server/sky-data.ts';

const now=new Date('2026-11-27T18:00:00Z');
const series=Array.from({length:660},(_,i)=>({month:monthIndex(now)-660+i,spots:50,flux:111}));
const table=`Universal Time (UT)
 2026                                       Jan  3  10:03     Jan 10  15:48      00h01m
        Nov  9  07:02     Nov 17  11:48     Nov 24  14:53     Dec  1  06:09
        Dec  9  00:52     Dec 17  05:43     Dec 24  01:28     Dec 30  18:59
 2027   Jan  7  20:24     Jan 15  20:34     Jan 22  12:17     Jan 29  10:55`;
test('a flat measured series yields the same value in all 240 test months',()=>{
    const r=forecastSunspots(series,now);
    assert.equal(r.hits,240);assert.equal(r.tests,240);assert.equal(r.error,0);
    assert.deepEqual([r.lower,r.upper],[50,50]);assert.equal(r.wide,false);
    assert.equal(r.target,'December 2026');assert.equal(r.testStart,'November 2006');
});
test('an unprecedented final jump cannot retroactively change its own prediction or interval',()=>{
    const jumped=series.map((row,i)=>i===series.length-1?{...row,spots:170}:row);
    const r=forecastSunspots(jumped,now);
    assert.equal(r.hits,239);
    assert.equal(r.error,120/240);
    assert.equal(r.flatError,120/240);
});
test('malformed, stale, missing and duplicate monthly inputs fail closed',()=>{
    assert.throws(()=>forecastSunspots(series.slice(0,-4),now));
    assert.throws(()=>forecastSunspots(series.filter((_,i)=>i!==45),now));
    assert.throws(()=>forecastSunspots([...series,series.at(-1)],now));
    assert.throws(()=>parseSunspotCSV('2026;11;2026.9; -1;10;100;0',now));
    const raw='2026;10;2026.79;45.7;10.2;1126;0\n2026;11;2026.9;9.0;1;20;0';
    const rows=parseSunspotCSV(raw,now);
    assert.equal(rows.length,1);assert.equal(rows[0].spots,45.7);
    assert.equal(attachRadio(rows,JSON.stringify([{'time-tag':'2026-10','f10.7':108.47}]))[0].flux,108.47);
    assert.equal(attachRadio(rows,'[]')[0].flux,null);
    assert.throws(()=>attachRadio(rows,'[{"time-tag":"2026-10","f10.7":110},{"time-tag":"2026-10","f10.7":111}]'));
});
test('NASA table preserves leading blanks, UT, year boundaries, strict future times and phase order', async()=>{
    const r=await runSky('moon',now,async url=>{assert.equal(url,skySources.moon);return new Response(table);});
    assert.deepEqual(r.phases.map(p=>[p.phase,p.at.slice(0,16)]),[
        ['Last quarter','2026-12-01T06:09'],['New moon','2026-12-09T00:52'],
        ['First quarter','2026-12-17T05:43'],['Full moon','2026-12-24T01:28']]);
    assert.equal(nextPhases(table,new Date('2026-12-24T01:28Z'))[1].at,'2027-01-07T20:24:00.000Z');
    assert.throws(()=>nextPhases(table.replace('Dec 17  05:43','              '),now));
    assert.throws(()=>nextPhases(table.replace('Universal Time (UT)','Local'),now));
});
test('a secondary radio outage still produces a measured sunspot result and is disclosed', async()=>{
    const csv=series.map(r=>[Math.floor(r.month/12),String((r.month%12)+1).padStart(2,'0'),0,r.spots,5,500,1].join(';')).join('\n');
    const reply=await runSky('sunspots',now,async url=>url===skySources.sunspots?new Response(csv):new Response('',{status:503}));
    assert.equal(reply.flux,null);assert.equal(reply.trend,false);assert.equal(reply.estimate,50);
    await assert.rejects(runSky('sunspots',now,async()=>new Response('',{status:503})),/Observatory unavailable/);
});

test('removing the solar consistency threshold preserves the radio requirement and fallback',()=>{
    const withoutRadio=series.map((row,i)=>({...row,spots:40+i%19,flux:null}));
    const noFlux=forecastSunspots(withoutRadio,now);
    assert.equal(noFlux.thresholdComparison.ties,240);
    assert.equal(noFlux.thresholdError,noFlux.radioOnlyError);
    const changing=series.map((row,i)=>({...row,spots:40+i%11+(i%2)*20,flux:60+i%11+(i%2)*20}));
    const tested=forecastSunspots(changing,now);
    assert.ok(tested.thresholdComparison.ties<240);
    assert.ok(Math.abs(tested.radioOnlyError-tested.thresholdError-tested.thresholdComparison.meanGain)<1e-10);
});
