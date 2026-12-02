// Platform bindings for local route simulation. The database is created in memory
// and contains only records created by this run. No mail provider is contacted.
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { extname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const context = new AsyncLocalStorage();
const root = fileURLToPath(new URL('../../', import.meta.url));
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const file of readdirSync(root + 'drizzle').filter(s=>s.endsWith('.sql')).sort()) {
    db.exec(readFileSync(root + 'drizzle/' + file, 'utf8'));
}
function prepare(sql, args=[]) {
    const query = db.prepare(sql);
    return {
        bind: (...values) => prepare(sql, values),
        first: () => query.get(...args) ?? null,
        all: () => ({results:query.all(...args)}),
        run: () => query.columns().length
            ? {results:query.all(...args),meta:{changes:0}}
            : {results:[],meta:query.run(...args)},
    };
}
const environment = {
    EMAIL_PRIVACY_KEY: createHash('sha256').update('isolated-test-only').digest('hex'),
    DB: {prepare, batch(statements) {
        db.exec('BEGIN');
        try {
            const changes = statements.map(statement=>statement.run());
            db.exec('COMMIT');
            return changes;
        } catch(error) { db.exec('ROLLBACK'); throw error; }
    }},
    get MAIL_FROM() { return context.getStore()?.mail ? 'simulation@example.invalid' : undefined; },
    get RESEND_API_KEY() { return context.getStore()?.mail ? 'local-simulation' : undefined; },
};
globalThis.__necessitySimulation = {environment, headers:()=>context.getStore()?.headers ?? new Headers()};
const virtual = source => ({url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true});
registerHooks({
    resolve(name, caller, next) {
        if (name === 'cloudflare:workers') return virtual('export const env=globalThis.__necessitySimulation.environment;');
        if (name === 'next/headers') return virtual('export const headers=async()=>globalThis.__necessitySimulation.headers();');
        if (name.startsWith('@/')) {
            const json=name.endsWith('.json');
            return {url:pathToFileURL(root+name.slice(2)+(json?'':'.ts')).href,shortCircuit:true,
                ...(json?{importAttributes:{type:'json'}}:{})};
        }
        if (name.startsWith('.') && !extname(name) && caller.parentURL?.startsWith(pathToFileURL(root).href) && !caller.parentURL.includes('/node_modules/')) {
            return {url:new URL(name+'.ts',caller.parentURL).href,shortCircuit:true};
        }
        return next(name,caller);
    },
    load(url,caller,next) {
        if(url.endsWith('/lib/server/http.ts')) {
            return {format:'module',source:stripTypeScriptTypes(readFileSync(fileURLToPath(url),'utf8'),{mode:'transform'}),shortCircuit:true};
        }
        return next(url,caller);
    },
});
const realNow = Date.now.bind(Date);
Date.now = () => context.getStore()?.now ?? (realNow() + (context.getStore()?.offset ?? 0));

