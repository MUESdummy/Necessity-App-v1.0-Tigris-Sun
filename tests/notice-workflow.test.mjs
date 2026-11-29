import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPair, exportJWK, createLocalJWKSet, SignJWT } from 'jose';
import { verifyNoticeWorkflow,NOTICE_AUDIENCE } from '../lib/server/notice-workflow.ts';
const {privateKey,publicKey}=await generateKeyPair('RS256');
const keys=createLocalJWKSet({keys:[{...await exportJWK(publicKey),kid:'fixture'}]});
const repo='MUESdummy/Necessity-App-v1.0-Tigris-Sun',ref='refs/heads/main';
const now=Math.floor(Date.now()/1000);
const claims={iss:'https://token.actions.githubusercontent.com',aud:NOTICE_AUDIENCE,sub:'repo:'+repo+':ref:'+ref,repository:repo,ref,
    repository_id:'1394024852',repository_owner_id:'215427795',workflow_ref:repo+'/.github/workflows/copper-email.yml@'+ref,event_name:'schedule',iat:now,nbf:now,exp:now+300};
async function check(change,checkOnly=false){
    const jwt=await new SignJWT({...claims,...change}).setProtectedHeader({alg:'RS256',kid:'fixture'}).sign(privateKey);
    return verifyNoticeWorkflow(jwt,keys,checkOnly).catch(()=>false);
}
test('only the pinned main-branch notice workflow can request timed dispatch',async()=>{
    assert.equal(await check({}),true);
    assert.equal(await check({event_name:'push'},true),true);
    assert.equal(await check({event_name:'push'}),false);
    assert.equal(await check({sub:'repo:MUESdummy@215427795/Necessity-App-v1.0-Tigris-Sun@1394024852:ref:'+ref,event_name:'workflow_dispatch'}),true);
    for(const field of ['aud','iss','sub','repository','repository_id','repository_owner_id','ref','workflow_ref','job_workflow_ref','event_name'])assert.equal(await check({[field]:'other'}),false,field);
    assert.equal(await check({exp:now-30}),false);
    assert.equal(await check({iat:now-600}),false);
});
