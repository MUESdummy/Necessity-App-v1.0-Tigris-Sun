import test from 'node:test';
import assert from 'node:assert/strict';
import {regionalContext} from '../lib/server/gpr-context.ts';
import publication from '../lib/server/shipping-wdi-publication.json' with {type:'json'};

const now=new Date(publication.checked+'T12:00:00Z');
const signal=new AbortController().signal;

test('a timed-out publisher serves each route’s actual latest published CPI and trade reading',async t=>{
    t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:503}));
    for(const code of ['EGY','MYS','PAN','ZAF']){
        const result=await regionalContext(code,now,signal);
        for(const [i,series] of Object.values(publication.series).entries()){
            const year=Math.max(...series.values[code].map(row=>row[0]));
            assert.deepEqual([result[i].year,result[i].value],series.values[code].find(row=>row[0]===year));
            assert.equal(result[i].url,series.url);
            assert.equal(result[i].archivedRelease,series.released);
        }
    }
    const expired=new Date(+now+121*86400_000);
    assert.ok((await regionalContext('MYS',expired,signal)).every(r=>r.value===null));
    assert.ok((await regionalContext('MYS',now,AbortSignal.abort())).every(r=>r.value===null));
});
test('a complete live release with withdrawn observations wins over previously recorded values',async t=>{
    const year=now.getUTCFullYear()-1;
    t.mock.method(globalThis,'fetch',async url=>{
        const id=new URL(url).pathname.split('/').at(-1);
        return Response.json([{sourceid:'2',pages:1,page:1,total:1,lastupdated:publication.checked},
            [{countryiso3code:'MYS',indicator:{id},date:String(year),value:null,obs_status:''}]]);
    });
    const result=await regionalContext('MYS',now,signal);
    assert.ok(result.every(r=>r.value===null&&!r.archivedRelease));
});
