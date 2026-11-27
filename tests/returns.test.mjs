import test from 'node:test';
import assert from 'node:assert/strict';
import {tokenDisposition,RETURN_THRESHOLDS,PRICE_SCORE_METRIC} from '../lib/core/token-policy.ts';
import {accuracy,cutoffTimestamp,meccaTime,exportRecord} from '../lib/core/predictions.ts';
test('each tier refunds strictly below its threshold, equality returns to reserve',()=>{
 for(const metal of Object.keys(RETURN_THRESHOLDS)){
  const acceptedError=BigInt(100-RETURN_THRESHOLDS[metal]);
  assert.equal(tokenDisposition(metal,BigInt(100),BigInt(100)+acceptedError),'reserve');
  assert.equal(tokenDisposition(metal,BigInt(100),BigInt(100)-acceptedError),'reserve');
  assert.equal(tokenDisposition(metal,BigInt(100000000),(BigInt(100)+acceptedError)*BigInt(1000000)+BigInt(1)),'refund');
  assert.equal(tokenDisposition(metal,BigInt(100000000),(BigInt(100)-acceptedError)*BigInt(1000000)-BigInt(1)),'refund');
 }
 assert.throws(()=>tokenDisposition('gold',BigInt(10),BigInt(0)));
 assert.throws(()=>tokenDisposition('gold',BigInt(-1),BigInt(10)));
});
test('user display reports sub-50 scores exactly and never rounds a near match to 100',()=>{
 const row={point_estimate:40,observed_value:100,observed_at:100,metric:'relative_price_closeness_v1',status:'resolved'};
 assert.deepEqual(accuracy(row),{label:'40%',below:true,exactFraction:'40/1%'});
 assert.equal(accuracy({...row,point_estimate:100}).label,'100%');
 assert.equal(accuracy({...row,point_estimate:2,observed_value:3}).exactFraction,'200/3%');
 assert.equal(accuracy({...row,point_estimate:1000}).label,'0%');
 assert.notEqual(accuracy({...row,point_estimate:99.999999999}).label,'100%');
 assert.equal(accuracy({...row,point_estimate:50}).label,'50%');
 assert.equal(accuracy({...row,status:'awaiting_evidence'}).label,'Awaiting outcome');
 assert.equal(accuracy({...row,observed_value:0}).label,'Awaiting outcome');
});
test('Mecca cutoff includes the entire local day, rejects rolled calendar dates',()=>{
 assert.equal(cutoffTimestamp('2026-09-28'),Date.parse('2026-09-28T20:59:59.999Z'));
 assert.throws(()=>cutoffTimestamp('2026-02-30'));
 assert.match(meccaTime('2026-09-28T20:00:00Z'),/23:00:00/);
});

test('forecast-relative score aligns gold with ±12% while preserving legacy records',()=>{
 const row={point_estimate:'100',observed_value:'112',observed_at:100,metric:PRICE_SCORE_METRIC,status:'resolved'};
 assert.equal(accuracy(row).label,'88%');
 assert.equal(accuracy({...row,observed_value:'88'}).label,'88%');
 assert.equal(accuracy({...row,observed_value:'112.01'}).label,'87.99%');
 assert.equal(accuracy({...row,observed_value:'87.99'}).label,'87.99%');
 assert.equal(accuracy({...row,observed_value:'150.01'}).label,'49.99%');
 assert.equal(accuracy({...row,point_estimate:'3',observed_value:'2'}).exactFraction,'200/3%');
 assert.equal(accuracy({...row,metric:'relative_price_closeness_v1'}).exactFraction,'625/7%');
 assert.equal(accuracy({...row,point_estimate:'0'}).label,'Awaiting outcome');
 assert.equal(accuracy({...row,metric:'unknown'}).label,'Awaiting outcome');
 assert.throws(()=>tokenDisposition('gold',0n,100n));
 assert.throws(()=>tokenDisposition('unknown',100n,100n));
 for(const metal of Object.keys(RETURN_THRESHOLDS))for(const F of [1n,100n,123456789012345678901n]){
  for(const A of [1n,F,F*88n/100n||1n,F*112n/100n||1n,F*2n]){
   const [n,d]=accuracy({...row,point_estimate:String(F),observed_value:String(A)}).exactFraction.slice(0,-1).split('/').map(BigInt);
   assert.equal(tokenDisposition(metal,F,A),n>=BigInt(RETURN_THRESHOLDS[metal])*d?'reserve':'refund');
  }
 }
});
