import test from 'node:test';
import assert from 'node:assert/strict';
import { heldObservation } from '../lib/core/held-observation.ts';
const day=86400000,start=Date.UTC(2026,10,2),now=start+day*2;
const anchor={instrument:'ETH',referenceAt:start,referencePrice:100,venue:'Kraken',maturesAt:start+12*day};
const observation={instrument:'ETH',referenceAt:start+day,referencePrice:105,checkedAt:now,venue:'Kraken'};
test('held monitoring compares only subsequent verified prices from the locked source before maturity',()=>{
    assert.equal(heldObservation(anchor,observation,now).change,5);
    for(const delta of [{instrument:'BTC'},{venue:'Coinbase Exchange'},{checkedAt:now+1},{referenceAt:start},{referenceAt:anchor.maturesAt},{referencePrice:0}]){
        assert.equal(heldObservation(anchor,{...observation,...delta},now),null);
    }
    assert.equal(heldObservation(anchor,observation,anchor.maturesAt),null);
    assert.equal(heldObservation(anchor,observation,now+day+1),null);
    assert.equal(heldObservation({...anchor,referencePrice:null},observation,now),null);
});
