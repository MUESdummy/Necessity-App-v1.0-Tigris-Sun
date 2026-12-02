// Optional public GET capture for reproducible editions. Live scheduled refreshes use the usual providers.
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export function validationInputs(directory, mode, now=Date.now()) {
    if(!['collect','replay'].includes(mode))throw Error('Choose collect or replay for public validation inputs.');
    let invalidInput;
    const fail=message=>{invalidInput=new Error(message);throw invalidInput;};
    const results=new Map(),inflight=new Map(),upstream=globalThis.fetch.bind(globalThis);
    const today=new Date(now).toISOString().slice(0,10);
    mkdirSync(directory,{recursive:true});
    async function load(url,input,options) {
        const key=sha(url.href),path=join(directory,key);
        let meta,bytes;
        if(existsSync(path+'.json')){
            meta=JSON.parse(readFileSync(path+'.json','utf8'));bytes=readFileSync(path);
            if(meta.url!==url.href||sha(bytes)!==meta.sha256||!Number.isSafeInteger(meta.capturedAt)||
                new Date(meta.capturedAt).toISOString().slice(0,10)!==today||meta.capturedAt>Date.now())
                fail('Invalid or differently dated public validation input.');
        }
        if(mode==='collect'&&(!meta||meta.status<200||meta.status>=300)){
            let response;
            try{response=await upstream(input,options);bytes=Buffer.from(await response.arrayBuffer());}
            catch{bytes=Buffer.alloc(0);}
            meta={url:url.href,status:response?.status??503,type:response?.headers.get('content-type')??'text/plain',
                capturedAt:Date.now(),sha256:sha(bytes)};
            writeFileSync(path,bytes);writeFileSync(path+'.json',JSON.stringify(meta));
        }
        if(!meta)fail('Public response absent from sealed recording.');
        results.set(key,meta);
        return {meta,bytes};
    }
    globalThis.fetch=async(input,options={})=>{
        const url=new URL(input instanceof Request?input.url:input);
        const method=options.method??(input instanceof Request?input.method:'GET');
        if(method!=='GET'||url.protocol!=='https:'||url.username||url.password||url.searchParams.has('apikey')||
           new Headers(options.headers??(input instanceof Request?input.headers:undefined)).has('authorization'))
            throw Error('Expected a public source GET.');
        const key=url.href;
        const active=inflight.get(key)??load(url,input,options);
        inflight.set(key,active);
        let data;
        try{data=await active;}finally{if(active===inflight.get(key))inflight.delete(key);}
        return new Response([204,205,304].includes(data.meta.status)?null:data.bytes,
            {status:data.meta.status,headers:{'content-type':data.meta.type??'application/octet-stream'}});
    };
    return ()=>{
        if(invalidInput)throw invalidInput;
        if(!results.size)throw Error('No recorded public source was used.');
        const records=[...results].sort(([a],[b])=>a.localeCompare(b)).map(([key,r])=>[key,r.status,r.sha256,r.capturedAt]);
        const times=records.map(row=>row[3]);
        return {publicGETs:records.length,sourceManifestSha256:sha(JSON.stringify(records)),
            firstRetrievedAt:new Date(Math.min(...times)).toISOString(),lastRetrievedAt:new Date(Math.max(...times)).toISOString(),
            method:'Same-day provider responses with verified SHA-256 digests. Forecast starts share the source panel available at retrieval.'};
    };
}
