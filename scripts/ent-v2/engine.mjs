// Research-only. No live endpoint, wallet, outbound fetch or production state.
import assert from 'node:assert/strict';
import { parentPort, workerData, Worker } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import { entState } from '../../lib/core/forecast-evidence.ts';
import { nullThreshold } from '../../lib/core/ent-forecast.ts';
import { listingMaturity, listingSession } from '../../lib/core/listing-sessions.ts';
import { isListedMarket, listing } from '../../lib/core/forecast-markets.ts';
import { transition } from './transition.mjs';
import { strategy } from './strategy.mjs';
import { spotEvidence } from './evidence.mjs';
import { challengers } from './challengers.mjs';

export const H = 15;
const day = 86400000;
export const hash = value => createHash('sha256').update(value).digest('hex');
export const date = t => new Date(t).toISOString().slice(0,10);
export const maturity = (symbol, at) => isListedMarket(symbol)
    ? listingMaturity(symbol, at, H) : at + H * day;

export function expand(tape, families, symbol) {
    const calendar = isListedMarket(symbol) && listing(symbol).calendar;
    return tape.map(([at,block,close,scale,trend,volume,stress,...scores],i) => {
        assert.equal(scores.length, families.length);
        assert(Number.isSafeInteger(at) && at%day===0 && close>0 && Number.isFinite(close));
        assert(Number.isFinite(scale) && scale>0 && Number.isSafeInteger(block) && block>=0);
        assert([trend,volume,stress,...scores].every(x=>Number.isFinite(x) && Math.abs(x)<=3));
        if (calendar) assert(listingSession(calendar,at-day));
        if (i) {
            const [prev, priorBlock] = tape[i-1];
            assert(prev<at && block>=priorBlock);
            if (block===priorBlock) assert.equal(at,maturityOne(calendar,prev), 'Unmarked calendar gap');
            else assert(calendar, 'Crypto gap');
        }
        return {at,block,close,scale,trend,stress,scores,x:[trend,volume,stress,...scores],
            ...entState(trend,volume,stress,scores,families)};
    });
}

function maturityOne(calendar,prev) {
    if (!calendar) return prev+day;
    let next = prev;
    while(!listingSession(calendar,next)) next+=day;
    return next+day;
}

// Do not use a label unless it is fully resolved within this prefix.
export function fitBoundary(rows,families,seed) {
    const training = rows.filter((r,i)=>r.block===rows[i+H]?.block);
    assert(training.length>=120, 'Insufficient resolved training history');
    return nullThreshold(training,families,seed,H);
}

function replaceProxy(rows,families,index,direct) {
    assert(index>=0 && families[index]==='crypto-use' && direct.length===rows.length);
    if (direct.some(x=>x===null)) return null;
    const alternative=rows.map((r,i)=>{
        assert(Number.isFinite(direct[i]) && Math.abs(direct[i])<=3);
        const scores=r.scores.slice();
        scores[index]=direct[i];
        return {...r,scores,x:[...r.x.slice(0,3),...scores],...entState(r.trend,r.x[1],r.stress,scores,families)};
    });
    const cutoff=fitBoundary(alternative,families);
    return {price:challengers(alternative,families,cutoff).dynamics, cutoff, tau:alternative.at(-1).tau};
}

function challenge(rows,families,threshold) {
    const last=rows.at(-1);
    const groups=[...new Set(families)];
    const effects=[];
    for(const [i,group] of groups.entries()){
        for(const second of [null,...groups.slice(i+1)]){
            const scores=last.scores.map((x,j)=>families[j]===group||families[j]===second ? 0:x);
            const tau=entState(last.trend,last.x[1],last.stress,scores,families).tau;
            effects.push({groups:second?[group,second]:[group], delta:tau-last.tau,
                flips:(tau>=threshold)!==(last.tau>=threshold)});
        }
    }
    // A change of simulation seed changes the boundary, never the actual outcomes.
    const cutoffs=[1,2,3,4].map(seed=>fitBoundary(rows,families,seed));
    return {tested:effects.length, flips:effects.filter(x=>x.flips).length,
        largest:effects.sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta))[0],
        boundaryRange:[Math.min(...cutoffs),Math.max(...cutoffs)],
        seedFlips:cutoffs.filter(c=>(last.tau>=c)!==(last.tau>=threshold)).length};
}

