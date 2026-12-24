import {test} from 'node:test';
import assert from 'node:assert/strict';
import {review} from './prospective.mjs';

// Pure arithmetic fixtures. These rows never enter the evidence archive.
const DAY=86_400_000;
function sample(instrument,day,delta=1,field='crypto') {
    const referenceAt=Date.UTC(2020,0,1)+DAY*day;
    const loss={errorPct:2,intervalLossPct:3,jointHit:false};
    return {instrument,referenceAt,field,maturesAt:referenceAt+15*DAY,status:'observed',
        scores:{ent:loss,standard:loss,noChange:loss,linear_all:loss,
            add_all:{errorPct:2-delta,intervalLossPct:1,jointHit:true},
            'add_seismic-control':{errorPct:2.5,intervalLossPct:4,jointHit:false}}};
}

test('empty and not yet observed fields cannot reach review or release',()=>{
    const report=review([{...sample('BTC',0),status:'pending',scores:undefined}]);
    assert.equal(report.releaseAllowed,false);
    assert.equal(report.minimumReached,false);
    assert.equal(report.byField.crypto.pending,1);
    assert.equal(report.byField.crypto.full,null);
    assert.equal(report.byField.etfs.disjointWindows,0);
    assert.equal(report.byField.equities.minimumReached,false);
});

test('weights target dates equally despite different instruments per date and keeps time halves distinct',()=>{
    const rows=[sample('SOL',15,-2),sample('BTC',0,1),sample('ETH',0,2)];
    const {byField:{crypto:f}}=review(rows);
    assert.equal(f.distinctMaturities,2);
    assert.equal(f.disjointWindows,2);
    assert.equal(f.full.noChange.pointGainPctPoints,-0.25);
    assert.equal(f.full.standard.intervalGainPctPoints,2);
    assert.equal(f.full.linear_all.jointGainPctPoints,100);
    assert.equal(f.early.ent.pointGainPctPoints,1.5);
    assert.equal(f.late.ent.pointGainPctPoints,-2);
    assert.equal(f.placebo.vsEnt.pointGainPctPoints,-0.5);
    assert.equal(f.placebo.allVsPlacebo.pointGainPctPoints,0.25);
    assert.equal(f.full.ent.meetsDirection,false);
});

test('all contrasts require the same origins and missing placebo coverage is counted separately',()=>{
    const a=sample('BTC',0),b=sample('DOGE',1),c=sample('ETH',2);
    delete b.scores.linear_all;
    delete c.scores['add_seismic-control'];
    const f=review([a,b,c,{...sample('SOL',2),status:'revised',scores:undefined}]).byField.crypto;
    assert.equal(f.unresolved,1);
    assert.equal(f.observed,3);
    assert.equal(f.incomplete,1);
    assert.equal(f.matched,2);
    assert.equal(f.placebo.matched,1);
    assert.equal(f.disjointWindows,1);
    assert.deepEqual(Object.keys(f.full).sort(),['ent','linear_all','noChange','standard']);
    for (const result of Object.values(f.full)) assert.equal(result.meetsDirection,true);
});

test('twenty-four disjoint windows in each field only trigger further review',()=>{
    const rows=Object.entries({crypto:'BTC',equities:'AAPL',etfs:'QQQ'}).flatMap(([field,instrument])=>
        Array.from({length:24},(_,i)=>sample(instrument,i*15,1,field)));
    const report=review(rows);
    assert.equal(report.minimumReached,true);
    assert.equal(report.releaseAllowed,false);
    assert.equal(report.byField.etfs.disjointWindows,24);
    assert.equal(report.byField.etfs.placebo.matched,24);
    assert.equal(review(rows.slice(1)).minimumReached,false);
    assert.equal(review(Array.from({length:24},(_,i)=>sample('BTC',i))).byField.crypto.disjointWindows,2);
});

test('repeated origins never replace a loss and malformed scores fail closed',()=>{
    const a=sample('BTC',0,-1);
    assert.equal(review([a,{...sample('BTC',0,1),status:'repeated'}]).byField.crypto.full.ent.pointGainPctPoints,-1);
    assert.throws(()=>review([a,a]));
    assert.throws(()=>review([{...a,status:'unexpected'}]));
    a.scores.add_all.errorPct=NaN;
    assert.throws(()=>review([a]));
});
