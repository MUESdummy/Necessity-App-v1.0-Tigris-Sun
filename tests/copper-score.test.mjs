import { test } from 'node:test';
import assert from 'node:assert/strict';
import { realizedPriceScore, COPPER_RESEARCH_POLICY, PREVIOUS_COPPER_RESEARCH_POLICY } from '../lib/core/demo-policy.ts';
import { copperSettlementReason, usesScoreTerms } from '../lib/core/copper-funding.ts';

test('new copper settlement uses the verified actual close denominator and an inclusive unrounded 70%',()=>{
    for(const [estimate,actual,label,met] of [
        [70,100,'70%',true], [130,100,'70%',true], [.7,1,'70%',true],
        [69.99999999,100,'69.999…%',false], [130.00000001,100,'69.999…%',false],
        [30,10,'0%',false], [1,1,'100%',true], [37.5,50,'75%',true],
    ]){
        const result=realizedPriceScore(estimate,actual);
        assert.equal(result.label,label);assert.equal(result.met,met);
        const price={estimate,lower:estimate*.99,upper:estimate*1.01};
        for(const delivery of ['wallet','email'])
            assert.equal(copperSettlementReason(COPPER_RESEARCH_POLICY+'/'+delivery,price,actual),met?'met_terms':'below_score');
    }
    for(const bad of [null,NaN,Infinity,0,-1])assert.throws(()=>realizedPriceScore(100,bad));
});
test('v4 mid-research and issued receipts keep their joint range and tolerance agreement; v3 keeps its original point tolerance',()=>{
    const old=PREVIOUS_COPPER_RESEARCH_POLICY+'/email',newTerms=COPPER_RESEARCH_POLICY+'/email';
    const forecast={estimate:100,lower:99,upper:101};
    assert.equal(usesScoreTerms(old),false);
    assert.equal(copperSettlementReason(old,forecast,106),'outside_range');
    assert.equal(copperSettlementReason('demo-copper-single-v3/wallet',forecast,106),'met_terms');
    assert.equal(copperSettlementReason(newTerms,forecast,106),'met_terms');
});
