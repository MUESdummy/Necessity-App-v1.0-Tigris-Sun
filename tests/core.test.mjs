import test from 'node:test';
import assert from 'node:assert/strict';
import { POINTS,CAPS,POLICY,convertExact,supplyValue,cumulativeExpiry,horizonTier } from '../lib/core/economy.ts';
import { validateQuestion,publicationGates,canPublish } from '../lib/core/research.ts';
import { TOKEN_POLICY_VERSION } from '../lib/core/token-policy.ts';
import { settlementDecision } from '../lib/core/settlement.ts';
import { assessEvidence } from '../lib/core/evidence.ts';
import { brier,intervalScore } from '../lib/core/calibration.ts';
test('caps and exact denomination ratios preserve 2,772,000,000 points',()=>{
 assert.equal(supplyValue(),2772000000);assert.equal(Object.values(CAPS).reduce((a,b)=>a+b),84000000);
 for(const metal of Object.keys(CAPS))assert.equal(CAPS[metal]*POINTS[metal],924000000);
 assert.equal(convertExact(7,'silver','copper'),11);assert.equal(convertExact(3,'gold','silver'),7);assert.equal(convertExact(3,'gold','copper'),11);
 for(let n=0;n<100;n++)assert.equal(convertExact(convertExact(7*n,'silver','copper'),'copper','silver'),7*n);
});
test('reject rounding, negative balances and unsafe arithmetic',()=>{for(const x of [-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER])assert.throws(()=>convertExact(x,'gold','copper'));assert.throws(()=>convertExact(1,'gold','silver'));});
test('production issuance, purchases, transfers and expiry remain off',()=>{assert.equal(POLICY.productionEnabled,false);assert.equal(POLICY.purchasesEnabled,false);assert.equal(POLICY.transfersEnabled,false);assert.equal(POLICY.inactivityEnabled,false);assert.equal(POLICY.trialCopper,1);});
test('proposed integer expiry ends exactly with no negative balances',()=>{let previous=0,total=0;for(let day=1;day<=84;day++){const next=cumulativeExpiry(2000,day,84);const daily=next-previous;assert.ok(daily===23||daily===24);total+=daily;previous=next;}assert.equal(total,2000);assert.equal(cumulativeExpiry(2000,100,84),2000);});
test('bounded multi-domain questions and instrument consistency',()=>{
 assert.equal(validateQuestion({question:'What is Bitcoin price in 4 weeks?',instrument:'BTC',days:28}).days,28);
 for(const bad of [{question:'What is Bitcoin price in 4 weeks?',instrument:'ETH',days:28},{question:'What is Bitcoin price in 4 weeks?',instrument:'BTC',days:12},{question:'What is Bitcoin price in 100 days?',instrument:'BTC',days:100}])assert.throws(()=>validateQuestion(bad));
 assert.throws(()=>validateQuestion({question:'What is Bitcoin price in 4 weeks?',instrument:'__proto__',days:28}));assert.throws(()=>horizonTier(13));assert.equal(horizonTier(84),'gold');
});
test('timer or repeated model review cannot authorize publication',()=>{const incomplete=publicationGates({freshIndependentEvidence:true,domainCoverage:true,stressTestPassed:true,calibrationPassed:false});assert.equal(canPublish(incomplete,true),false);const full=publicationGates({freshIndependentEvidence:true,domainCoverage:true,stressTestPassed:true,calibrationPassed:true});assert.equal(canPublish(full,false),false);assert.equal(canPublish(full,true),true);assert.equal(canPublish([...full.slice(0,3),full[0]],true),false);});
const locked={id:'a',versionHash:'immutable-hash',status:'locked',maturityMs:1000,observationWindowMs:100,oracle:'approved-source',currency:'USD',pointEstimate:100n,metal:'gold',policyVersion:TOKEN_POLICY_VERSION};
const obs=value=>({value:BigInt(value),oracle:'approved-source',currency:'USD',timestampMs:1000});
test('settlement waits for maturity and honors the versioned inclusive gold score boundary',()=>{assert.equal(settlementDecision(locked,obs(100),999),'pending');assert.equal(settlementDecision(locked,obs(88),1000),'consume');assert.equal(settlementDecision(locked,obs(112),1000),'consume');assert.equal(settlementDecision(locked,obs(113),1000),'return');assert.equal(settlementDecision(locked,null,1000),'pending');assert.equal(settlementDecision(locked,null,1100),'void-return');});
test('settlement refuses replay, wrong currencies and stale or future observations',()=>{assert.throws(()=>settlementDecision({...locked,status:'consumed'},obs(100),1000));for(const change of [{currency:'HKD'},{oracle:'untrusted'},{timestampMs:999},{timestampMs:1001},{value:NaN},{value:0n}])assert.throws(()=>settlementDecision(locked,{...obs(100),...change},1000));});
const evidence={id:'one',domain:'macro',sourceUrl:'https://example.org/data',originCluster:'origin-1',incentiveCluster:'group-1',eventAt:10,publishedAt:20,ingestedAt:30,expiresAt:60,verified:true,licensed:true,supports:'supports'};
test('syndicated copies do not count as independent evidence',()=>{assert.equal(assessEvidence([evidence,{...evidence,id:'two'}],40).passesMinimum,false);assert.equal(assessEvidence([evidence,{...evidence,id:'two',originCluster:'origin-2',incentiveCluster:'group-2',supports:'contradicts'}],40).passesMinimum,true);});
test('future, stale, unlicensed and duplicate evidence is excluded',()=>{for(const patch of [{publishedAt:50},{ingestedAt:50},{eventAt:50},{expiresAt:39},{licensed:false},{verified:false},{sourceUrl:'javascript:alert(1)'}])assert.equal(assessEvidence([{...evidence,...patch}],40).eligibleIds.length,0);assert.equal(assessEvidence([evidence,evidence],40).eligibleIds.length,1);});
test('scoring rewards calibration and penalizes overly wide ranges',()=>{assert.equal(brier([1,0],[1,0]),0);assert.equal(brier([.5,.5],[1,0]),.25);assert.ok(intervalScore(90,110,100,.8)<intervalScore(0,1000,100,.8));assert.ok(intervalScore(90,110,150,.8)>intervalScore(90,110,100,.8));});

test('new horizons and fields replace separate trial and 14-day options',()=>{
 assert.equal(validateQuestion({question:'How likely is this event in 12 days?',category:'events',days:12}).category,'events');
 assert.equal(horizonTier(12),'copper');assert.throws(()=>horizonTier(14));
 assert.throws(()=>validateQuestion({question:'Bitcoin price in 14 days?',category:'crypto',days:14}));
 assert.throws(()=>validateQuestion({question:'Bitcoin price in 12 days?',category:'__proto__',days:12}));
});

test('settlement refuses unversioned or reinterpreted terms',()=>{
 assert.throws(()=>settlementDecision({...locked,policyVersion:'v1'},obs(100),1000));
 assert.throws(()=>settlementDecision({...locked,pointEstimate:0n},obs(100),1000));
 assert.throws(()=>settlementDecision({...locked,observationWindowMs:Infinity},null,1000));
});
