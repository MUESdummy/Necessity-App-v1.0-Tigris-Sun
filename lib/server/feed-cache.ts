type CachedFeed = {payload:string|null; fetched_at:number; lease_until:number};

const leaseMs = 45_000;
const failureMarker = -1;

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
            'INSERT INTO feed_cache (key,payload,fetched_at,lease_until) VALUES (?,NULL,0,?) ON CONFLICT(key) DO UPDATE SET lease_until=excluded.lease_until, fetched_at=CASE WHEN feed_cache.payload IS NULL THEN 0 ELSE feed_cache.fetched_at END WHERE feed_cache.lease_until<=? AND (feed_cache.payload IS NULL OR feed_cache.fetched_at<=?) RETURNING key'
        ).bind(key,lease,now,now-ttl).first();
        if(!acquired)continue;
        try{
            const result=await fetcher();
            await database.prepare('UPDATE feed_cache SET payload=?,fetched_at=?,lease_until=0 WHERE key=? AND lease_until=?')
                .bind(JSON.stringify(result),Date.now(),key,lease).run();
            return result;
        }catch{
            // An aborted caller can relinquish ownership without declaring a provider outage.
            const retry=signal?.aborted ? 0 : Date.now()+Math.min(ttl,30_000);
            await database.prepare('UPDATE feed_cache SET lease_until=?,fetched_at=CASE WHEN payload IS NULL THEN ? ELSE fetched_at END WHERE key=? AND lease_until=?')
                .bind(retry,failureMarker,key,lease).run();
            signal?.throwIfAborted();
            return cached?.payload ? JSON.parse(cached.payload) as T : null;
        }
    }
}
