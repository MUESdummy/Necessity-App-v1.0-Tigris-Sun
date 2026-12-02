import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {priceDiagnostics} from '../lib/core/forecast-diagnostics.ts';
import {manuscriptSources, reviewMarketEvidence} from '../lib/core/financial-evidence-review.ts';

const state = {support: 1.25, disruption: 0.95, tau: 1.25, threshold: 1.25, resilience: 1, persistence: 0.2};

const example=(reference,actual,ent,standard)=>({
    reference, actual, ent:{estimate:ent}, standard:{estimate:standard}, noChange:{estimate:reference},
});

test('direction and absolute price error are scored separately on the same cases',()=>{
    const cases=[example(100,110,108,108),example(100,90,120,95),example(100,100,100,102),example(100,105,110,110)];
    const d=priceDiagnostics(cases);
    assert.equal(d.directionHits,3);
    assert.deepEqual([d.upActual,d.downActual,d.flatActual],[2,1,1]);
    assert.deepEqual([d.upForecast,d.downForecast,d.flatForecast],[3,0,1]);
    assert.deepEqual([d.versusNoChange.closer,d.versusNoChange.tied,d.versusNoChange.farther],[1,2,1]);
    assert.deepEqual([d.versusStandard.closer,d.versusStandard.tied,d.versusStandard.farther],[1,2,1]);
    const gain=100*(8/110-20/90)/4;
    assert.ok(Math.abs(d.versusNoChange.meanGainPp-gain)<1e-12);
    assert.throws(()=>priceDiagnostics([]));
    assert.throws(()=>priceDiagnostics([example(0,100,99,102)]));
    assert.throws(()=>priceDiagnostics([example(100,100,NaN,99)]));
});

test('the evidence review records source exclusions, observed losses and exact manuscript identities',()=>{
    const scores={ent:{mape:4,intervalLoss:.12},standard:{mape:5,intervalLoss:.10},noChange:{mape:3,intervalLoss:.12}};
    const review=reviewMarketEvidence(scores,[{id:'rates',used:true},{id:'missing',used:false}],
        {checks:[{source:'news',status:'unavailable'},{source:'rules',status:'empty'}]},state);
    assert.deepEqual(review.pointErrorAdvantagePp,{matched:1,unchanged:-1});
    assert.ok(Math.abs(review.intervalLossAdvantage.matched+.02)<1e-14);
    assert.equal(review.intervalLossAdvantage.unchanged,0);
    assert.deepEqual(review.numericalInputs,['rates']);
    assert.deepEqual(review.excludedInputs,['missing']);
    assert.deepEqual(review.contextUnavailable,['news']);
    assert.equal(review.schemaVersion,4);
    assert.equal(review.atOrAboveThreshold,true);
    assert.equal(review.seriAssessment,'unmeasured');
    assert.equal(review.financialThreshold,'family-block-null-maxima');
    const manifest=JSON.parse(readFileSync(new URL('../public/ent-bundle/manifest.json',import.meta.url)));
    for(const m of Object.values(manuscriptSources)){
        const record=manifest.main.files.find(file=>file.url===m.url);
        assert.equal(record?.sha256,m.sha256);
    }
});

test('the issuing review rejects invalid market states and distinguishes a below-threshold forecast',()=>{
    const metric={mape:3,intervalLoss:.2}, scores={ent:metric,standard:metric,noChange:metric};
    const review=s=>reviewMarketEvidence(scores,[],{checks:[]},s);
    assert.equal(review({...state,threshold:2,resilience:0.625}).atOrAboveThreshold,false);
    for(const invalid of [{tau:1.2},{resilience:0.8},{threshold:1},{persistence:1.1},{support:NaN},{disruption:Infinity}]){
        assert.throws(()=>review({...state,...invalid}),/documented ENT calculation/);
    }
});
