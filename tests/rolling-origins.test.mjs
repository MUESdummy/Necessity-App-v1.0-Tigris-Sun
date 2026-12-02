// A deterministic numeric fixture checks the validation protocol. It never enters a public score.
import assert from 'node:assert/strict';
import test from 'node:test';
import {entState} from '../lib/core/forecast-evidence.ts';
import {modelFromPanel} from '../lib/core/ent-forecast.ts';
import {withinTwelvePercent} from '../lib/core/forecast-outcome.ts';
import {DAY} from '../lib/core/trial.ts';

test('each rolling forecast reproduces issuance with the tape ending on its own date',()=>{
    const families=['energy','rates','risk'];
    const rows=Array.from({length:830},(_,i)=>{
        const trend=Math.sin(i/28),volume=Math.cos(i/19),stress=Math.sin(i/37);
        const scores=[Math.sin(i/63),Math.cos(i/41),Math.sin(i/13)];
        return {at:Date.UTC(2021,0,1)+DAY*i,block:i<310?0:1,close:100*Math.exp(.0008*i+trend*.12+volume*.04),
            scale:.035,trend,stress,scores,x:[trend,volume,stress,...scores],...entState(trend,volume,stress,scores,families)};
    });
    const panel={rows,used:[],families,excluded:[]},cases=[];
    const result=modelFromPanel(panel,undefined,15,row=>cases.push(row));
    const rolling=result.backtest.rollingOrigins;
    assert.equal(cases.length,256);
    assert.equal(new Set(cases.map(c=>c.at)).size,cases.length);
    assert.equal(rolling.count,cases.length);
    assert.equal(rolling.firstOrigin,cases.at(-1).at);
    assert.equal(rolling.lastOrigin,cases[0].at);
    assert.equal(rolling.jointHits,cases.filter(c=>c.ent.lower<=c.actual&&c.actual<=c.ent.upper&&withinTwelvePercent(c.ent.estimate,c.actual)).length);
    for(const [metric,estimate] of [['pointErrorPercent',c=>c.ent.estimate],['matchedPointErrorPercent',c=>c.matchedEstimate],['noChangePointErrorPercent',c=>c.reference]]){
        const independentlyScored=100*cases.reduce((sum,c)=>sum+Math.abs(estimate(c)-c.actual)/c.actual,0)/cases.length;
        assert.ok(Math.abs(rolling[metric]-independentlyScored)<1e-10);
    }
    for(const c of [cases[0],cases[23],cases[109]]){
        // Explicitly use the canonical seed so the prefix run only evaluates its issuance and disjoint windows.
        const replay=modelFromPanel({...panel,rows:rows.filter(row=>row.at<=c.at)},0x4e454e54,15);
        assert.equal(replay.backtest.rollingOrigins,undefined);
        assert.equal(c.resolvesAt,c.at+15*DAY);
        assert.equal(c.actual,rows.find(row=>row.at===c.resolvesAt).close);
        for(const key of ['estimate','lower','upper'])assert.equal(c.ent[key],replay[key]);
        assert.equal(c.matchedEstimate,replay.comparison.standard.estimate);
    }
});
