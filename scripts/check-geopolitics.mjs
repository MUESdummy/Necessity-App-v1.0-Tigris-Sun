/** Rebuild the per-region retrospective scores from the publisher's monthly release. */
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {estimateGpr,GPR_FILE,gprMonthlyData,gprMonthKey,gprRegions} from '../lib/core/geopolitics.ts';
const issue=new Date();
const input=process.argv[2];
const bytes=input?await readFile(input):await fetch(GPR_FILE,{signal:AbortSignal.timeout(25000)}).then(r=>{
    if(!r.ok)throw new Error('Monthly publisher unavailable');
    return r.arrayBuffer().then(a=>new Uint8Array(a));
});
const scores={};
for(const region of Object.keys(gprRegions)){
    const rows=gprMonthlyData(bytes,region,gprMonthKey(issue));
    const result=estimateGpr(rows,region,issue);
    scores[region]={hits:result.coverage,n:result.cases,end:result.lastTest};
}
const previousMonth=new Date(Date.UTC(issue.getUTCFullYear(),issue.getUTCMonth()-1,1)).toISOString().slice(0,7);
if(scores.GLOBAL.end!==previousMonth)throw new Error('Do not archive an incomplete or stale release.');
const publication={publisher:'Dario Caldara and Matteo Iacoviello',url:GPR_FILE,retrievedOn:issue.toISOString().slice(0,10),
    through:previousMonth,sha256:createHash('sha256').update(bytes).digest('hex'),encoding:'gzip+base64',bytes:bytes.length,data:gzipSync(bytes,{level:9}).toString('base64')};
await writeFile(new URL('../lib/server/gpr-publication.json',import.meta.url),JSON.stringify(publication)+'\n');
await writeFile(new URL('../lib/core/gpr-scores.json',import.meta.url),JSON.stringify(scores,null,2)+'\n');
console.log(Object.keys(scores).length+' geopolitical targets measured');
