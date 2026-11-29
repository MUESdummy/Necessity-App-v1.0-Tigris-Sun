import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { readSharedFeed, readSharedFeedGroup } from '../lib/server/feed-cache.ts';

function cache() {
    const sql=new DatabaseSync(':memory:');
    sql.exec('CREATE TABLE feed_cache(key TEXT PRIMARY KEY,payload TEXT,fetched_at INTEGER NOT NULL,lease_until INTEGER NOT NULL)');
    let calls=0;
    const statement=(text,params=[])=>({
        bind:(...values)=>statement(text,values),
        first:async()=>{calls++;return sql.prepare(text).get(...params)??null;},
        all:async()=>{calls++;return {results:sql.prepare(text).all(...params)};},
        run:async()=>{calls++;return sql.prepare(text).run(...params);},
        apply:()=>sql.prepare(text).run(...params),
    });
    return {sql,calls:()=>calls,db:{prepare:statement,batch:async writes=>{
        calls++;sql.exec('BEGIN');
        try{const result=writes.map(w=>w.apply());sql.exec('COMMIT');return result;}
        catch(e){sql.exec('ROLLBACK');throw e;}
    }}};
}

test('a cold indicator wave fits in two binding calls and shares its results with ordinary cache readers',async()=>{
    const {sql,db,calls}=cache();
    const keys=['oil','rates','dollar','claims','survey'];
    const fetcher=async key=>({series:key});
    try{
        assert.deepEqual(await readSharedFeedGroup(db,keys,60000,fetcher),keys.map(series=>({series})));
        assert.equal(calls(),2);
        assert.deepEqual(await readSharedFeedGroup(db,keys,60000,()=>assert.fail('Unexpected warm fetch')),keys.map(series=>({series})));
        assert.equal(calls(),4);
        assert.deepEqual(await readSharedFeed(db,'rates',60000,()=>assert.fail('Duplicate fetch')),{series:'rates'});
    }finally{sql.close();}
});

test('concurrent indicator waves keep input order, stale fallback and individual failure cooldowns',async()=>{
    const {sql,db}=cache(), started=Promise.withResolvers(), finish=Promise.withResolvers();
    sql.prepare('INSERT INTO feed_cache VALUES (?, ?, 0, 0)').run('stale','7');
    const calls=[];
    const fetcher=async key=>{
        calls.push(key);
        if(key==='live'){started.resolve();await finish.promise;return 11;}
        throw Error('Upstream unavailable');
    };
    try{
        const one=readSharedFeedGroup(db,['live','stale','missing'],60_000,fetcher);
        await started.promise;
        const two=readSharedFeedGroup(db,['stale','missing','live'],60_000,fetcher);
        finish.resolve();
        assert.deepEqual(await one,[11,7,null]);
        assert.deepEqual(await two,[7,null,11]);
        assert.deepEqual(calls.sort(),['live','missing','stale']);
        assert.equal(await readSharedFeed(db,'missing',60_000,()=>assert.fail('Retried during cooldown')),null);
    }finally{sql.close();}
});

test('cancelling a grouped refresh releases unfilled keys for another request',async()=>{
    const {sql,db}=cache(), controller=new AbortController();
    try{
        await assert.rejects(readSharedFeedGroup(db,['first','second'],60_000,async()=>{
            controller.abort(Error('Collector timed out'));
            throw controller.signal.reason;
        },controller.signal),/Collector timed out/);
        assert.deepEqual(sql.prepare('SELECT lease_until FROM feed_cache').all().map(r=>r.lease_until),[0,0]);
        assert.deepEqual(await readSharedFeedGroup(db,['first','second'],60_000,async key=>key),['first','second']);
    }finally{sql.close();}
});

test('200 cold readers share one verified public payload across database leases',async()=>{
    const {sql,db}=cache();
    let fetches=0;
    const fetcher=async()=>{
        fetches++;
        await new Promise(resolve=>setTimeout(resolve,30));
        return {source:'verified test feed',cutoff:1770000000};
    };
    try{
        const values=await Promise.all(Array.from({length:200},()=>readSharedFeed(db,'indicators',60000,fetcher)));
        assert.equal(fetches,1);
        assert.ok(values.every(v=>v.cutoff===1770000000));
        assert.equal(sql.prepare('SELECT lease_until FROM feed_cache').get().lease_until,0);
    }finally{sql.close();}
});

test('a waiting request can cancel independently of the request fetching the source',async()=>{
    const {sql,db}=cache();
    const producer=Promise.withResolvers(), started=Promise.withResolvers();
    const controller=new AbortController();
    try{
        const first=readSharedFeed(db,'prices',60000,()=>{started.resolve();return producer.promise;});
        await started.promise;
        const second=readSharedFeed(db,'prices',60000,async()=>assert.fail('Duplicate source work'),controller.signal);
        setTimeout(()=>controller.abort(Error('Visitor left')),15);
        await assert.rejects(second,/Visitor left/);
        producer.resolve({price:22});
        assert.deepEqual(await first,{price:22});
    }finally{sql.close();}
});

test('aborted producers relinquish leases and genuine provider failures keep the cool-down',async()=>{
    const {sql,db}=cache();
    const owner=new AbortController();
    try{
        await assert.rejects(readSharedFeed(db,'news',60000,async()=>{
            owner.abort(Error('Requester timed out'));throw owner.signal.reason;
        },owner.signal),/Requester timed out/);
        assert.deepEqual(await readSharedFeed(db,'news',60000,async()=>['article']),['article']);
        assert.equal(await readSharedFeed(db,'slow',60000,async()=>{throw Error('Unavailable');}),null);
        assert.equal(await readSharedFeed(db,'slow',60000,async()=>assert.fail('Retried while throttled')),null);
        sql.prepare('UPDATE feed_cache SET lease_until=0 WHERE key=?').run('slow');
        assert.equal(await readSharedFeed(db,'slow',60000,async()=>17),17);
        sql.prepare('UPDATE feed_cache SET fetched_at=5 WHERE key=?').run('slow');
        assert.equal(await readSharedFeed(db,'slow',60000,async()=>{throw Error('Unavailable');}),17);
        assert.equal(sql.prepare('SELECT fetched_at FROM feed_cache WHERE key=?').get('slow').fetched_at,5);
    }finally{sql.close();}
});

test('a competing refresh published between the initial read and lease attempt wins',async()=>{
    const {sql,db}=cache();
    let raced=false;
    const connection={prepare(query){
        if(!query.startsWith('SELECT'))return db.prepare(query);
        return {bind(...args){
            const read=db.prepare(query).bind(...args);
            return {async first(){
                const row=await read.first();
                if(!raced){
                    raced=true;
                    sql.prepare('INSERT INTO feed_cache VALUES (?,?,?,0)').run('rates',JSON.stringify(11),Date.now());
                }
                return row;
            }};
        }};
    }};
    try{
        let fetches=0;
        const result=await readSharedFeed(connection,'rates',60000,async()=>{fetches++;return 99;});
        assert.equal(fetches,0);
        assert.equal(result,11);
    }finally{sql.close();}
});
