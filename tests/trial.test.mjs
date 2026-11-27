import test from 'node:test';
import assert from 'node:assert/strict';
import {calculateTrial,trialAsset,DAY} from '../lib/core/trial.ts';
import {validateQuestion} from '../lib/core/research.ts';
const now=Date.UTC(2026,8,29,2),end=Math.floor(now/DAY)*DAY;
const rows=Array.from({length:288},(_,i)=>({at:end-(288-i)*DAY,close:100*Math.exp(.002*i+.025*Math.sin(i))}));
test('structured targets reject placeholders and legacy ether resolves correctly',()=>{
 assert.equal(trialAsset('ETH'),'ETH');assert.equal(trialAsset('BTC'),'BTC');
 for(const x of ['ether','OTHER','KEYMED','__proto__',null])assert.throws(()=>trialAsset(x));
 assert.equal(validateQuestion({question:'Price of ether in 12 days',days:12}).instrument,'ETH');
});
test('real trial computation is deterministic and never mistakes a forecast for a realized score',()=>{
 const a=calculateTrial(rows,180,now-1000,now,99),b=calculateTrial(rows,180,now-1000,now,99);
 assert.deepEqual(a,b);assert.ok(a.lower<=a.estimate&&a.estimate<=a.upper);assert.equal(a.scenarios.length,4);assert.equal(a.paths,2048);
 assert.equal(a.backtest.cases.length,16);assert.equal(a.backtest.cases[0].at,rows[89].at+DAY);
 assert.ok(a.backtest.cases.every(c=>c.resolvesAt-c.at===12*DAY));
 const changed=rows.map((r,i)=>i>=120?{...r,close:r.close*(1+.001*(i-120))}:r);
 const c=calculateTrial(changed,180,now-1000,now,99);
 assert.equal(a.backtest.cases[0].forecast,c.backtest.cases[0].forecast);
 assert.equal(a.backtest.cases[1].forecast,c.backtest.cases[1].forecast);
 assert.notEqual(a.estimate,c.estimate);
});
test('data failure cannot produce a pretend forecast',()=>{
 for(const quoteAt of [now-120001,now+30001,NaN])assert.throws(()=>calculateTrial(rows,180,quoteAt,now,1));
 assert.throws(()=>calculateTrial(rows,0,now,now,1));
 assert.throws(()=>calculateTrial(rows.slice(-100),180,now,now,1));
 assert.throws(()=>calculateTrial(rows.filter((_,i)=>i!==150),180,now,now,1));
});

test('provider adapters discard only open buckets and reject malformed or foreign-pair data',async()=>{
 const {dailyPrices,krakenRows}=await import('../lib/core/market-data.ts');
 const data=rows.map(r=>[r.at/1000,1,1,1,r.close]);
 const withOpen=[[end/1000,1,1,1,999],...data.toReversed()];
 assert.deepEqual(dailyPrices(withOpen,now),rows);
 assert.throws(()=>dailyPrices([...data,[NaN,1,1,1,100]],now));
 assert.throws(()=>dailyPrices([...data.slice(0,-1),[data.at(-1)[0],1,1,1,-1]],now));
 assert.equal(krakenRows({error:[],result:{XETHZUSD:data}},'XETHZUSD'),data);
 assert.throws(()=>krakenRows({error:[],result:{XXBTZUSD:data}},'XETHZUSD'));
 assert.throws(()=>krakenRows({error:['failed'],result:{XETHZUSD:data}},'XETHZUSD'));
});
