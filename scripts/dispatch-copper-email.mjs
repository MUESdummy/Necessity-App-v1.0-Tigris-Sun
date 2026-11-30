// Use a fresh, narrowly scoped workload identity on each call. No credential is persisted.
import {setTimeout as sleep} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
const endpoint='https://enecessity.io/api/demo/dispatch-notices';
const identityService='GitHub identity service';
const backoffMs=[5000,10000];
const maxIdentityAttempts=12;

class TemporaryRequestError extends Error {
    constructor(stage,reason,retryAfterMs=0){
        super(stage+' '+reason);
        this.stage=stage;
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
            const reason='HTTP '+response.status;
            if([408,429,500,502,503,504].includes(response.status)){
                throw new TemporaryRequestError(stage,reason,retryAfterMs(response.headers.get('retry-after')));
            }
            throw new Error(stage+' '+reason);
        }
        // The same timeout also covers reading the response body.
        try{return await response.json();}
        catch(error){
            if(error instanceof SyntaxError)throw new Error(stage+' returned invalid JSON');
            throw error;
        }
    }catch(error){
        if(error?.name==='TimeoutError')throw new TemporaryRequestError(stage,'timed out');
        if(error instanceof TypeError && ['fetch failed','terminated'].includes(error.message)){
            throw new TemporaryRequestError(stage,'network error');
        }
        throw error;
    }
}

export async function dispatch(checkOnly,request=fetch,env=process.env){
    const identityUrl=new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL);
    identityUrl.searchParams.set('audience',endpoint);
    const identity=await requestJson(identityService,request,identityUrl,{headers:{Authorization:'Bearer '+env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},redirect:'error',signal:AbortSignal.timeout(10000)});
    const value=identity?.value;
    if(typeof value!=='string' || !value)throw new Error('Missing workflow identity');
    return requestJson('Dispatcher',request,endpoint+(checkOnly?'?mode=check':''),{method:'POST',headers:{Authorization:'Bearer '+value},redirect:'error',signal:AbortSignal.timeout(45000)});
}

async function withRecovery(call,wait,schedule){
    let identityFailures=0,shortFailures=0;
    let recovered=0,recoveredIdentityRequests=0,identityRetryWaitMs=0;
    for(;;){
        try{return {result:await call(),recovered,recoveredIdentityRequests,identityRetryWaitMs};}
        catch(error){
            if(!(error instanceof TemporaryRequestError) && error?.name!=='TimeoutError')throw error;
            const reason=error instanceof TemporaryRequestError?error.message:'Dispatch poll timed out';
            const identity=schedule && error.stage===identityService;
            let backoff;
            if(identity){
                identityFailures++;
                if(identityFailures<maxIdentityAttempts)backoff=Math.min(5000*2**(identityFailures-1),30000);
            }else{
                // A Site response (or timeout) means identity acquisition succeeded.
                // Prior ambiguous POSTs still count toward this poll's three Site attempts.
                identityFailures=0;
                backoff=backoffMs[shortFailures++];
            }
            if(backoff===undefined)throw new Error('Consecutive attempts exhausted: '+reason);
            const remaining=schedule?Math.max(0,schedule.deadline-schedule.now()):Infinity;
            const retryAfter=error.retryAfterMs??0;
            if(retryAfter>Math.min(remaining,identity?Infinity:30000))throw new Error('Retry-After exceeds retry budget: '+reason);
            const delay=Math.max(backoff,retryAfter);
            if(delay>remaining)throw new Error('Polling recovery deadline reached: '+reason);
            await wait(delay);
            if(schedule && schedule.now()>schedule.deadline)throw new Error('Polling recovery deadline reached: '+reason);
            recovered++;
            if(identity){
                recoveredIdentityRequests++;
                identityRetryWaitMs+=delay;
            }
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
    // Permit retries for one minute after handoff. Even the final attempt has
    // room for a 10s identity GET and 45s POST within the 20-minute job.
    const schedule={now,deadline:handoff+minute};
    let accepted=0,retry=0,recoveredPolls=0,recoveredIdentityRequests=0,identityRetryWaitMs=0;
    for(let calls=0;calls<maxPolls;calls++){
        let started;
        const recovery=await withRecovery(()=>{
            started=now();
            return call();
        },wait,schedule);
        const {result}=recovery;
        recoveredPolls+=recovery.recovered;
        recoveredIdentityRequests+=recovery.recoveredIdentityRequests;
        identityRetryWaitMs+=recovery.identityRetryWaitMs;
        if(typeof result?.configured!=='boolean'||!Number.isSafeInteger(result.accepted)||result.accepted<0||
            !Number.isSafeInteger(result.retry)||result.retry<0)throw new Error('Invalid aggregate dispatch response');
        accepted+=result.accepted;
        retry+=result.retry;
        const counts={configured:result.configured,accepted,retry};
        if(recoveredPolls)counts.recoveredPolls=recoveredPolls;
        if(recoveredIdentityRequests)Object.assign(counts,{recoveredIdentityRequests,identityRetryWaitMs});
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
            if(result.recoveredIdentityRequests)console.warn('::warning::GitHub identity recovery delayed polling. Preferred-time minutes may have passed without a poll.');
            if(result.retry)process.exitCode=1;
        }
    }catch(error){console.error(error instanceof Error?error.message:'Dispatch failed');process.exitCode=1;}
}
