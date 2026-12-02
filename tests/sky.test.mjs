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

test('transient failures at both observatories recover during the same forecast request',async()=>{
    const counts=new Map();
    const csv=series.map(r=>[Math.floor(r.month/12),String(r.month%12+1).padStart(2,'0'),0,r.spots,5,500,1].join(';')).join('\n');
    const result=await runSky('sunspots',now,async url=>{
        const attempt=(counts.get(url)??0)+1;
        counts.set(url,attempt);
        if(attempt===1)return new Response(null,{status:503});
        return url===skySources.sunspots?new Response(csv):Response.json([]);
    });
    assert.deepEqual([...counts.values()],[2,2]);
    assert.equal(result.sunspotSource,'silso');
    assert.deepEqual([result.estimate,result.tests],[50,240]);
});

test('the complete solar forecast times out at thirty seconds even if both providers hang',async t=>{
    t.mock.timers.enable({apis:['setTimeout']});
    const signals=[];
    const pending=runSky('sunspots',now,async(_url,{signal})=>{
        signals.push(signal);
        return new Promise(()=>{});
    });
    const checked=assert.rejects(pending,/observatory check timed out/);
    t.mock.timers.tick(30_000);
    await checked;
    assert.equal(signals.length,2);
    assert.ok(signals.every(signal=>signal.aborted));
});

test('a SILSO outage uses the observed international series from NOAA at the month boundary', async()=>{
    const issue=new Date('2026-12-01T00:00:01Z');
    const noaa=Array.from({length:661},(_,i)=>{
        const month=series[0].month+i;
        return {'time-tag':new Date(Date.UTC(Math.floor(month/12),month%12,1)).toISOString().slice(0,7),
            ssn:42,'observed_swpc_ssn':98,'smoothed_ssn':100,'f10.7':-1};
    });
    noaa.push({'time-tag':'2026-12',ssn:999,'observed_swpc_ssn':999,'smoothed_ssn':999,'f10.7':170});
    const lookup=rows=>async url=>url===skySources.sunspots
        ?new Response('',{status:503}):Response.json(rows);
    const r=await runSky('sunspots',issue,lookup(noaa));
    assert.equal(r.latest,'November 2026');
    assert.equal(r.target,'January 2027');
    assert.equal(r.sunspotSource,'noaa');
    assert.equal(r.latestSpots,42);
    assert.equal(r.flux,null);
    assert.equal(r.tests,240);
    assert.equal(r.hits,240);
    for(const invalid of [noaa.filter((_,i)=>i!==150),[...noaa.slice(0,120),noaa[119],...noaa.slice(120)],
        noaa.map((row,i)=>i===200?{...row,ssn:-1}:row),noaa.slice(0,-5)]){
        await assert.rejects(runSky('sunspots',issue,lookup(invalid)));
    }
});

test('a blend selected during a radio outage is identified by the inputs that produced it',()=>{
    let seed=1000, level=50;
    const noise=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)-.5;
    const missing=series.map(r=>{level+=noise();return {...r,spots:level+noise(),flux:null};});
    const report=forecastSunspots(missing,now);
    const latest=missing.at(-1).spots;
    const average=missing.slice(-6).reduce((sum,m)=>sum+m.spots,0)/6;
    assert.equal(report.estimate,(latest+average)/2);
    assert.equal(report.method,'Blend of latest reading and six-month average');
    assert.equal(report.radioComparableMonths,0);
    assert.equal(report.hasRadioComparison,false);
    assert.equal(report.selectedRule,'Radio-confirmed change');
});

test('removing the solar consistency threshold preserves the radio requirement and fallback',()=>{
    const withoutRadio=series.map((row,i)=>({...row,spots:40+i%19,flux:null}));
    const noFlux=forecastSunspots(withoutRadio,now);
    assert.equal(noFlux.thresholdComparison.ties,240);
    assert.equal(noFlux.thresholdError,noFlux.radioOnlyError);
    const changing=series.map((row,i)=>({...row,spots:40+i%11+(i%2)*20,flux:60+i%11+(i%2)*20}));
    const tested=forecastSunspots(changing,now);
    assert.equal(tested.radioComparableMonths,tested.tests);
    assert.equal(tested.hasRadioComparison,true);
    assert.ok(tested.thresholdComparison.ties<240);
    assert.ok(Math.abs(tested.radioOnlyError-tested.thresholdError-tested.thresholdComparison.meanGain)<1e-10);
});