const origin='https://simulation.invalid';
export const browser = (id,email='visitor-'+id+'@example.invalid') => ({id,email,jar:new Map(),persistent:new Set()});
export async function requestRoute(routes,visitor,path,{body,mail=false,mailTo=visitor.email,offline=false,offset=0,now,ip}={}) {
    const method=body===undefined?'GET':'POST';
    const headers=new Headers({'Content-Type':'application/json',Origin:origin,Cookie:[...visitor.jar].map(e=>e.join('=')).join('; ')});
    if(ip)headers.set('CF-Connecting-IP',ip);
    const request=new Request(origin+'/api/'+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
    const route=routes[path.split('?')[0]];
    const response=await context.run({visitor,headers,mail,mailTo,offline,offset,now},()=>route[method](request));
    for(const cookie of response.headers.getSetCookie()){
        assert.ok(cookie.includes('HttpOnly')&&cookie.includes('Secure'));
        const pair=cookie.split(';')[0],sep=pair.indexOf('=');
        const name=pair.slice(0,sep);
        if(cookie.includes('Max-Age=0')){visitor.jar.delete(name);visitor.persistent.delete(name);}
        else {
            visitor.jar.set(name,pair.slice(sep+1));
            if(cookie.includes('Max-Age='))visitor.persistent.add(name);else visitor.persistent.delete(name);
        }
    }
    return {status:response.status,data:await response.json()};
}

// Intercept the provider call before any network transport. Only synthetic recipients
// are accepted; a mailbox belongs to the request context and supports account switches.
export function captureMail(input,options={}) {
    const url=new URL(input instanceof Request?input.url:input);
    if(url.href!=='https://api.resend.com/emails')return null;
    const {visitor,mail,mailTo,headers}=context.getStore()??{};
    assert.ok(visitor && mail);
    assert.equal(options.method,'POST');
    const message=JSON.parse(options.body);
    assert.deepEqual(message.to,[mailTo]);
    assert.ok(mailTo.endsWith('@example.invalid'));
    const deleting=message.subject==='Confirm deletion of your Necessity wallet';
    if(!deleting)assert.equal(message.subject,'Your Necessity sign-in link');
    const links=message.text.split(/\s+/).filter(word=>word.startsWith('https://'));
    assert.equal(links.length,1);
    const link=new URL(links[0]);
    assert.equal(link.origin,headers.get('origin'));
    assert.equal(link.pathname,deleting?'/delete-account':'/sign-in');
    assert.match(link.hash,/^#confirm=[a-f0-9]{64}$/);
    assert.ok(message.html.includes('href="'+link.href.replaceAll('&','&amp;')+'"'));
    assert.doesNotMatch(message.text,/six-digit|five-character|sign-in code|deletion code/i);
    visitor[deleting?'deletionLink':'confirmationLink']=link;
    return Response.json({id:crypto.randomUUID()});
}


// Capture only public GET responses needed for a small preflight. Simulated
// users can subsequently read these observations or trigger an explicit outage.
export function publicReplay(folder) {
    const rawFetch = globalThis.fetch.bind(globalThis);
    const observed = new Set();
    let readingOnly = false;
    let blockedNetwork = 0;
    const originals = new Map();
    mkdirSync(folder,{recursive:true});
    globalThis.fetch = async (input, options={}) => {
        const url = new URL(input instanceof Request ? input.url : input);
        const method = options.method ?? (input instanceof Request ? input.method : 'GET');
        const message=captureMail(input,options);
        if(message)return message;
        assert.equal(method,'GET');
        assert.equal(url.protocol,'https:');
        assert.ok(!url.username && !url.password && !url.hostname.endsWith('.chatgpt.site'));
        assert.ok(!new Headers(options.headers).has('authorization'));
        assert.ok(!url.searchParams.has('apikey'));
        if(context.getStore()?.offline) throw new Error('Offline simulation');
        const key = createHash('sha256').update(url.href).digest('hex');
        const path = join(folder,key);
        if (!readingOnly) originals.set(path, {url,headers:options.headers});
        if (!existsSync(path+'.json')) {
            if (readingOnly) { blockedNetwork++; throw new Error('Unrecorded external request'); }
            let data, meta;
            try {
                const response = await rawFetch(input,options);
                data = Buffer.from(await response.arrayBuffer());
                meta = {url:url.href,status:response.status,type:response.headers.get('content-type')};
            } catch { data=Buffer.alloc(0); meta={url:url.href,status:503,type:'text/plain'}; }
            writeFileSync(path,data);
            writeFileSync(path+'.json',JSON.stringify({...meta,sha256:createHash('sha256').update(data).digest('hex')}));
        }
        const meta=JSON.parse(readFileSync(path+'.json','utf8')), data=readFileSync(path);
        assert.equal(meta.url,url.href);
        assert.equal(createHash('sha256').update(data).digest('hex'),meta.sha256);
        observed.add(key);
        return new Response([204,205,304].includes(meta.status)?null:data,{status:meta.status,headers:{'content-type':meta.type??'application/octet-stream'}});
    };
    return {
        seal(){readingOnly=true;},
        async retryUnavailable() {
            assert.equal(readingOnly,false);
            let recovered=0;
            for(const [path,request] of originals) {
                const meta=JSON.parse(readFileSync(path+'.json','utf8'));
                if(meta.status<400)continue;
                try {
                    const response=await rawFetch(request.url,{headers:request.headers,signal:AbortSignal.timeout(12000)});
                    if(!response.ok)continue;
                    const data=Buffer.from(await response.arrayBuffer());
                    writeFileSync(path,data);
                    writeFileSync(path+'.json',JSON.stringify({url:request.url.href,status:response.status,
                        type:response.headers.get('content-type'),sha256:createHash('sha256').update(data).digest('hex')}));
                    recovered++;
                } catch { /* A source can remain unavailable after a second attempt. */ }
            }
            if(recovered)db.exec('DELETE FROM feed_cache');
            return recovered;
        },
        publicSourceManifest(){
            const responses=[...observed].sort().map(key=>{
                const {url,status,sha256}=JSON.parse(readFileSync(join(folder,key+'.json'),'utf8'));
                return [url,status,sha256];
            });
            return {publicGETs:responses.length,sha256:createHash('sha256').update(JSON.stringify(responses)).digest('hex')};
        },
        stats(){return {observedUrls:observed.size,attemptsOutsideRecording:blockedNetwork};},
    };
}
export function noticeCount() { return db.prepare('SELECT count(*) n FROM demo_mail').get().n; }
