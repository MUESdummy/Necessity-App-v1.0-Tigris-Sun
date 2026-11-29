type CachedFeed = {payload:string|null; fetched_at:number; lease_until:number};

const leaseMs = 45_000;
const failureMarker = -1;
const claimExpired = ' ON CONFLICT(key) DO UPDATE SET lease_until=excluded.lease_until, fetched_at=CASE WHEN feed_cache.payload IS NULL THEN 0 ELSE feed_cache.fetched_at END WHERE feed_cache.lease_until<=? AND (feed_cache.payload IS NULL OR feed_cache.fetched_at<=?)';
const publish = 'UPDATE feed_cache SET payload=?,fetched_at=?,lease_until=0 WHERE key=? AND lease_until=?';
const release = 'UPDATE feed_cache SET lease_until=?,fetched_at=CASE WHEN payload IS NULL THEN ? ELSE fetched_at END WHERE key=? AND lease_until=?';

function waitForRefresh(ms:number, signal?:AbortSignal) {
    signal?.throwIfAborted();
    return new Promise<void>((resolve,reject)=>{
        const done=()=>{signal?.removeEventListener('abort',abort);resolve();};
        const timer=setTimeout(done,ms);
        const abort=()=>{clearTimeout(timer);reject(signal?.reason);};
        signal?.addEventListener('abort',abort,{once:true});
    });
}

/** Leases and payloads are shared in D1. Each request waits with its own clock and cancellation. */
export async function readSharedFeed<T>(database:D1Database,key:string,ttl:number,fetcher:()=>Promise<T>,signal?:AbortSignal):Promise<T|null> {
    const until=Date.now()+(signal ? leaseMs : 12_000);
    const read=database.prepare('SELECT payload,fetched_at,lease_until FROM feed_cache WHERE key=?').bind(key);
    let delay=250;
    for(;;) {
        signal?.throwIfAborted();
        const cached=await read.first<CachedFeed>();
        const now=Date.now();
        if(cached?.payload && (now-cached.fetched_at<ttl || cached.lease_until>now))return JSON.parse(cached.payload) as T;
        if(now>=until)return cached?.payload ? JSON.parse(cached.payload) as T : null;
        if(cached && cached.lease_until>now){
            if(cached.fetched_at===failureMarker)return null;
            await waitForRefresh(Math.min(delay,cached.lease_until-now,until-now),signal);
            delay=Math.min(delay*2,2500);
            continue;
        }
        const lease=now+leaseMs;
        const acquired=await database.prepare(
            'INSERT INTO feed_cache (key,payload,fetched_at,lease_until) VALUES (?,NULL,0,?)'+claimExpired+' RETURNING key'
        ).bind(key,lease,now,now-ttl).first();
        if(!acquired)continue;
        try{
            const result=await fetcher();
            await database.prepare(publish)
                .bind(JSON.stringify(result),Date.now(),key,lease).run();
            return result;
        }catch{
            // An aborted caller can relinquish ownership without declaring a provider outage.
            const retry=signal?.aborted ? 0 : Date.now()+Math.min(ttl,30_000);
            await database.prepare(release)
                .bind(retry,failureMarker,key,lease).run();
            signal?.throwIfAborted();
            return cached?.payload ? JSON.parse(cached.payload) as T : null;
        }
    }
}

/** Collect a bounded, equal-TTL wave of independent financial indicators. Publish
 * owned results before waiting on a lease held by another request. */
export async function readSharedFeedGroup<T>(database:D1Database,keys:string[],ttl:number,fetcher:(key:string)=>Promise<T>,signal?:AbortSignal):Promise<(T|null)[]> {
    signal?.throwIfAborted();
    if(!keys.length)return [];
    const now=Date.now(),lease=now+leaseMs;
    const claim=database.prepare('INSERT INTO feed_cache (key,payload,fetched_at,lease_until) VALUES '+
        keys.map(()=>'(?,NULL,0,?)').join(',')+claimExpired+' RETURNING key,payload');
    const {results:owned}=await claim.bind(...keys.flatMap(key=>[key,lease]),now,now-ttl)
        .all<{key:string;payload:string|null}>();
    const ownedKeys=new Set(owned.map(row=>row.key));
    const others=keys.filter(key=>!ownedKeys.has(key));
    const values=new Map<string,T|null>();
    async function refreshOwned(){
        if(!owned.length)return;
        const writes=await Promise.all(owned.map(async ({key,payload})=>{
            try{
                signal?.throwIfAborted();
                const value=await fetcher(key);
                const write=database.prepare(publish).bind(JSON.stringify(value),Date.now(),key,lease);
                values.set(key,value);
                return write;
            }catch{
                values.set(key,payload?JSON.parse(payload) as T:null);
                const retry=signal?.aborted?0:Date.now()+Math.min(ttl,30_000);
                return database.prepare(release).bind(retry,failureMarker,key,lease);
            }
        }));
        await database.batch(writes);
    }
    async function readOthers(){
        if(!others.length)return;
        const {results}=await database.prepare('SELECT key,payload,fetched_at,lease_until FROM feed_cache WHERE key IN ('+others.map(()=>'?').join(',')+')')
            .bind(...others).all<CachedFeed & {key:string}>();
        const snapshots=new Map(results.map(row=>[row.key,row]));
        await Promise.all(others.map(async key=>{
            const row=snapshots.get(key),at=Date.now();
            if(row?.payload && (at-row.fetched_at<ttl || row.lease_until>at)){
                values.set(key,JSON.parse(row.payload) as T);
            }else if(row?.fetched_at===failureMarker && row.lease_until>at){
                values.set(key,null);
            }else{
                values.set(key,await readSharedFeed(database,key,ttl,()=>fetcher(key),signal));
            }
        }));
    }
    const [ownedWork,otherWork]=await Promise.allSettled([refreshOwned(),readOthers()]);
    signal?.throwIfAborted();
    if(ownedWork.status==='rejected')throw ownedWork.reason;
    if(otherWork.status==='rejected')throw otherWork.reason;
    return keys.map(key=>values.get(key)??null);
}
