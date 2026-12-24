import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewThreshold, resolvedEvidence, omitTwoWindows} from '../lib/core/threshold-review.ts';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import sensitivity from '../public/validation/window-sensitivity-2026-12-19.json' with {type:'json'};

const outcome=(at,tau,threshold,estimate)=>({at,resolvesAt:at+15,tau,above:tau>=threshold,threshold,
    trainingThrough:at,calibrationFrom:at-15,reference:101,
    ent:{estimate,lower:75,upper:120},standard:{estimate:102},noChange:{estimate:101},actual:100});
function fixture(){
    const cases=[outcome(0,1.4,1.6,112),outcome(15,1.4,1.4,87),outcome(30,.6,1.1,95)];
    // Identical +3 in spot and two groups yields S=1.2, D=.2 and tau=4.8.
    // Two correlated measures of one group must not get two votes.
    return {receipt:{state:{tau:4.8,threshold:3},backtest:{cases},referenceAt:60,
        sources:[{family:'rates'},{family:'rates'},{family:'energy'}],estimate:9999},
        rows:[[45,0,100,1,-3,-3,0,-3,-3,-3],[50,0,100,1,3,3,0,3,3,3],[60,0,100,1,3,3,0,3,3,3]]};
}

test('Origin-specific boundaries, inclusive ties and 12% test reproduce archive scores',()=>{
    const d=resolvedEvidence(fixture().receipt);
    assert.equal(d.all.jointHits,2);
    assert.equal(d.same.count,1);
    assert.equal(d.other.jointHits,2);
    assert.equal(d.same.jointHits,0);
    assert.equal(d.all.ent,10);
    assert.equal(d.all.noChange,1);
    assert.equal(d.all.standard,2);
});

test('A change of side requires an observed prior state in the same block',()=>{
    const f=fixture();
    assert.equal(reviewThreshold(f).run,2);
    assert.equal(reviewThreshold(f).transition,true);
    f.rows[0][1]=-1;
    assert.equal(reviewThreshold(f).transition,false);
    f.rows[1][1]=-1;
    assert.equal(reviewThreshold(f).run,1);
});

test('Related signals move together and all unordered pairs are checked without adding outcomes',()=>{
    const f=fixture(),original=structuredClone(f);
    const d=reviewThreshold(f);
    assert.equal(d.groups,2);
    assert.equal(d.pairs,1);
    assert.equal(d.singleFlips,2);
    assert.equal(d.pairFlips,1);
    assert.ok(Math.abs(d.largest.delta-((.2+2/3)/(.25+.25*Math.sqrt(2)/3)-4.8))<1e-12);
    assert.equal(d.all.count,3);
    assert.deepEqual(f,original);
    assert.doesNotMatch(JSON.stringify(d),/9999|estimate|actual|close|receipt|fingerprint|referencePrice/);
});

test('Incomplete, overlapping, unreconciled or future histories cannot generate a comparison',()=>{
    for(const damage of [
        p=>{p.rows.at(-1)[7]=NaN;},p=>{p.receipt.state.tau=4.9;},p=>{p.receipt.backtest.cases[1].at=14;},
        p=>{p.receipt.backtest.cases.at(-1).resolvesAt=61;},p=>{p.receipt.backtest.cases[1].threshold=1;},
        p=>{p.receipt.backtest.cases[0].above=true;},p=>{p.receipt.backtest.cases[0].noChange=undefined;},
        p=>{p.receipt.backtest.cases[0].trainingThrough=1;},p=>{p.receipt.backtest.cases[1].calibrationFrom=15;},
        p=>{delete p.receipt.backtest.cases[0].trainingThrough;},p=>{p.receipt.backtest.cases[0].reference=105;},
        p=>{p.receipt.backtest.cases[0].actual=Number.MIN_VALUE;},
    ]){
        const f=fixture();damage(f);assert.equal(reviewThreshold(f),undefined);
    }
});

test('Removing any two resolved windows tests both controls without dropping hard cases from the estimate',()=>{
    const f=fixture().receipt;
    f.backtest.cases=[100,100,103,103].map((p,i)=>outcome(i*15,1.1,1.2,p));
    const review=resolvedEvidence(f);
    assert.equal(review.all.ent,1.5);
    // With actual 100, ENT errors [0,0,3,3] vs [2,2,2,2] and [1,1,1,1].
    assert.equal(review.omitTwo.pairs,6);
    assert.deepEqual(review.omitTwo.standard,{minGain:-1,maxGain:2,strictWins:5});
    assert.deepEqual(review.omitTwo.noChange,{minGain:-2,maxGain:1,strictWins:1});
    f.backtest.cases=f.backtest.cases.slice(0,2);
    assert.equal(resolvedEvidence(f).omitTwo,null);
    f.backtest.cases=Array.from({length:12},(_,i)=>outcome(i*15,1.1,1.2,101));
    f.referenceAt=180;
    assert.deepEqual(resolvedEvidence(f).omitTwo.noChange,{minGain:0,maxGain:0,strictWins:0});
});

