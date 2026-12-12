// Separate prospective controls, proposed after exploring historical comparisons.
// Preserve the original batch. Match its symbol, venue, reference and target exactly.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { hash, expand, fitBoundary, date } from './engine.mjs';
import { evidenceAudit } from './evidence.mjs';
import { analogControls } from './analog-controls.mjs';
import { scoreForward } from './score-forward.mjs';

const original='e2faf95127fc03bc5296013b7c7e25bebf225c57f4c366b99cc3b1137e2accfb';
const methods=['allReturns','returnOnly','ratioReturn','spotReturn','withoutMemory'];
const select=fn=>Object.fromEntries(methods.map(key=>[key,fn(key)]));

export function freezeControls(panels,bytes) {
    assert.equal(hash(bytes),original);
    const {forecasts}=JSON.parse(bytes);
    const controls=forecasts.map(f=>{
        const {symbol,venue,currency,asOf,target}=f;
        const {receipt,rows:tape}=JSON.parse(readFileSync(join(panels,symbol+'.json')));
        assert.equal(hash(JSON.stringify(tape)),f.panelHash);
        const audit=evidenceAudit(receipt,Date.parse(asOf));
        assert.equal(hash(JSON.stringify(audit.sources)),f.inputsHash);
        assert.equal(audit.instrument,symbol);
        const families=receipt.sources.map(s=>s.family);
        const rows=expand(tape,families,symbol);
        const segment=rows.slice(rows.findLastIndex(r=>r.block!==rows.at(-1).block)+1);
        const boundary=fitBoundary(rows,families);
        assert.equal(boundary,f.threshold);
        assert.equal(date(rows.at(-1).at),asOf);
        const {prices}=analogControls(segment,boundary,Date.parse(asOf));
        assert.equal(prices.analog,f.prices.analog);
        assert.equal(prices.noChange,f.prices.noChange);
        return {symbol,venue,currency,asOf,target,prices:select(k=>prices[k])};
    });
    return {original,scope:'Exploratory controls frozen separately after inspection of historical results.',controls};
}

export async function scoreControls(bytes,extra,pin,input,now=Date.now()) {
    const scored=await scoreForward(bytes,original,input,now);
    assert.equal(hash(extra),pin);
    const data=JSON.parse(extra);
    assert.equal(data.original,original);
    const {forecasts}=JSON.parse(bytes);
    assert.equal(data.controls.length,forecasts.length);
    for (const [i,c] of data.controls.entries()) {
        for(const key of ['symbol','venue','currency','asOf','target']) assert.equal(c[key],forecasts[i][key]);
        for(const k of methods) assert(Number.isFinite(c.prices[k]) && c.prices[k]>0);
    }
    if(!scored.complete) return {complete:false,pending:scored.pending};
    const errors=scored.results.map((r,i)=>select(k=>{
        assert.equal(data.controls[i].symbol,r.symbol);
        const error=Math.abs(data.controls[i].prices[k]-r.close)/r.close;
        assert(Number.isFinite(error));
        return error*100;
    }));
    return {complete:true,original,extra:pin,additionalMapePercent:select(k=>
        errors.reduce((sum,row)=>sum+row[k],0)/errors.length)};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
    const [command,file,a,b,c]=process.argv.slice(2);
    assert(command==='freeze'||command==='score');
    const bytes=readFileSync(file);
    const result=command==='freeze'?freezeControls(a,bytes):
        await scoreControls(bytes,readFileSync(a),b,JSON.parse(readFileSync(c)));
    console.log(JSON.stringify(result,null,2));
}
