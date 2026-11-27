import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { readSharedFeed } from '../lib/server/feed-cache.ts';

function cache() {
    const sql=new DatabaseSync(':memory:');
    sql.exec('CREATE TABLE feed_cache(key TEXT PRIMARY KEY,payload TEXT,fetched_at INTEGER NOT NULL,lease_until INTEGER NOT NULL)');
    const statement=(text,params=[])=>({
        bind:(...values)=>statement(text,values),
        first:async()=>sql.prepare(text).get(...params)??null,
        run:async()=>sql.prepare(text).run(...params),
    });
    return {sql,db:{prepare:statement}};
}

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
