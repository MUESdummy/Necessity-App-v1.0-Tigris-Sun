import assert from 'node:assert/strict';
import test from 'node:test';
import {commodityConsensus,marketConsensus} from '../lib/core/public-consensus.ts';
import {inflationConsensus,parseCanadianSurvey} from '../lib/server/inflation-consensus.ts';
import {economicReport} from '../lib/server/economic-source.ts';

const issued=Date.UTC(2026,10,28,12);
const unavailable=async()=>{throw Error('Offline');};
const signal=new AbortController().signal;
const projection=(estimate,selected='unchanged',structural=estimate)=>({estimate,selected,calls:{structural}});
const surveyUrl='https://www.canada.ca/en/department-finance/services/publications/private-sector-survey/2026/09.html';
const table='<meta name="dcterms.modified" content="2026-11-05"><p>Average of Private Sector Forecasts</p><p>Annual Growth or Average Rate</p><table><tr><th></th><th>US CPI Inflation</th><th>Core Inflation (CPIX)</th><th>CPI Inflation</th></tr><tr><th>2027</th><td>2.4</td><td>2.3</td><td>2.2</td></tr></table>';

test('the published panel mean is matched by country, measure, unit, year, and availability at issuance',async()=>{
    const c=await inflationConsensus('CAN',2027,projection(3.1,'local',2.8),issued,signal,unavailable);
    assert.equal(c.status,'matched');assert.equal(c.panelMean,2.2);assert.ok(Math.abs(c.differencePoints-.9)<1e-10);
    assert.equal(c.source.url,surveyUrl); assert.match(c.explanation,/ENT model/);assert.equal(c.ent.estimate,2.8);assert.ok(Math.abs(c.ent.differencePoints-.6)<1e-10);
    for(const [country,year,time] of [['CAN',2026,issued],['FRA',2027,issued],['CAN',2027,Date.UTC(2026,10,4)],['CAN',2027,Date.UTC(2027,6,1)]]){
        assert.equal((await inflationConsensus(country,year,projection(2),time,signal,unavailable)).status,'unavailable');
    }
});
test('live panel uses named columns, rejects changes in target definition, and refuses duplicate year rows',()=>{
    assert.equal(parseCanadianSurvey(table,surveyUrl,'USA',2027).mean,2.4);
    assert.equal(parseCanadianSurvey(table,surveyUrl,'CAN',2027).mean,2.2);
    assert.equal(parseCanadianSurvey(table.replace('Annual Growth or Average Rate','Q4/Q4'),surveyUrl,'USA',2027),null);
    assert.equal(parseCanadianSurvey(table.replace('US CPI Inflation','US GDP Inflation'),surveyUrl,'USA',2027),null);
    assert.equal(parseCanadianSurvey(table.replace('</table>','<tr><th>2027</th><td>3</td><td>4</td><td>5</td></tr></table>'),surveyUrl,'CAN',2027),null);
});
test('the release index may supply a newer mean, and a future edition cannot overwrite the archived panel',async()=>{
    const url=surveyUrl.replace('/09.html','/10.html');
    const request=async address=>new Response(address===url?table.replace('2.2</td>','2.5</td>').replace('2026-11-05','2026-11-25'):'<a href="'+new URL(url).pathname+'">October</a>');
    const c=await inflationConsensus('CAN',2027,projection(2),issued,signal,request);
    assert.equal(c.panelMean,2.5);assert.equal(c.source.url,url);
    const earlier=await inflationConsensus('CAN',2027,projection(2),Date.UTC(2026,10,10),signal,request);
    assert.equal(earlier.panelMean,2.2);
});
test('the actual economic report freezes its own issued estimate and signed panel difference', async t=>{
    t.mock.method(globalThis,'fetch',unavailable);
    for(const [country,expected] of [['CHE',.7],['CAN',2.2],['USA',2.4],['ESP',2.5],['ZAF',4.1]]){
        const r=await economicReport(country,new Date(issued),signal);
        assert.equal(r.publicConsensus.estimate,r.outlook.estimate);assert.equal(r.publicConsensus.panelMean,expected);
        assert.ok(Math.abs(r.publicConsensus.differencePoints-(r.outlook.estimate-expected))<.00001);
        assert.equal(r.publicConsensus.ent.estimate,r.outlook.calls.structural);
        assert.equal(r.publicConsensus.ent.issuedMethod,r.outlook.selected);
        assert.ok(Math.abs(r.publicConsensus.ent.differencePoints-(r.outlook.calls.structural-expected))<.00001);
        if(country==='CHE'){
            assert.equal(r.outlook.selected,'unchanged');assert.ok(r.publicConsensus.ent.estimate<0&&r.publicConsensus.estimate>0);
            assert.ok(r.publicConsensus.ent.differencePoints<-.8&&r.publicConsensus.differencePoints>-.6);
        }
        assert.equal(r.publicConsensus.period,'2027');
    }
});
test('year-end gold context never becomes a comparable monthly price or a numeric difference',()=>{
    const gold=commodityConsensus('gold','2026-12',issued);
    assert.equal(gold.status,'unavailable');assert.match(gold.context.text,/year-end price/);
    assert.equal(gold.differencePoints,undefined);
    assert.equal(commodityConsensus('gold','2027-01',issued).context,undefined);
    assert.equal(commodityConsensus('silver','2026-12',issued).context,undefined);
    assert.equal(commodityConsensus('gold','2026-12',Date.UTC(2026,6,1)).context,undefined);
    assert.equal(marketConsensus('GLD').status,'unavailable');
});
