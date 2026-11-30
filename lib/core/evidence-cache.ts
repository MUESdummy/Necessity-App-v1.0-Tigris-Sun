/** Stores only public, completed source snapshots. Concurrent waiters share the same bounded upstream read. */
export function evidenceCache<T>(limit:number,now:()=>number=Date.now){
    const saved=new Map<string,{until:number;value:T}>();
    const pending=new Map<string,Promise<T>>();
    return (key:string,ttl:number,read:()=>Promise<T>):Promise<T>=>{
        const cached=saved.get(key);
        if(cached&&cached.until>now())return Promise.resolve(cached.value);
        const active=pending.get(key);
        if(active)return active;
        if(pending.size>=limit)return Promise.reject(Error('Sources are busy.'));
        const result=Promise.resolve().then(read).then(value=>{
            if(!saved.has(key)&&saved.size>=limit)saved.delete(saved.keys().next().value!);
            saved.set(key,{until:now()+ttl,value});
            return value;
        }).finally(()=>{pending.delete(key);});
        pending.set(key,result);
        return result;
    };
}
