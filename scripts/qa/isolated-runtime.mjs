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
        if (name.startsWith('.') && !extname(name) && caller.parentURL?.startsWith('file:')) {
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
Date.now = () => realNow() + (context.getStore()?.offset ?? 0);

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
        // The email transport ends here. Only the simulated visitor can see their own code.
        const visitor=context.getStore()?.visitor;
        if(url.href==='https://api.resend.com/emails' && method==='POST') {
            assert.ok(visitor && context.getStore()?.mail);
            const message=JSON.parse(options.body);
            assert.equal(message.subject,'Your Necessity sign-in code');
            assert.deepEqual(message.to,[visitor.email]);
            assert.ok(visitor.email.endsWith('@example.invalid'));
            const code=/Enter ([A-Z2-9]{5}) in the same browser/.exec(message.text)?.[1];
            assert.ok(code);visitor.inbox=code;
            const link=new URL(message.text.split('\n').find(line=>line.startsWith('https://')));
            assert.equal(link.origin,context.getStore().headers.get('origin'));
            assert.equal(link.pathname,'/sign-in');assert.equal(link.search,'');
            assert.match(link.hash,/^#confirm=[a-f0-9]{64}$/);
            visitor.confirmationLink=link;
            return Response.json({id:crypto.randomUUID()});
        }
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
        stats(){return {observedUrls:observed.size,attemptsOutsideRecording:blockedNetwork};},
    };
}
export function noticeCount() { return db.prepare('SELECT count(*) n FROM demo_mail').get().n; }
