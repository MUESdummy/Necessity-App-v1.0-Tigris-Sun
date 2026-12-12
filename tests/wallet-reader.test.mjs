import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createWalletReader} from '../app/ui/wallet-reader.ts';

test('a manual refresh shares an active close check while identity and reservation recovery stay read-only',async()=>{
    const calls=[];
    const close=Promise.withResolvers();
    const read=createWalletReader((path,body,signal)=>{
        calls.push({path,body,signal});
        return body?close.promise:Promise.resolve({available:1});
    });
    const poll=read(1,'settle');
    const manual=read(1,'settle',new AbortController().signal);
    assert.equal(calls.length,1);
    assert.equal(calls[0].path,'/api/demo');
    assert.deepEqual(calls[0].body,{action:'settle'});
    assert.ok(calls[0].signal instanceof AbortSignal);
    assert.deepEqual(await read(2,'read'),{available:1});
    assert.equal(calls[1].body,undefined);
    close.resolve({available:2});
    assert.deepEqual(await Promise.all([poll,manual]),[{available:2},{available:2}]);
});

test('a late settlement cannot displace a new account check or cache a past balance',async()=>{
    const requests=[];
    const read=createWalletReader(()=>{
        const check=Promise.withResolvers();
        requests.push(check);
        return check.promise;
    });
    const before=read(8,'settle');
    const after=read(9,'settle');
    assert.equal(requests.length,2);
    requests[0].resolve({available:2});
    await before;
    assert.equal(read(9,'settle'),after);
    requests[1].resolve({available:0});
    assert.deepEqual(await after,{available:0});
    const fresh=read(9,'settle');
    assert.equal(requests.length,3);
    requests[2].resolve({available:1});
    assert.deepEqual(await fresh,{available:1});
});

test('a cancelled manual close check releases its pending request for retry',async()=>{
    const controller=new AbortController();
    let calls=0;
    const read=createWalletReader(async(path,body,signal)=>{
        calls++;
        assert.equal(path,'/api/demo');
        assert.deepEqual(body,{action:'settle'});
        if(calls===1){
            assert.equal(signal,controller.signal);
            await new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
        }
        return {available:1};
    });
    const attempt=read(4,'settle',controller.signal);
    controller.abort();
    await assert.rejects(attempt,{name:'AbortError'});
    assert.deepEqual(await read(4,'settle'),{available:1});
    assert.equal(calls,2);
});
