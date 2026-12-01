import test from 'node:test';
import assert from 'node:assert/strict';
import {goldBridgeSnapshot} from '../lib/core/gold-market-bridge.ts';
import {isHistoricalUSSession} from '../lib/core/gold-market-bridge.ts';
const day=86400000, now=Date.UTC(2026,10,28), fingerprint='f'.repeat(64);
const dateOf=d=>Date.parse(d+'T00:00:00Z');
function tape(overrides={}){
    const timestamp=[],close=[];
    for(let at=dateOf('2026-10-01');at<=now;at+=day){
        if(!isHistoricalUSSession(at))continue;
        const date=new Date(at).toISOString().slice(0,10);
        timestamp.push((at+15*3600000)/1000);
        close.push(Object.hasOwn(overrides,date)?overrides[date]:(date==='2026-11-25'?105:100));
    }
    return {chart:{error:null,result:[{meta:{symbol:'GLD',exchangeName:'PCX',currency:'USD',instrumentType:'ETF',dataGranularity:'1d',exchangeTimezoneName:'America/New_York'},
        timestamp,indicators:{quote:[{close}]}}]}};
}
test('gold update uses only a known GLD percentage move; ignores newer prices even when returned',()=>{
    const actual=goldBridgeSnapshot(tape({'2026-11-27':175}),now,fingerprint);
    assert.equal(actual.through,'2026-11-25');
    assert.deepEqual(actual.moves,[[2026*12+9,Math.log(1.05)]]);
    assert.deepEqual(actual,goldBridgeSnapshot(tape({'2026-11-27':null}),now,fingerprint));
});
test('incomplete denominator or absent eligible close prevents using the bridge',()=>{
    for(const date of ['2026-10-14','2026-11-25'])assert.throws(()=>goldBridgeSnapshot(tape({[date]:null}),now,fingerprint),/unavailable/);
    assert.throws(()=>goldBridgeSnapshot(tape(),dateOf('2026-11-02'),fingerprint),/unavailable/);
});
test('a delayed benchmark aligns the current proxy and each replay to the actual reference month',()=>{
    const december=dateOf('2026-12-01');
    const actual=goldBridgeSnapshot(tape({'2026-11-27':112}),december,fingerprint,1);
    assert.equal(actual.through,'2026-11-27');
    assert.deepEqual(actual.moves,[[2026*12+9,Math.log(1.12)]]);
    assert.throws(()=>goldBridgeSnapshot(tape({'2026-10-14':null}),december,fingerprint,1),/unavailable/);
});
test('wrong listing and discontinuous or duplicate prices cannot yield an update',()=>{
    const mutate=f=>{const raw=tape();f(raw.chart.result[0]);return ()=>goldBridgeSnapshot(raw,now,fingerprint);};
    assert.throws(mutate(r=>{r.meta.symbol='IAU';}),/listing/);
    assert.throws(mutate(r=>{r.events={splits:{entry:{splitRatio:'2:1'}}};}),/basis/);
    assert.throws(mutate(r=>{r.timestamp[1]=r.timestamp[0];}),/duplicate/);
});
test('historical comparison observes emergency NYSE closures and the introduction of Juneteenth',()=>{
    for(const date of ['2007-01-02','2012-10-29','2012-10-30','2018-12-05','2023-06-19','2025-01-09'])assert.equal(isHistoricalUSSession(dateOf(date)),false,date);
    assert.equal(isHistoricalUSSession(dateOf('2019-06-19')),true);
});
