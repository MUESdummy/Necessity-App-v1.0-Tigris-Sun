import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {eventTargets,EVENT_DAYS,eventEstimate} from '../lib/core/event-count.ts';
import snapshot from '../public/validation/event-accuracy.json' with {type:'json'};

test('the measured 208-week report covers each offered region and matches the model that issued it',()=>{
    assert.deepEqual(Object.keys(snapshot.options).sort(),Object.keys(eventTargets).sort());
    const digest=createHash('sha256');
    for(const path of snapshot.files)digest.update(path+'\0').update(readFileSync(new URL('../'+path,import.meta.url))).update('\0');
    assert.equal(snapshot.sha256,digest.digest('hex'));
    for(const row of Object.values(snapshot.options)){
        assert.equal(row.weeks,208);
        assert.equal((Date.parse(row.lastScored)-Date.parse(row.firstScored))/86_400_000+1,208*7);
        assert.ok(row.start<row.firstScored && row.lastScored<=row.end);
        assert.ok(row.sourceUrls.length>1 && row.sourceUrls.every(url=>url.startsWith('https://')));
        assert.ok(Number.isInteger(row.hits)&&row.hits>=0&&row.hits<=208);
        assert.ok(Date.parse(row.end)-Date.parse(row.start)>6*365*86400000);
        assert.ok([row.averageError,row.baselineError,row.thresholdError].every(value=>value>=0&&Number.isFinite(value)));
    }
});
test('a long clean history can detect a persistent shift without treating isolated noise as evidence',()=>{
    const series=Array(EVENT_DAYS).fill(1);
    series.fill(3,series.length-28);
    const shift=eventEstimate(series);
    assert.ok(shift.active);
    assert.ok(shift.candidate>shift.baseline);
    const one=Array(EVENT_DAYS).fill(1);
    one[one.length-1]=57;
    assert.equal(eventEstimate(one).active,false);
});

test('matched-input comparisons use the same 208 weeks and reconcile with published error totals',()=>{
    for(const row of Object.values(snapshot.options)){
        const paired=row.thresholdComparison;
        assert.equal(paired.cases,208);assert.equal(paired.blockSize,13);
        assert.equal(paired.wins+paired.ties+paired.losses,208);
        assert.ok(Math.abs(paired.meanGain-(row.ungatedError-row.thresholdError))<1e-10);
        assert.ok(paired.omitBlockMin<=paired.meanGain && paired.omitBlockMax>=paired.meanGain);
    }
});
