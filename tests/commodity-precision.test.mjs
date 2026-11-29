import test from 'node:test';
import assert from 'node:assert/strict';
import publication from '../public/validation/commodity-pink-sheet-2026-10.json' with {type:'json'};
import comparisons from '../public/validation/domain-comparisons.json' with {type:'json'};
import monetary from '../public/validation/gold-monthly-macro.json' with {type:'json'};
import marketUpdate from '../public/validation/gold-bridge-2026-11-28.json' with {type:'json'};
import {precisionForecast} from '../lib/core/commodity-precision.ts';
import {commodityIds,monthLabel} from '../lib/core/commodity-model.ts';
import {selectGoldMacro} from '../lib/core/gold-macro.ts';

const {rows}=publication;
const issued=Date.UTC(2026,10,28,23);
const {panel}=await selectGoldMacro(issued,null,monetary);
const bridge={latest:'2026-11-27',moves:new Map(rows.map(({month},i)=>[month,.02*Math.sin(i/3)]))};

test('Every case compares identical predeclared widths with the same benchmark outcome',()=>{
    const result=precisionForecast(rows,'gold',issued,panel,bridge);
    assert.equal(result.widthPercent,9);
    const matchedMean=result.cases.reduce((sum,c)=>sum+100*Math.abs(c.noStructure-c.actual)/c.actual,0)/result.count;
    assert.ok(Math.abs(matchedMean-result.noStructureMape)<1e-12);
    assert.equal(result.macroReferenceMonth,'2026-10');
    assert.equal(result.bridgeDate,bridge.latest);
    assert.ok(result.width>=300 && result.width<=400);
    assert.ok(result.count>=24 && result.count<=result.candidateCases);
    const rate=result.hits/result.count*100;
    assert.ok(result.confidenceLow<=rate && result.confidenceHigh>=rate);
    const targets=new Set();
    const countKeys={estimate:'hits',prior:'priorModelHits',reference:'baselineHits',
        noMacro:'noMacroHits',noStructure:'noStructureHits',noBridge:'noBridgeHits',bridgeOnly:'bridgeOnlyHits'};
    for(const c of result.cases){
        targets.add(c.target);
        assert.equal(c.lower,Math.floor(c.estimate-.045*c.reference));
        assert.equal(c.upper,Math.ceil(c.estimate+.045*c.reference));
    }
    assert.equal(targets.size,result.count);
    const above=result.cases.filter(c=>c.aboveThreshold);
    assert.equal(result.aboveCount,above.length);
    assert.equal(result.aboveHits,above.filter(c=>c.hit).length);
    assert.equal(result.aboveNoStructureHits,above.filter(c=>c.noStructureHit).length);
    for(const [key,total] of Object.entries(countKeys)){
        assert.equal(result[total],result.cases.filter(c=>
            Math.floor(c[key]-.045*c.reference)<=c.actual && c.actual<=Math.ceil(c[key]+.045*c.reference)).length,key);
    }
});

test('Re-issuing every scored gold forecast after truncating all three input histories reproduces it exactly',()=>{
    const bridge={latest:marketUpdate.through,moves:new Map(marketUpdate.moves)};
    const result=precisionForecast(rows,'gold',issued,panel,bridge);
    assert.ok(result.count>70);
    for(const c of result.cases){
        const prefix=rows.filter(r=>monthLabel(r.month)<=c.origin);
        const origin=prefix.at(-1).month;
        const then=Date.UTC(Math.floor((origin+1)/12),(origin+1)%12,28);
        const vintageMacro={...panel,rows:panel.rows.filter(r=>r.month<=origin)};
        const vintageBridge={latest:new Date(then-86400000).toISOString().slice(0,10),
            moves:new Map([...bridge.moves].filter(([key])=>key<=origin))};
        const report=precisionForecast(prefix,'gold',then,vintageMacro,vintageBridge);
        assert.deepEqual([report.estimate,report.lower,report.upper],[c.estimate,c.lower,c.upper]);
        assert.equal(c.aboveThreshold,report.entDynamics.tau>=report.entDynamics.threshold);
        assert.equal(c.noStructure,report.noStructureEstimate);
    }
});

test('A one-month release lag uses the prior macro observations for the current and historical issues',()=>{
    const lagged={...panel,lagMonths:1};
    const result=precisionForecast(rows,'gold',issued,lagged);
    const shifted={...panel,rows:panel.rows.map(r=>({...r,month:r.month+1}))};
    const equivalent=precisionForecast(rows,'gold',issued,shifted);
    assert.equal(result.macroReferenceMonth,'2026-09');
    assert.equal(result.estimate,equivalent.estimate);
    assert.deepEqual(result.cases,equivalent.cases);
});

test('A stale bridge or insufficient eligible history cannot silently replace missing moves by zero',()=>{
    const plain=precisionForecast(rows,'gold',issued);
    const latestOnly={...bridge,moves:new Map([[rows.at(-1).month,.3]])};
    for(const source of [latestOnly,{...bridge,latest:null}]){
        assert.deepEqual(precisionForecast(rows,'gold',issued,null,source),plain);
    }
    const noLatest={...bridge,moves:new Map([...bridge.moves].slice(0,-1))};
    assert.deepEqual(precisionForecast(rows,'gold',issued,null,noLatest),plain);
    const hole=resultCase=>rows.find(r=>monthLabel(r.month)===resultCase.origin).month;
    const first=precisionForecast(rows,'gold',issued,null,bridge);
    const absent=first.cases[35], allowedMoves=new Map(bridge.moves);
    allowedMoves.delete(hole(absent));
    const filtered=precisionForecast(rows,'gold',issued,null,{...bridge,moves:allowedMoves});
    assert.equal(filtered.count,first.count-1);
    assert.ok(!filtered.cases.some(c=>c.target===absent.target));
});

test('All eight real monthly benchmark histories produce finite intervals in their own units',()=>{
    const sourceBridge={latest:marketUpdate.through,moves:new Map(marketUpdate.moves)};
    for(const id of commodityIds){
        const r=precisionForecast(rows,id,issued,panel,sourceBridge);
        const recorded=comparisons.commodities.targets[id];
        assert.equal(comparisons.commodities.model,r.model);
        assert.equal(recorded.sameInputsMape,r.noStructureMape);
        assert.deepEqual([recorded.hits,recorded.cases,recorded.lastTarget],[r.hits,r.count,r.historicalTo]);
        assert.ok(Number.isFinite(r.lower)&&r.estimate>=r.lower&&r.upper>=r.estimate);
        assert.equal(r.recentCount,12);
        assert.ok(r.width>=rows.at(-1).values[id]*.09-1e-9);
        if(id!=='gold'){
            assert.deepEqual(r.macroDrivers,[]);assert.equal(r.bridgeDate,null);assert.equal(r.bridgeOnlyHits,null);
        }
    }
});
