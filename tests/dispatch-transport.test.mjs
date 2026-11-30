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
