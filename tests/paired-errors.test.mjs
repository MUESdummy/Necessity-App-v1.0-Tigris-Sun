import test from 'node:test';
import assert from 'node:assert/strict';
import {pairedErrors} from '../lib/core/paired-errors.ts';

test('a comparison retains ties, sign and the dependence on removing a chronological block',()=>{
    const result=pairedErrors([8,0,-1,-3],2);
    assert.deepEqual(result,{cases:4,blockSize:2,meanGain:1,wins:1,ties:1,losses:2,omitBlockMin:-2,omitBlockMax:4});
    for(const input of [[0],[1,0,2],[1,0,NaN,1]])assert.throws(()=>pairedErrors(input,2));
});
