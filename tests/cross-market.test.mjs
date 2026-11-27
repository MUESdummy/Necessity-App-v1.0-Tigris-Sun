import test from 'node:test';
import assert from 'node:assert/strict';
import { alignLens, EU_SURVEY, CROSS_MARKET_LENSES } from '../lib/core/forecast-evidence.ts';
import { gprPoints } from '../lib/core/gpr.ts';
import { surveyPoints } from '../lib/core/eu-survey.ts';
import { DAY } from '../lib/core/trial.ts';

// Minimal binary schema with the index in a non-first column. Contains no provider values.
function stata() {
  const n=731,k=3, byte=(len,v,fn)=>{const b=Buffer.alloc(len);b[fn](v);return b;};
  const header=Buffer.concat([Buffer.from('<stata_dta><header><release>118</release><byteorder>LSF</byteorder><K>'),byte(2,k,'writeUInt16LE'),Buffer.from('</K><N>'),byte(8,BigInt(n),'writeBigUInt64LE'),Buffer.from('</N></header>')]);
  const map=Buffer.alloc(14*8),parts=[header,Buffer.from('<map>'),map,Buffer.from('</map>')], section=(i,name,b)=>{
    map.writeBigUInt64LE(BigInt(parts.reduce((n,p)=>n+p.length,0)),8*i);
    parts.push(Buffer.from('<'+name+'>'),b,Buffer.from('</'+name+'>'));
  };
  section(2,'variable_types',Buffer.concat([byte(2,8,'writeUInt16LE'),byte(2,65529,'writeUInt16LE'),byte(2,65527,'writeUInt16LE')]));
  const names=Buffer.alloc(129*k);['DAY','N10D','GPRD'].forEach((v,i)=>names.write(v,i*129));section(3,'varnames',names);
  const data=Buffer.alloc(n*14);
  for(let i=0;i<n;i++){data.write(new Date(Date.UTC(2023,0,1)+i*DAY).toISOString().slice(0,10).replaceAll('-',''),i*14);data.writeFloatLE(i+.25,i*14+10);}
  section(9,'data',data);return Buffer.concat(parts);
}
test('Stata GPR identity, end-exclusive extraction, and fail-closed truncation',()=>{
  const b=stata(),start=Date.UTC(2023,0,5);
  assert.deepEqual(gprPoints(b,start,start+2*DAY),[{at:start,value:4.25},{at:start+DAY,value:5.25}]);
  const bad=Buffer.from(b);bad.write('XXXX',bad.indexOf('GPRD'));assert.throws(()=>gprPoints(bad,start,start+2*DAY));
  assert.throws(()=>gprPoints(b.subarray(0,800),start,start+2*DAY));
});
test('EU survey checks identity and scales against distinct preceding monthly releases',()=>{
  const index=(v)=>({category:{index:{[v]:0}}});
  const periods=Object.fromEntries(Array.from({length:30},(_,i)=>[new Date(Date.UTC(2023,i,2)).toISOString().slice(0,7),i]));
  const raw={class:'dataset',source:'ESTAT',id:['freq','indic','s_adj','unit','geo','time'],size:[1,1,1,1,1,30],dimension:{freq:index('M'),indic:index('BS-CSMCI'),s_adj:index('SA'),unit:index('BAL'),geo:index('EU27_2020'),time:{category:{index:periods}}},value:Array.from({length:30},(_,i)=>i-25)};
  const p=surveyPoints(raw), t=p[24].at+EU_SURVEY.lag*DAY;
  const sample=(data)=>alignLens({points:data,lens:EU_SURVEY},[t-DAY,t,t+DAY]);
  const a=sample(p);
  assert.equal(a.scores[0],null);assert.ok(a.scores[1]>1.5);assert.equal(a.scores[1],a.scores[2]);
  assert.equal(a.aligned[1].at,Date.UTC(2025,0,31));
  assert.deepEqual(sample(p.map((q,i)=>i>24?{...q,value:90}:q)).scores,a.scores);
  assert.throws(()=>surveyPoints({...raw,dimension:{...raw.dimension,geo:index('US')}}),/Different/);
  assert.equal(CROSS_MARKET_LENSES.length,5);
});
