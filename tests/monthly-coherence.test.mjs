import test from 'node:test';
import assert from 'node:assert/strict';
import {monthlyCoherence,monthlyMemoryStep,monthlyNullThreshold} from '../lib/core/monthly-coherence.ts';
function familyBalance(groups,stress){
    const avg=groups.reduce((a,b)=>a+b)/groups.length;
    const sd=Math.sqrt(groups.reduce((a,b)=>a+(b-avg)**2,0)/groups.length);
    const support=.2+groups.reduce((a,b)=>a+Math.max(b,0),0)/(3*groups.length);
    const disruption=.2+groups.reduce((a,b)=>a+Math.max(-b,0),0)/(3*groups.length)+sd/12+stress/12;
    return {tau:support/(disruption+.05)};
}

const l=['Target','Industrial demand','Energy costs'];
const wave=Array.from({length:150},(_,i)=>{
    const z=2.3*Math.sin(i*.28);
    return {families:[z,z,z],stress:Math.abs(z)};
});

test('The null samples separate family blocks and excludes held-out and future observations',()=>{
    const critical=monthlyNullThreshold(wave,0,119);
    assert.ok(critical>1);
    assert.equal(critical,monthlyNullThreshold(wave.slice(0,120),0,119));
    const maxima=wave.slice(0,120).map(r=>familyBalance(r.families,r.stress).tau);
    assert.ok(critical<Math.max(...maxima));
    const changed=wave.map((r,i)=>i<=119?r:{families:[-3,-3,-3],stress:3});
    const a=monthlyCoherence(wave,l,122,0,119),b=monthlyCoherence(changed,l,122,0,119);
    assert.equal(b.receipt.threshold,a.receipt.threshold);
    assert.notEqual(b.receipt.tau,a.receipt.tau);
    assert.deepEqual([...b.features].slice(0,120),[...a.features].slice(0,120));
});

test('Signed memory decays by half over three neutral months and depends on the path to the same endpoint',()=>{
    let memory=1;
    for(let i=0;i<3;i++)memory=monthlyMemoryStep(memory,1.2,1.2);
    assert.ok(Math.abs(memory-.5)<1e-12);
    assert.ok(monthlyMemoryStep(0,.5,1)<0 && monthlyMemoryStep(0,2,1)>0);
    const a=monthlyCoherence(wave,l,124,0,119);
    const shock=wave.map((r,i)=>i>119&&i<124?{families:[3,3,3],stress:0}:r);
    const b=monthlyCoherence(shock,l,124,0,119);
    assert.equal(a.receipt.tau,b.receipt.tau);assert.notEqual(a.receipt.persistence,b.receipt.persistence);
});

test('A neutralized family leaves other observations untouched and its resulting ratio is reproducible',()=>{
    const r=monthlyCoherence(wave,l,125,0,119).receipt;
    const j=l.indexOf(r.neutralizedFamily.label),g=wave[125].families.slice();g[j]=0;
    const expected=familyBalance(g,j===0?0:wave[125].stress);
    assert.ok(Math.abs(expected.tau-r.neutralizedFamily.tau)<1e-12);
    assert.ok(Math.abs(expected.tau-r.tau-r.neutralizedFamily.change)<1e-12);
    assert.equal(r.margin,r.tau-r.threshold);
});
