// Use a fresh, narrowly scoped workload identity on each call. No credential is persisted.
import {setTimeout as sleep} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
const endpoint='https://enecessity.io/api/demo/dispatch-notices';
const backoffMs=[5000,10000];

class TemporaryRequestError extends Error {
    constructor(message,retryAfterMs=0){
        super(message);
        this.retryAfterMs=retryAfterMs;
    }
}

function retryAfterMs(value){
    if(!value)return 0;
    if(/^\d+$/.test(value))return Number(value)*1000;
    const date=Date.parse(value);
    return Number.isFinite(date)?Math.max(0,date-Date.now()):0;
}

async function requestJson(stage,request,url,options){
    try{
        const response=await request(url,options);
        if(!response.ok){
            const message=stage+' HTTP '+response.status;
            if([408,429,500,502,503,504].includes(response.status)){
                throw new TemporaryRequestError(message,retryAfterMs(response.headers.get('retry-after')));
            }
            throw new Error(message);
        }
        // The same timeout also covers reading the response body.
        try{return await response.json();}
        catch(error){
            if(error instanceof SyntaxError)throw new Error(stage+' returned invalid JSON');
            throw error;
        }
    }catch(error){
        if(error?.name==='TimeoutError')throw new TemporaryRequestError(stage+' timed out');
        if(error instanceof TypeError && ['fetch failed','terminated'].includes(error.message)){
            throw new TemporaryRequestError(stage+' network error');
        }
        throw error;
    }
}

export async function dispatch(checkOnly,request=fetch,env=process.env){
    const identityUrl=new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL);
    identityUrl.searchParams.set('audience',endpoint);
    const identity=await requestJson('GitHub identity service',request,identityUrl,{headers:{Authorization:'Bearer '+env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},redirect:'error',signal:AbortSignal.timeout(10000)});
    const value=identity?.value;
    if(typeof value!=='string' || !value)throw new Error('Missing workflow identity');
    return requestJson('Dispatcher',request,endpoint+(checkOnly?'?mode=check':''),{method:'POST',headers:{Authorization:'Bearer '+value},redirect:'error',signal:AbortSignal.timeout(45000)});
}

async function withRecovery(call,wait){
    for(let attempt=0;;attempt++){
        try{return {result:await call(),recovered:attempt};}
        catch(error){
            if(!(error instanceof TemporaryRequestError) && error?.name!=='TimeoutError')throw error;
            const backoff=backoffMs[attempt];
            const delay=Math.max(backoff??0,error.retryAfterMs??0);
            // Yield a prolonged outage to a later scheduled worker. Never replay
            // an individual message or poll earlier than the server permits.
            if(backoff===undefined||delay>30000)throw error;
            await wait(delay);
        }
    }
}
const minute=60_000;
const pollWindow=15*minute;
// A busy queue can wake us every five seconds. Even with one additional
// boundary wake per minute, a window of under 17 minutes fits this ceiling.
const maxPolls=220;

export async function pollDueNotices({call=()=>dispatch(false),now=Date.now,wait=sleep}={}){
    const handoff=Math.ceil((now()+pollWindow)/minute)*minute+1000;
    let accepted=0,retry=0,recoveredPolls=0;
    for(let calls=0;calls<maxPolls;calls++){
        let started;
        const {result,recovered}=await withRecovery(()=>{
            started=now();
            return call();
        },wait);
        recoveredPolls+=recovered;
        if(typeof result?.configured!=='boolean'||!Number.isSafeInteger(result.accepted)||result.accepted<0||
            !Number.isSafeInteger(result.retry)||result.retry<0)throw new Error('Invalid aggregate dispatch response');
        accepted+=result.accepted;
        retry+=result.retry;
        const counts={configured:result.configured,accepted,retry};
        if(recoveredPolls)counts.recoveredPolls=recoveredPolls;
        if(!result.configured)return {...counts,skipped:'sender-unconfigured'};
        // Make one final call IN the handoff minute, even when the preceding call
        // started before the boundary and completed after it.
        if(started>=handoff)return counts;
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
            const {result}=await withRecovery(()=>dispatch(true),sleep);
            if(result?.authorized!==true||result.configured!==true)throw new Error('Timed delivery is not ready');
            console.log('Workflow authorized and sender configured.');
        }else{
            const result=await pollDueNotices();
            console.log(JSON.stringify(result));
            if(result.retry)process.exitCode=1;
        }
    }catch(error){console.error(error instanceof Error?error.message:'Dispatch failed');process.exitCode=1;}
}
