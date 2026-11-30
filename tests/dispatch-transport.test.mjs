import assert from 'node:assert/strict';
import test from 'node:test';
import {dispatch, pollDueNotices} from '../scripts/dispatch-copper-email.mjs';

const env={ACTIONS_ID_TOKEN_REQUEST_URL:'https://identity.invalid/request',ACTIONS_ID_TOKEN_REQUEST_TOKEN:'test-only'};
const disabled={configured:false,accepted:0,retry:0};

function worker(respond){
    const delays=[];
    const identities=[];
    let requests=0;
    async function request(url,options){
        if(new URL(url).hostname==='identity.invalid'){
            assert.equal(options.redirect,'error');
            return Response.json({value:'test-identity-'+(++requests)});
        }
        identities.push(options.headers.Authorization);
        assert.equal(options.method,'POST');
        assert.equal(options.redirect,'error');
        return respond(identities.length);
    }
    return {delays,identities,run:()=>pollDueNotices({
        call:()=>dispatch(false,request,env),
        wait:async ms=>{delays.push(ms);},
    })};
}

test('a throttled dispatch honors Retry-After and obtains a fresh identity',async()=>{
    const check=worker(attempt=>attempt===1
        ?new Response(null,{status:429,headers:{'Retry-After':'12'}})
        :Response.json(disabled));
    assert.deepEqual(await check.run(),{...disabled,skipped:'sender-unconfigured',recoveredPolls:1});
    assert.deepEqual(check.delays,[12000]);
    assert.deepEqual(check.identities,['Bearer test-identity-1','Bearer test-identity-2']);
});

test('auth refusal, malformed data and long backoffs stop without an early POST',async()=>{
    for(const [response,expected] of [
        [new Response(null,{status:401}),/^Error: Dispatcher HTTP 401$/],
        [new Response('private content must never appear in the error'),/^Error: Dispatcher returned invalid JSON$/],
        [new Response(null,{status:503,headers:{'Retry-After':'180'}}),/Dispatcher HTTP 503$/],
    ]){
        const check=worker(()=>response);
        await assert.rejects(check.run(),expected);
        assert.deepEqual(check.delays,[]);
        assert.equal(check.identities.length,1);
    }
});

test('identity and dispatcher timeouts identify the failing request safely',async()=>{
    for(const stage of ['GitHub identity service','Dispatcher']){
        const request=async url=>{
            if(stage==='Dispatcher' && new URL(url).hostname==='identity.invalid')return Response.json({value:'test-only'});
            throw new DOMException('sensitive upstream text','TimeoutError');
        };
        await assert.rejects(dispatch(true,request,env),{message:stage+' timed out'});
    }
});

function scheduledWorker(identity,site=()=>Response.json(disabled)){
    let clock=0;
    const identityCalls=[];
    const posts=[];
    return {identityCalls,posts,run:()=>pollDueNotices({
        now:()=>clock,
        wait:async ms=>{clock+=ms;},
        call:()=>dispatch(false,async(url,options)=>{
            if(new URL(url).hostname==='identity.invalid'){
                identityCalls.push(clock);
                return identity(clock,identityCalls.length);
            }
            posts.push({at:clock,authorization:options.headers.Authorization});
            return site(posts.length);
        },env),
    })};
}

function unavailable(retryAfter){
    return new Response(null,{status:503,headers:retryAfter?{'Retry-After':retryAfter}:{}});
}

test('scheduled polling recovers across a multi-minute identity outage and reports the interruption',async()=>{
    const worker=scheduledWorker((at,attempt)=>at<150_000?unavailable():Response.json({value:'fresh-'+attempt}));
    const result=await worker.run();
    assert.deepEqual(worker.identityCalls,[0,5000,15000,35000,65000,95000,125000,155000]);
    assert.deepEqual(worker.posts,[{at:155000,authorization:'Bearer fresh-8'}]);
    assert.deepEqual(result,{...disabled,skipped:'sender-unconfigured',recoveredPolls:7,recoveredIdentityRequests:7,identityRetryWaitMs:155000});
});

test('identity Retry-After is honored even above the normal delay cap and fails when beyond the deadline',async()=>{
    const worker=scheduledWorker((_at,n)=>n===1?unavailable('93'):Response.json({value:'fresh'}));
    const result=await worker.run();
    assert.equal(result.identityRetryWaitMs,93000);
    assert.deepEqual(worker.identityCalls,[0,93000]);
    const blocked=scheduledWorker(()=>unavailable('3600'));
    await assert.rejects(blocked.run(),/Retry-After exceeds.*budget.*GitHub identity service HTTP 503/i);
    assert.deepEqual(blocked.identityCalls,[0]);
    assert.deepEqual(blocked.posts,[]);
});

test('identity exhaustion and permission refusal stop before any Site POST',async()=>{
    const persistent=scheduledWorker(()=>unavailable());
    await assert.rejects(persistent.run(),/consecutive.*attempts exhausted.*GitHub identity service HTTP 503/i);
    assert.equal(persistent.identityCalls.length,12);
    assert.equal(persistent.identityCalls.at(-1),275000);
    assert.deepEqual(persistent.posts,[]);
    const denied=scheduledWorker(()=>new Response(null,{status:403}));
    await assert.rejects(denied.run(),{message:'GitHub identity service HTTP 403'});
    assert.deepEqual(denied.identityCalls,[0]);
    assert.deepEqual(denied.posts,[]);
});

test('identity failures between ambiguous Site POSTs neither consume nor reset the three Site attempts',async()=>{
    const worker=scheduledWorker((_at,attempt)=>attempt%2===0?unavailable():Response.json({value:'fresh-'+attempt}),()=>unavailable());
    await assert.rejects(worker.run(),/consecutive.*attempts exhausted.*Dispatcher HTTP 503/i);
    assert.deepEqual(worker.posts.map(post=>post.authorization),['Bearer fresh-1','Bearer fresh-3','Bearer fresh-5']);
});

test('the final poll can recover inside the handoff allowance, while a longer delay yields to the next worker',async()=>{
    const handoff=15*60_000+1000;
    const enabled={configured:true,accepted:0,retry:0};
    for(const seconds of [60,61]){
        const worker=scheduledWorker(at=>at===handoff?unavailable(String(seconds)):Response.json({value:'fresh'}),()=>Response.json(enabled));
        if(seconds===60){
            assert.deepEqual(await worker.run(),{...enabled,recoveredPolls:1,recoveredIdentityRequests:1,identityRetryWaitMs:60000});
            assert.equal(worker.posts.at(-1).at,handoff+60000);
        }else{
            await assert.rejects(worker.run(),/Retry-After exceeds retry budget/);
            assert.equal(worker.identityCalls.at(-1),handoff);
            assert.ok(worker.posts.at(-1).at<handoff);
        }
    }
});

test('configuration checks reach only the check route after obtaining identity',async()=>{
    const urls=[];
    const response=await dispatch(true,async url=>{
        const {hostname,pathname,search}=new URL(url);
        urls.push([hostname,pathname,search]);
        return Response.json(urls.length===1?{value:'test-only'}:{configured:true,authorized:true});
    },env);
    assert.deepEqual(response,{configured:true,authorized:true});
    assert.equal(urls.length,2);
    assert.equal(urls[0][0],'identity.invalid');
    assert.deepEqual(urls[1],['enecessity.io','/api/demo/dispatch-notices','?mode=check']);
});
