import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import current from '../public/validation/market-accuracy-2026-12-02.json' with {type:'json'};
import comparisons from '../public/validation/domain-comparisons.json' with {type:'json'};
import cacheReplay from '../public/validation/market-cache-replay-2026-11-28.json' with {type:'json'};
import archive from '../public/validation/option-accuracy.json' with {type:'json'};
import {copperConfidence} from '../lib/core/copper-confidence.ts';
import {ENT_MODEL,THEORY_REVISION} from '../lib/core/ent-forecast.ts';
import {LISTED_MARKETS,VERIFIED_MARKETS} from '../lib/core/forecast-markets.ts';
import {getOptionAccuracy,marketForecastUnavailable,meetsPublishedLiquidityCheck} from '../lib/core/option-accuracy.ts';

test('current measured scores reproduce source fingerprints and preserve archived observations',()=>{
    const hash=createHash('sha256');
    for(const name of current.financeFiles)hash.update(name+'\0').update(readFileSync(new URL('../'+name,import.meta.url))).update('\0');
    const runtimeHash=hash.digest('hex');
    assert.equal(runtimeHash,current.financeCodeHash);
    const original=readFileSync(new URL('../public/validation/'+cacheReplay.historicalSnapshot,import.meta.url));
    assert.equal(createHash('sha256').update(original).digest('hex'),cacheReplay.historicalSnapshotSha256);
    assert.equal(JSON.parse(original).financeCodeHash,cacheReplay.historicalFinanceCodeHash);
    assert.equal(current.financeModel,ENT_MODEL);
    assert.equal(current.theoryRevision,THEORY_REVISION);
    const archivedFile=readFileSync(new URL('../public/validation/option-accuracy.json',import.meta.url));
    assert.equal(createHash('sha256').update(archivedFile).digest('hex'),'7d3cb3266142f2675f106d9893e499fb3d68474ee7ab9dfcf945f08eb287473f');
    assert.notEqual(archive.financeModel,ENT_MODEL);
});

test('all measured listings name their sample or observed coverage limits',()=>{
    assert.deepEqual(Object.keys(current.options).sort(),[...Object.keys(LISTED_MARKETS),...VERIFIED_MARKETS].sort());
    for(const [id,score] of Object.entries(current.options)){
        assert.ok(Object.hasOwn(LISTED_MARKETS,id)||VERIFIED_MARKETS.has(id));
        const label=getOptionAccuracy(id);
        assert.ok(label.includes(current.checkedOn));
        if(score.metric==='range-coverage'){
            assert.ok(Number.isInteger(score.jointHits)&&score.jointHits>=0&&score.jointHits<=score.hits);
            const decision=copperConfidence(score.jointHits,score.cases,score.rollingOrigins);
            assert.equal(score.horizon,15);
            assert.equal(score.copperEligible,decision.eligible);
            assert.equal(score.confidenceScore,decision.confidenceScore);
            assert.ok(score.rollingOrigins.firstOrigin<=score.rollingOrigins.lastOrigin);
            assert.ok(score.rollingOrigins.lastOrigin<Date.parse(score.through));
            assert.equal(score.observation.instrument,id);
            assert.ok(score.observation.referenceAt<=score.observation.checkedAt);
            assert.equal(score.observation.barDate,new Date(score.observation.referenceAt-86400000).toISOString().slice(0,10));
            assert.ok(score.observation.referencePrice>0&&score.observation.threshold>1);
            assert.deepEqual(Object.keys(score.observation).sort(),['barDate','checkedAt','instrument','memory','ratio','referenceAt','referencePrice','sourceUrl','threshold','venue'].sort());
            assert.ok(Number.isInteger(score.cases)&&score.cases>=12&&score.cases<=36);
            assert.ok(Number.isInteger(score.hits)&&score.hits>=0&&score.hits<=score.cases);
            assert.ok([score.pointMapePercent,score.matchedMapePercent,score.noChangeMapePercent].every(n=>Number.isFinite(n)&&n>=0));
            assert.match(score.tapeHash,/^[a-f0-9]{64}$/);
            assert.match(score.receiptHash,/^[a-f0-9]{64}$/);
            assert.ok(score.fitThreshold>1);
            assert.ok(label.includes(score.rollingOrigins.count+' historical forecast starts'));
            assert.equal(marketForecastUnavailable(id),false);
            if(score.liquidity)assert.equal(meetsPublishedLiquidityCheck(id),score.liquidity.medianDailyNotionalUSD>=score.liquidity.minimumUSD);
        }else{
            assert.equal(score.metric,'unavailable');
            assert.ok(label.includes(score.reason));
            assert.equal(marketForecastUnavailable(id),score.reason.startsWith('Too little verified price history'));
        }
    }
    const historicalOnly=Object.entries(archive.options).find(([id,s])=>s.metric==='range-coverage'&&!Object.hasOwn(current.options,id));
    if(historicalOnly)assert.match(getOptionAccuracy(historicalOnly[0]),/earlier version/);
    assert.equal(getOptionAccuracy('__proto__'),'No historical score available.');
    assert.equal(meetsPublishedLiquidityCheck('__proto__'),false);
    assert.equal(marketForecastUnavailable('__proto__'),false);
});

test('the public method page counts paired wins against both benchmarks on the same instruments',()=>{
    const eligible=Object.values(current.options).filter(row=>row.metric==='range-coverage');
    const summary=comparisons.finance;
    assert.equal(summary.checked,current.checkedOn);
    assert.equal(summary.scored,eligible.length);
    assert.equal(summary.eligible,eligible.filter(row=>row.copperEligible).length);
    assert.equal(summary.rollingStarts,eligible.reduce((n,row)=>n+row.rollingOrigins.count,0));
    assert.equal(summary.disjointWindows,eligible.reduce((n,row)=>n+row.cases,0));
    assert.equal(summary.offered,Object.keys(current.options).length);
    const lowerThan=(row,benchmark)=>row.pointMapePercent<row[benchmark];
    assert.equal(summary.lowerPointErrorThanMatched,eligible.filter(row=>lowerThan(row,'matchedMapePercent')).length);
    assert.equal(summary.lowerPointErrorThanUnchanged,eligible.filter(row=>lowerThan(row,'noChangeMapePercent')).length);
    assert.equal(summary.lowerPointErrorThanBoth,eligible.filter(row=>lowerThan(row,'matchedMapePercent')&&lowerThan(row,'noChangeMapePercent')).length);
});
