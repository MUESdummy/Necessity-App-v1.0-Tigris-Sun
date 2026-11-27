import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import snapshot from '../public/validation/option-accuracy.json' with {type:'json'};
import { eventTargets } from '../lib/core/event-count.ts';
import { ENT_MODEL, THEORY_REVISION } from '../lib/core/ent-forecast.ts';
import { US_MARKETS, VERIFIED_MARKETS } from '../lib/core/forecast-markets.ts';
import { getOptionAccuracy, meetsPublishedLiquidityCheck } from '../lib/core/option-accuracy.ts';

test('published snapshot covers the catalog and labels checked outcomes in their measured units',()=>{
    const catalog=[...Object.keys(US_MARKETS),...VERIFIED_MARKETS,...Object.keys(eventTargets)].sort();
    assert.deepEqual(Object.keys(snapshot.options).sort(),catalog);
    assert.equal(snapshot.financeModel,ENT_MODEL);
    assert.equal(snapshot.theoryRevision,THEORY_REVISION);
    assert.match(snapshot.checkedOn,/^\d{4}-\d\d-\d\d$/);
    for (const [id,score] of Object.entries(snapshot.options)) {
        const label=getOptionAccuracy(id);
        assert.ok(label.includes(snapshot.checkedOn),id);
        if (score.metric==='range-coverage') {
            assert.ok(Number.isInteger(score.cases)&&score.cases>0);
            assert.ok(Number.isInteger(score.hits)&&score.hits>=0&&score.hits<=score.cases);
            assert.ok(label.includes(score.hits+'/'+score.cases));
            assert.ok([score.pointMapePercent,score.matchedMapePercent,score.noChangeMapePercent].every(n=>Number.isFinite(n)&&n>=0));
            assert.equal(meetsPublishedLiquidityCheck(id),VERIFIED_MARKETS.has(id));
        } else if (score.metric==='weekly-count-mae') {
            assert.ok(Object.hasOwn(eventTargets,id));
            assert.ok(Number.isInteger(score.cases)&&score.cases>0);
            assert.ok([score.mae,score.previousWeekMae].every(n=>Number.isFinite(n)&&n>=0));
            assert.ok(label.includes('Mean absolute error')&&label.includes(score.cases+' weeks'));
        } else {
            assert.equal(score.metric,'unavailable');assert.ok(label.includes(score.reason));
            assert.equal(meetsPublishedLiquidityCheck(id),false);
        }
        if (score.liquidity) {
            assert.ok(VERIFIED_MARKETS.has(id)&&score.liquidity.sessions===30&&score.liquidity.minimumUSD===1_000_000);
            assert.ok(Number.isFinite(score.liquidity.medianDailyNotionalUSD)&&score.liquidity.medianDailyNotionalUSD>=0);
            assert.equal(score.liquidity.checkedOn,snapshot.checkedOn);
        }
    }
    assert.equal(getOptionAccuracy('__proto__'),'No historical score available.');
    assert.equal(meetsPublishedLiquidityCheck('__proto__'),false);
});

test('published validation code fingerprints match the measured source revisions',()=>{
    for(const [files,expected] of [[snapshot.financeFiles,snapshot.financeCodeHash],[snapshot.eventFiles,snapshot.eventCodeHash]]) {
        const hash=createHash('sha256');
        for(const name of files) hash.update(name+'\0').update(readFileSync(new URL('../'+name,import.meta.url))).update('\0');
        assert.equal(hash.digest('hex'),expected);
    }
});