test('Every archived disjoint window enters the omission review once, with both original controls',()=>{
    const bytes=readFileSync(new URL('../public'+sensitivity.source,import.meta.url));
    const lines=gunzipSync(bytes).toString().trim().split('\n').slice(1);
    const groups=Map.groupBy(lines.map(s=>s.split(',')).filter(cols=>cols[10]==='1'),cols=>cols[0]);
    assert.equal(groups.size,35);
    let pairs=0,cases=0,matched=0,unchanged=0,both=0;
    for(const [market,lines] of groups){
        const rows=lines.map((cols,i)=>{
            if(i)assert.ok(lines[i-1][2]<=cols[1]);
            return {actual:+cols[4],ent:{estimate:+cols[5]},standard:{estimate:+cols[8]},noChange:{estimate:+cols[3]}};
        });
        const result=omitTwoWindows(rows);
        const count=result.pairs;
        const beatsMatched=result.standard.strictWins===count,beatsFlat=result.noChange.strictWins===count;
        assert.equal(sensitivity.markets[market].pairs,count);
        assert.equal(sensitivity.markets[market].winsOverMatched,result.standard.strictWins);
        assert.equal(sensitivity.markets[market].winsOverUnchanged,result.noChange.strictWins);
        pairs+=count;cases+=rows.length;matched+=Number(beatsMatched);unchanged+=Number(beatsFlat);both+=Number(beatsMatched&&beatsFlat);
    }
    assert.deepEqual({cases,pairs,matched,unchanged,both},sensitivity.summary);
});

test('Joint threshold uses the estimate and MAPE uses the observed close',()=>{
    const f=fixture().receipt;
    f.backtest.cases=[{...outcome(0,1.4,1.2,100),actual:112}];
    assert.equal(resolvedEvidence(f).all.jointHits,1);
    assert.ok(Math.abs(resolvedEvidence(f).all.ent-100*12/112)<1e-10);
    f.backtest.cases[0].actual=112.0001;
    assert.equal(resolvedEvidence(f).all.jointHits,0);
});

import audit from '../public/validation/threshold-comparisons-2026-12-12.json' with {type:'json'};
import {copperConfidence} from '../lib/core/copper-confidence.ts';
import {ENT_MODEL,THEORY_REVISION} from '../lib/core/ent-forecast.ts';

test('The Method panel reports the exact matched markets, not an outcome-selected subset',()=>{
    const {rows,summary:s}=audit;
    assert.equal(audit.model,ENT_MODEL);
    assert.equal(audit.entRevision,THEORY_REVISION);
    assert.equal(rows.length,75);
    assert.equal(new Set(rows.map(r=>r.symbol)).size,s.attempted);
    const accepted=rows.filter(r=>r.status===200);
    assert.equal(s.returned,accepted.length);
    assert.equal(s.turnoverRefused,rows.filter(r=>r.status===422).length);
    assert.equal(s.unavailable,rows.filter(r=>r.status===503).length);
    const total=key=>accepted.reduce((n,r)=>n+r[key],0);
    for(const [field,key] of Object.entries({aboveOrAtThreshold:'aboveOrAtThreshold',windowCount:'cases',
        jointHits:'jointHits',rollingCount:'rollingOrigins',singleGroupChecks:'groups',groupPairChecks:'pairs',indicatorRows:'indicators'}))
        assert.equal(total(key),s[field]);
    let eligible=0;
    for(const r of accepted){
        const result=copperConfidence(r.jointHits,r.cases,{count:r.rollingOrigins,jointHits:r.rollingJointHits});
        assert.equal(result.confidenceScore==null?null:Number(result.confidenceScore.toFixed(6)),r.historicalLowerPercent);
        eligible+=Number(result.eligible);
        assert.equal(r.pairs,r.groups*(r.groups-1)/2);
        assert.ok(r.lastResolutionUTC<=r.referenceUTC);
    }
    assert.equal(eligible,s.copperEligible);
    for(const key of ['ent','standard','noChange']){
        const best=accepted.filter(r=>r.mapePercent[key]===Math.min(...Object.values(r.mapePercent)));
        assert.equal(best.length,s.lowestMapeCount[key]);
        const error=accepted.reduce((n,r)=>n+r.mapePercent[key],0)/accepted.length;
        assert.ok(Math.abs(error-s.meanPerMarketMapePercent[key])<1e-6);
    }
});
