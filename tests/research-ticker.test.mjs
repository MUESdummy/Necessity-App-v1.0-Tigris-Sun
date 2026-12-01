import test from 'node:test';
import assert from 'node:assert/strict';
import {evidencePolling,isEvidenceSnapshot,sessionExpired} from '../lib/core/research-ticker.ts';
import {evidenceCache} from '../lib/core/evidence-cache.ts';
import {marketReading,tradeURL} from '../lib/core/ticker-market.ts';

const start=Date.parse('2026-11-30T12:00:00Z');
const snapshot={checkedAt:new Date(start).toISOString(),readings:[{label:'Latest trade',value:'$1,600',period:'2026-11-30',source:'Kraken',url:tradeURL('ETH')}]};
const flush=()=>new Promise(setImmediate);
function virtualClock(){
    let at=start,id=0;
    const timers=new Map();
    return {now:()=>at,later:(job,ms)=>{timers.set(++id,{when:at+ms,job});return id;},cancel:id=>timers.delete(id),
        advance(ms){const end=at+ms;for(;;){
            const due=[...timers].sort(([,a],[,b])=>a.when-b.when)[0];if(!due||due[1].when>end)break;
            at=due[1].when;timers.delete(due[0]);due[1].job();
        }at=end;}};
}
function fixture(kind='market'){
    const clock=virtualClock(),reads=[],states=[];
    const poll=evidencePolling(signal=>new Promise((ok,fail)=>reads.push({signal,ok,fail})),s=>states.push(s),clock,kind);
    return {clock,reads,states,poll,latest:()=>states.at(-1)};
}
test('cached checks, new checks with the same readings, and changed readings are distinct',async()=>{
    const {poll,reads,latest}=fixture();
    poll.visibility(true);reads[0].ok(snapshot);await flush();
    assert.equal(latest().result,'first');
    poll.refresh();reads[1].ok(structuredClone(snapshot));await flush();
    assert.equal(latest().result,'cached');
    const nextCheck={...snapshot,checkedAt:new Date(start+30_000).toISOString()};
    poll.refresh();reads[2].ok(nextCheck);await flush();assert.equal(latest().result,'unchanged');
    const updated={...nextCheck,checkedAt:new Date(start+60_000).toISOString(),
        readings:[{...snapshot.readings[0],value:'$1,630'}]};
    poll.refresh();reads[3].ok(updated);await flush();assert.equal(latest().result,'changed');
    poll.refresh();reads[4].ok(snapshot);await flush();
    assert.equal(latest().data,updated,'An older server cache must not replace newer evidence');
    assert.equal(latest().result,'cached');
    poll.dispose();
});
test('publication checks wait for the five-minute source cache between automatic reads',async()=>{
    const {poll,reads,clock,latest}=fixture('commodity');
    poll.visibility(true);reads[0].ok(snapshot);await flush();
    clock.advance(299_999);assert.equal(reads.length,1);
    clock.advance(1);assert.equal(reads.length,2);assert.equal(latest().seconds,5);
    poll.dispose();
});

