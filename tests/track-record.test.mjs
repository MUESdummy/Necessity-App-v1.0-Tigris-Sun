import {test} from 'node:test';
import assert from 'node:assert/strict';
import {trackRecord} from '../lib/core/track-record.ts';

test('uncertainty reflects sample size even for identical hit rates', () => {
    const small = trackRecord(8, 10), large = trackRecord(800, 1000);
    assert.deepEqual([small.low,small.high,small.wide],[40,100,true]);
    assert.deepEqual([large.low,large.high,large.wide],[60,100,false]);
    assert.ok(small.width > large.width);
    assert.match(small.description,/Of 10 earlier forecasts, 8 included what actually happened and 2 missed/);
    assert.match(small.description,/95% interval for the historical hit rate is 40% to 100%/);
    assert.match(small.description,/similar periods can make the uncertainty wider/i);
    assert.doesNotMatch(small.description,/might land inside/);
    assert.equal(trackRecord(4, 0),null);
    assert.equal(trackRecord(-1, 5),null);
    assert.equal(trackRecord(4.2, 5),null);
    assert.equal(trackRecord(0, 12).low,0);
    assert.equal(trackRecord(12, 12).high,100);
});
