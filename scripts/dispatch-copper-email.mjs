// Use a fresh, narrowly scoped workload identity on each call. No credential is persisted.
import {setTimeout as sleep} from 'node:timers/promises';
const endpoint='https://enecessity.io/api/demo/dispatch-notices';
const checkOnly=process.env.CHECK_ONLY==='true';
async function dispatch(){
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
try{
    const deadline=Date.now()+290000;
    let calls=0,accepted=0,retry=0,configured=false;
    while(calls++<80){
        const result=await dispatch();
        if(checkOnly){
            if(result.authorized!==true || result.configured!==true)throw new Error('Timed delivery is not ready');
            console.log('Workflow authorized and sender configured.');
            break;
        }
        configured=result.configured===true;
        accepted+=result.accepted;
        retry+=result.retry;
        if(!configured || Date.now()>=deadline)break;
        // A preference can change after an empty poll. Stay available for new slots.
        const nextPoll=Number.isSafeInteger(result.nextWake)?Math.min(result.nextWake,Date.now()+30000):Date.now()+30000;
        await sleep(Math.max(1500,Math.min(nextPoll,deadline)-Date.now()));
    }
    if(!checkOnly)console.log(JSON.stringify({configured,accepted,retry,...(!configured?{skipped:'sender-unconfigured'}:{})}));
    if(retry)process.exitCode=1;
}catch(error){console.error(error instanceof Error?error.message:'Dispatch failed');process.exitCode=1;}