const jobs={
    pathways:({segment,threshold,seed,at})=>transition(segment,threshold,{asOf:at,seed,horizon:H}),
    incentives:({segment,threshold})=>strategy(segment,threshold),
    counterexamples:({rows,families,threshold})=>challenge(rows,families,threshold),
    evidence:({rows,segment,at,families,index,direct})=>({
        spot:spotEvidence(segment,at),
        substitute:index<0?null:replaceProxy(rows,families,index,direct),
    }),
};

// Four persistent independent workers. Reject the entire origin on a failed or
// timed-out lane. Each call accepts only a dated prefix, never a future label.
if (workerData?.engine==='ent-v2') {
    parentPort.on('message',payload=>parentPort.postMessage(jobs[workerData.lane](payload)));
}

export function createLanes() {
    const workers=Object.keys(jobs).map(lane=>new Worker(new URL(import.meta.url),{
        workerData:{engine:'ent-v2',lane}
    }));
    let busy=false, failed=false;
    function request(worker,payload) {
        return new Promise((resolve,reject)=>{
            const finish=(error,result)=>{
                clearTimeout(timer);
                worker.off('message',ok).off('error',fail).off('exit',exited);
                if(error) reject(error);
                else resolve(result);
            };
            const ok=result=>finish(null,result), fail=error=>finish(error);
            const exited=()=>fail(new Error('Research worker exited'));
            const timer=setTimeout(()=>fail(new Error('Research worker deadline exceeded')),30000);
            worker.once('error',fail).once('exit',exited).once('message',ok);
            worker.postMessage(payload);
        });
    }
    return {
        async run(payload) {
            assert(!busy && !failed,'Workers require serialized origins and all lanes healthy');
            busy=true;
            try {return await Promise.all(workers.map(w=>request(w,payload)));}
            catch(e){failed=true;throw e;}
            finally{busy=false;}
        },
        close:()=>Promise.all(workers.map(w=>w.terminate()))
    };
}

// The control may reject promotion but never alters the ENT fit.
export async function forecast(lanes,rows,families,at,index=-1,direct=[]) {
    const last=rows.at(-1);
    assert.equal(last.at,at,'Prefix must end at forecast time');
    const segment=rows.slice(rows.findLastIndex(r=>r.block!==last.block)+1);
    assert(segment.length>=H+3,'Insufficient uninterrupted segment');
    const threshold=fitBoundary(rows,families);
    const seed=parseInt(hash(JSON.stringify([at,last.close,threshold])).slice(0,8),16);
    const [paths,game,challenge,inputs]=await lanes.run({segment,rows,at,threshold,families,seed,index,direct});
    assert.equal(paths.asOf,at);
    assert.equal(game.at,at);
    assert.equal(inputs.spot.throughAt,at);
    assert.equal(paths.above,game.aboveOrAtThreshold);
    assert.equal(game.regime, last.stress-last.trend>Math.log(7)?'unwind':
        last.stress-last.trend < -Math.log(7)?'wait':'ambiguous');
    assert(paths.nonOverlappingPaths>0 && paths.nonOverlappingPaths<=paths.distinctPaths);
    assert(paths.sensitivity.lower5>=paths.probability && paths.sensitivity.higher5<=paths.probability);
    assert(Math.abs(paths.probability-paths.resampledProbability)<0.04,'Monte Carlo diagnostic drift');
    const prices={...challengers(rows,families,threshold),analog:paths.medianClose};
    const disagreements=[];
    if (game.ambiguous) disagreements.push('payoff-dependent');
    if (challenge.flips || challenge.seedFlips) disagreements.push('unstable-side');
    if (index>=0 && !inputs.substitute) disagreements.push('missing-direct-history');
    if (inputs.substitute && Math.sign(inputs.substitute.price-last.close)!==Math.sign(prices.dynamics-last.close))
        disagreements.push('direction-changes-with-source');
    if (Math.sign(prices.analog-last.close)!==Math.sign(prices.dynamics-last.close))
        disagreements.push('analog-direction-disagrees');
    return {prices,threshold,paths,game,challenge,inputs,disagreements};
}

