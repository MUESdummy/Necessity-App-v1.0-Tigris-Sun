// Use a fresh, narrowly scoped workload identity on each call. No credential is persisted.
import {setTimeout as sleep} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
const endpoint='https://enecessity.io/api/demo/dispatch-notices';
async function dispatch(checkOnly){
    const identityUrl=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
    identityUrl.searchParams.set('audience',endpoint);
    const identity=await fetch(identityUrl,{headers:{Authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},redirect:'error',signal:AbortSignal.timeout(10000)});
    if(!identity.ok)throw new Error('GitHub identity service HTTP '+identity.status);
    const {value}=await identity.json();
    if(typeof value!=='string' || !value)throw new Error('Missing workflow identity');
    const response=await fetch(endpoint+(checkOnly?'?mode=check':''),{method:'POST',headers:{Authorization:'Bearer '+value},redirect:'error',signal:AbortSignal.timeout(45000)});
    if(!response.ok)throw new Error('Dispatcher HTTP '+response.status);
    return response.json();
}
const minute=60_000;
const pollWindow=15*minute;
// A busy queue can wake us every five seconds. Even with one additional
// boundary wake per minute, a window of under 17 minutes fits this ceiling.
const maxPolls=220;

export async function pollDueNotices({call=()=>dispatch(false),now=Date.now,wait=sleep}={}){
    const handoff=Math.ceil((now()+pollWindow)/minute)*minute+1000;
    let accepted=0,retry=0;
    for(let calls=0;calls<maxPolls;calls++){
        const started=now();
        const result=await call();
        if(typeof result?.configured!=='boolean'||!Number.isSafeInteger(result.accepted)||result.accepted<0||
            !Number.isSafeInteger(result.retry)||result.retry<0)throw new Error('Invalid aggregate dispatch response');
        accepted+=result.accepted;
        retry+=result.retry;
        if(!result.configured)return {configured:false,accepted,retry,skipped:'sender-unconfigured'};
        // Make one final call IN the handoff minute, even when the preceding call
        // started before the boundary and completed after it.
        if(started>=handoff)return {configured:true,accepted,retry};
        const current=now();
        if(current>=handoff)continue;
        const due=Number.isSafeInteger(result.nextWake)?result.nextWake:Infinity;
        const nextBoundary=(Math.floor(current/minute)+1)*minute+1000;
        const wake=Math.min(handoff,nextBoundary,current+30000,Math.max(current+5000,due));
        await wait(wake-current);
    }
    throw new Error('Dispatch polling exceeded its request limit');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    try{
        if(process.env.CHECK_ONLY==='true'){
            const result=await dispatch(true);
            if(result.authorized!==true||result.configured!==true)throw new Error('Timed delivery is not ready');
            console.log('Workflow authorized and sender configured.');
        }else{
            const result=await pollDueNotices();
            console.log(JSON.stringify(result));
            if(result.retry)process.exitCode=1;
        }
    }catch(error){console.error(error instanceof Error?error.message:'Dispatch failed');process.exitCode=1;}
}