test('the foreground countdown freezes at 5 and issues exactly one read until it settles',async()=>{
    const {clock,reads,latest,poll}=fixture();
    poll.visibility(true);assert.equal(reads.length,1);
    reads[0].ok(snapshot);await flush();assert.equal(latest().seconds,30);
    clock.advance(24999);assert.equal(reads.length,1);assert.equal(latest().seconds,6);
    clock.advance(1);assert.equal(reads.length,2);assert.equal(latest().seconds,5);assert.equal(latest().phase,'checking');
    clock.advance(8000);poll.refresh();assert.equal(reads.length,2);assert.equal(latest().seconds,5);
    reads[1].ok(snapshot);await flush();assert.equal(latest().seconds,30);
    clock.advance(25000);assert.equal(reads.length,3);
    poll.dispose();assert.ok(reads[2].signal.aborted);
});
test('hidden tabs cancel work and a late response cannot overwrite the resumed selection',async()=>{
    const {poll,clock,reads,latest}=fixture();
    poll.visibility(true);poll.visibility(false);
    assert.ok(reads[0].signal.aborted);assert.equal(latest().phase,'paused');
    clock.advance(90000);assert.equal(reads.length,1);
    poll.visibility(true);poll.visibility(true);assert.equal(reads.length,2);
    reads[0].ok(snapshot);await flush();assert.equal(latest().data,null);
    reads[1].ok(snapshot);await flush();assert.equal(latest().data,snapshot);
    poll.dispose();clock.advance(90000);assert.equal(reads.length,2);
});
test('timeouts retain dated data, back off, and manual retry can recover even if a provider ignores abort',async()=>{
    const {poll,clock,reads,latest}=fixture();
    poll.visibility(true);reads[0].ok(snapshot);await flush();
    clock.advance(25000);clock.advance(16000);assert.ok(reads[1].signal.aborted);
    assert.equal(latest().phase,'failed');assert.equal(latest().seconds,60);assert.equal(latest().data,snapshot);
    poll.refresh();reads[2].fail(Error('unavailable'));await flush();assert.equal(latest().seconds,120);
    clock.advance(114999);assert.equal(reads.length,3);clock.advance(1);assert.equal(reads.length,4);
    reads[3].ok(snapshot);await flush();assert.equal(latest().seconds,30);
    reads[1].ok({bad:true});await flush();assert.equal(latest().data,snapshot);poll.dispose();
});
test('expired sign-in stops automatic reads and clears previous data',async()=>{
    const {poll,clock,reads,latest}=fixture();
    poll.visibility(true);reads[0].ok(snapshot);await flush();poll.refresh();
    reads[1].fail(Error(sessionExpired));await flush();
    assert.equal(latest().phase,'signed-out');assert.equal(latest().data,null);
    poll.visibility(false);poll.visibility(true);poll.refresh();clock.advance(360000);assert.equal(reads.length,2);poll.dispose();
});
test('public source reads coalesce for 400 simultaneous requests, expire and stay within their key bound',async()=>{
    let now=start,calls=0;
    const cached=evidenceCache(2,()=>now);
    const read=async()=>{calls++;return snapshot;};
    const results=await Promise.all(Array.from({length:400},()=>cached('ETH',20000,read)));
    assert.equal(calls,1);assert.equal(results.length,400);
    await cached('ETH',20000,read);assert.equal(calls,1);now+=20001;await cached('ETH',20000,read);assert.equal(calls,2);
    const a=cached('a',10,read),b=cached('b',10,read);
    await assert.rejects(cached('x',10,read),/busy/);await Promise.all([a,b]);
    await assert.rejects(cached('fail',10,async()=>{throw Error('failed');}),/failed/);await cached('fail',10,read);
    await cached('ETH',100,read);assert.equal(calls,6);
});
test('live quotes verify symbol, price, currency, zone, instrument type and trade timestamp',()=>{
    const kraken={error:[],result:{XETHZUSD:[['1600.00','1',start/1000,'b','l','']],last:'1'}};
    assert.equal(marketReading('ETH',kraken,start).value,'$1,600.00');assert.throws(()=>marketReading('BTC',kraken,start));
    assert.throws(()=>marketReading('ETH',kraken,start-1));assert.throws(()=>marketReading('ETH',kraken,start+11*86400000));
    const meta={symbol:'QQQ',currency:'USD',exchangeTimezoneName:'America/New_York',instrumentType:'ETF',regularMarketPrice:601,regularMarketTime:start/1000};
    const yahoo={chart:{error:null,result:[{meta}]}};
    assert.equal(marketReading('QQQ',yahoo,start).value,'$601.00');
    for(const [key,bad] of [['currency','HKD'],['symbol','SPY'],['instrumentType','EQUITY'],['exchangeTimezoneName','Etc/UTC'],['regularMarketPrice',null]]){
        assert.throws(()=>marketReading('QQQ',{chart:{error:null,result:[{meta:{...meta,[key]:bad}}]}},start));
    }
    assert.ok(isEvidenceSnapshot(snapshot));assert.ok(!isEvidenceSnapshot({...snapshot,readings:[]}));
});
