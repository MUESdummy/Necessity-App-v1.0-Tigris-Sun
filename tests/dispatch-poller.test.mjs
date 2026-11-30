import assert from 'node:assert/strict';
import test from 'node:test';
import {pollDueNotices} from '../scripts/dispatch-copper-email.mjs';

const minute=60_000;
const empty={configured:true,accepted:0,retry:0,nextWake:null};

test('empty polls stay available for newly selected minutes across observed scheduler delays',async()=>{
    // Actual public dispatch-step start offsets on Nov 29. Replay those arrivals
    // with one running job, one pending job, and a simulated 12 s runner handoff.
    const first=Date.UTC(2026,10,29,18,49,12);
    const offsets=[0,408,938,1437,1923,2328,2818,3245,3636,4046,4714,5234,5712,6141,6571,6953,7368,7742,8522,8940];
    const durations=[291,291,291,291,291,291,293,291,291,290,291,291,291,291,291,290,291,291,293,291];
    const arrivals=offsets.map(seconds=>first+seconds*1000);
    const originalEnds=arrivals.map((at,i)=>at+durations[i]*1000);
    const covered=new Set();
    let clock=first,previousEnd=null,workers=0;
    for(let index=0;index<arrivals.length;index++){
        clock=Math.max(arrivals[index],previousEnd===null?first:previousEnd+12000);
        while(index+1<arrivals.length&&arrivals[index+1]<=clock)index++;
        const callTimes=[];
        const aggregate=await pollDueNotices({
            now:()=>clock,wait:async ms=>{clock+=ms;},
            call:async()=>{
                callTimes.push(clock);
                covered.add(Math.floor(clock/minute));
                clock+=250;
                return empty;
            },
        });
        assert.deepEqual(aggregate,{configured:true,accepted:0,retry:0});
        assert.ok(callTimes.length<50);
        assert.equal(callTimes.at(-1)%minute,1000);
        previousEnd=clock;
        workers++;
    }
    assert.ok(workers<offsets.length);
    let compared=0,previouslyUncovered=0;
    for(let slot=Math.ceil(first/minute);slot<Math.floor(originalEnds.at(-1)/minute);slot++){
        const at=slot*minute;
        if(!arrivals.some((start,i)=>start<at+minute&&originalEnds[i]>=at))previouslyUncovered++;
        assert.ok(covered.has(slot),'No poll during '+new Date(at).toISOString());
        compared++;
    }
    assert.equal(compared,153);
    assert.equal(previouslyUncovered,39);
});

test('a call that spans the handoff boundary still checks the selected minute',async()=>{
    const first=Date.UTC(2026,10,29,18,49);
    const handoff=first+15*minute+1000;
    const calls=[];
    let clock=first;
    const result=await pollDueNotices({
        now:()=>clock,wait:async ms=>{clock+=ms;},
        call:async()=>{
            calls.push(clock);
            if(clock<handoff&&clock>handoff-31_000){
                clock=handoff+7000;
                return {...empty,retry:1};
            }
            return {...empty,accepted:clock>=handoff?1:0};
        },
    });
    assert.equal(calls.at(-1),handoff+7000);
    assert.equal(calls.filter(t=>t>=handoff).length,1);
    assert.deepEqual(result,{configured:true,accepted:1,retry:1});
});

test('backlogged requests are bounded and an unconfigured sender exits immediately',async()=>{
    let clock=Date.UTC(2026,10,29,18,49,59),count=0;
    const first=clock;
    const result=await pollDueNotices({
        now:()=>clock,wait:async ms=>{assert.ok(ms>0);clock+=ms;},
        call:async()=>{count++;return {...empty,nextWake:clock};},
    });
    assert.ok(count<=220);
    assert.ok(clock-first>=15*minute&&clock-first<16*minute+1001);
    assert.deepEqual(result,{configured:true,accepted:0,retry:0});
    let reads=0;
    assert.deepEqual(await pollDueNotices({
        call:async()=>{reads++;return {...empty,configured:false};},
        wait:async()=>assert.fail('sender-unconfigured needs no polling'),
    }),{configured:false,accepted:0,retry:0,skipped:'sender-unconfigured'});
    assert.equal(reads,1);
});

test('a timed-out handoff poll retries and includes only confirmed totals',async()=>{
    const first=Date.UTC(2026,10,29,18,49);
    const handoff=first+15*minute+1000;
    let clock=first;
    const handoffCalls=[];
    const result=await pollDueNotices({
        now:()=>clock,
        wait:async ms=>{clock+=ms;},
        call:async()=>{
            if(clock<handoff)return clock===first?{...empty,accepted:2,retry:1}:empty;
            handoffCalls.push(clock);
            if(handoffCalls.length===1)throw new DOMException('Poll timed out','TimeoutError');
            return {...empty,accepted:3,retry:2};
        },
    });
    assert.deepEqual(handoffCalls,[handoff,handoff+5000]);
    assert.deepEqual(result,{configured:true,accepted:5,retry:3,recoveredPolls:1});
});

test('three consecutive timeouts exhaust the poll after two bounded waits',async()=>{
    let clock=0;
    const calls=[];
    await assert.rejects(pollDueNotices({
        now:()=>clock,
        wait:async ms=>{clock+=ms;},
        call:async()=>{
            calls.push(clock);
            throw new DOMException('Poll timed out','TimeoutError');
        },
    }));
    assert.deepEqual(calls,[0,5000,15000]);
});

test('a confirmed poll resets the consecutive timeout budget',async()=>{
    let clock=0;
    let attempts=0;
    const result=await pollDueNotices({
        now:()=>clock,
        wait:async ms=>{clock+=ms;},
        call:async()=>{
            attempts++;
            if([1,2,4,5].includes(attempts))throw new DOMException('Poll timed out','TimeoutError');
            if(attempts===3)return {...empty,accepted:1};
            return {...empty,configured:false};
        },
    });
    assert.equal(attempts,6);
    assert.deepEqual(result,{configured:false,accepted:1,retry:0,skipped:'sender-unconfigured',recoveredPolls:4});
});

test('generic errors and malformed aggregate responses fail without another poll',async()=>{
    for(const failure of [new Error('Timed out'),{...empty,accepted:-1}]){
        let attempts=0;
        await assert.rejects(pollDueNotices({
            now:()=>0,
            wait:async()=>assert.fail('Unexpected retry delay'),
            call:async()=>{
                attempts++;
                if(failure instanceof Error)throw failure;
                return failure;
            },
        }),failure instanceof Error?error=>error===failure:/Invalid aggregate dispatch response/);
        assert.equal(attempts,1);
    }
});
