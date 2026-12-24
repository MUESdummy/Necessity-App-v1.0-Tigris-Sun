import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const root = process.argv[3] ?? '.';
const moduleAt = name => import(pathToFileURL(resolve(root, 'scripts/ent-v2',name)));
const {expand,fitBoundary}=await moduleAt('engine.mjs');
const {analogControls}=await moduleAt('analog-controls.mjs');
const panels=JSON.parse(gunzipSync(readFileSync(resolve(process.argv[2],'inputs.json.gz')))).panels;
const [columns,...body]=readFileSync(new URL('predictions.csv',import.meta.url),'utf8').trim().split(/\r?\n/).map(row=>row.split(','));
assert.equal(body.length,18);
let checked=0;
for(const line of body){
  assert.equal(line.length,columns.length);
  const forecast=Object.fromEntries(columns.map((key,i)=>[key,line[i]]));
  const {receipt:r,rows:tape}=panels[forecast.symbol];
  const families=r.sources.map(s=>s.family);
  const rows=expand(tape,families,forecast.symbol);
  const boundary=fitBoundary(rows,families);
  assert.equal(boundary,r.state.threshold);
  const {prices}=analogControls(rows,boundary,r.referenceAt);
  for(const name of ['allReturns','returnOnly','ratioReturn','spotReturn','withoutMemory','analog']){
    assert.ok(Math.abs(Number(forecast[name])/prices[name]-1)<=1e-10,forecast.symbol+' '+name+' '+forecast[name]+' '+prices[name]);
    checked++;
  }
}
console.log('Reference implementation matched 18 boundaries and '+checked+' forecasts.');
