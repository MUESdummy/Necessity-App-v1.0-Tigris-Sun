// Node 24+. Entirely offline: real HTTP handlers, sessions, transactions and
// migrations, in-memory SQLite, intercepted email, synthetic market/calendar inputs.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { browser, captureMail, requestRoute } from './isolated-runtime.mjs';
import { lunarCalendar } from './account-journey-fixtures.mjs';
import { skySources } from '../../lib/core/sky.ts';

const hooks=registerHooks({resolve(name,caller,next){
    if(name==='./ent-trial' && caller.parentURL?.endsWith('/lib/server/demo-wallet.ts')){
        return {url:new URL('./account-journey-fixtures.mjs',import.meta.url).href,shortCircuit:true};
    }
    return next(name,caller);
}});
const stats={requests:0,interceptedMessages:0,calendarReads:0,unexpectedOutboundRequests:0};
globalThis.fetch=async(input,options={})=>{
    const message=captureMail(input,options);
    if(message){stats.interceptedMessages++;return message;}
    if(String(input)===skySources.moon && (options.method??'GET')==='GET'){
        stats.calendarReads++;
        return new Response(lunarCalendar());
    }
    stats.unexpectedOutboundRequests++;
    throw Error('Unexpected outbound request in offline account campaign.');
};

const routes=Object.fromEntries(await Promise.all(
    ['auth/email','account/delete','demo','demo/preview','demo/preferences','settings','export','sky']
        .map(async path=>[path,await import('../../app/api/'+path+'/route.ts')])));
const auth='auth/email', deletion='account/delete', calendar='sky?target=moon';
const minute=60_000;
const start=Date.UTC(2030,5,1,0); // fixed instants keep expiry checks reproducible
const sharedIP='192.0.2.30';
const counters={};
const count=name=>{counters[name]=(counters[name]??0)+1;};
const verified=new Set();

async function call(v,path,status,{body,now=v.now,mail=true,mailTo}={}){
    stats.requests++;
    const result=await requestRoute(routes,v,path,{body,now,ip:sharedIP,mail,mailTo});
    assert.equal(result.status,status,[v.id,path,body?.action,status,result.status,result.data.error].join(' '));
    return result.data;
}
function device(id,email,now){return Object.assign(browser(id,email),{now});}
function extra(v,id){return device(v.id+'-'+id,v.email,v.now);}
const tokenFrom=link=>new URLSearchParams(link.hash.slice(1)).get('confirm');
async function requestSignIn(v,{email=v.email,savePreview=false,view}={}){
    delete v.confirmationLink;
    assert.equal((await call(v,auth,200,{body:{action:'request',email,savePreview,view},mailTo:email})).sent,true);
    assert.equal(v.confirmationLink.search,view==='settings'?'?view=settings':'');
    return tokenFrom(v.confirmationLink);
}
const inspect=(v,token,status=200)=>call(v,auth,status,{body:{action:'inspect-link',token}});
const confirm=(v,token,status=200,switchFrom)=>call(v,auth,status,{body:{action:'confirm-link',token,switchFrom}});
const settings=v=>call(v,'settings',200);
const history=async v=>(await call(v,'demo/preview',200)).preview;
async function balance(v,available,held,consumed=0){
    const w=await call(v,'demo',200);
    assert.equal(w.email,v.email);
    assert.deepEqual([w.granted,w.available,w.held,w.consumed],[2,available,held,consumed]);
    return w;
}
async function reviewCopper(id,receiver,other){
    const choice=id%4;
    const instrument=choice===0?'DOGE':'BTC';
    const q=await call(receiver,'demo',200,{body:{action:'quote',days:15,instrument}});
    assert.equal(q.eligible,choice!==0);assert.equal(q.estimate,undefined);
    const spend={action:'confirm',id:q.id,accepted:true,delivery:'wallet',policyVersion:q.policyVersion};
    await balance(receiver,2,0);
    let held=0;
    if(choice===0){
        await call(receiver,'demo',409,{body:spend});
        count('ineligibleRefusals');
    }else if(choice===1){
        // UI Back dismisses the quote locally. Navigate away and return without a confirm POST.
        await settings(receiver);
        assert.equal((await balance(other,2,0)).jobs.length,0);
        count('abandonedEligibleReviews');
    }else{
        await call(receiver,'demo',400,{body:{...spend,accepted:false}});
        await balance(other,2,0);
        count('uncheckedTermsRefused');
        if(choice===2){
            const attempts=await Promise.all([receiver,other].map(v=>call(v,'demo',200,{body:spend})));
            for(const state of attempts){
                assert.deepEqual([state.available,state.held,state.jobs.length,state.jobs[0].id],[1,1,1,q.id]);
            }
            held=1;count('concurrentIdempotentConfirms');
            if(id%8===6){
                receiver.now+=6000;other.now=receiver.now;
                const second=await call(other,'demo',200,{body:{action:'quote',days:15,instrument:'SOL'}});
                assert.equal(second.eligible,true);
                const secondHold=await call(receiver,'demo',200,{body:{...spend,id:second.id}});
                assert.deepEqual(secondHold.jobs.map(job=>job.id).sort(),[q.id,second.id].sort());
                await call(other,'demo',409,{body:{action:'quote',days:15,instrument:'ETH'}});
                held=2;count('twoCreditLimitChecks');
            }
        }else{
            await call(receiver,'demo',409,{body:spend,now:q.expiresAt+1});
            count('expiredQuotes');
        }
    }
    await balance(receiver,2-held,held);await balance(other,2-held,held);
    return held;
}
async function switchWallet(id,receiver,other,held,kind){
    const peer=device(id+'-peer','account-'+(id-1)+'@example.invalid',receiver.now);
    await confirm(peer,await requestSignIn(peer));
    // From Settings, the old wallet stays active until the other address is explicitly confirmed.
    const token=await requestSignIn(peer,{email:other.email,view:'settings'});
    assert.equal((await settings(peer)).email,peer.email);
    const inspected=await inspect(peer,token);
    assert.deepEqual([inspected.email,inspected.currentEmail],[other.email,peer.email]);
    await confirm(peer,token,409);await confirm(peer,token,409,'stale@example.invalid');
    assert.equal((await settings(peer)).email,peer.email);
    assert.equal((await confirm(peer,token,200,peer.email)).signedIn,true);
    peer.email=other.email;
    await balance(peer,2-held,held);
    assert.equal((await call(peer,'demo/preferences',200))[kind],true);
    count('explicitAccountSwitches');
}
async function deleteWallet(receiver,other,held){
    await call(receiver,deletion,400,{body:{action:'request',understood:false}});
    await call(receiver,deletion,503,{body:{action:'request',understood:true},mail:false});
    await balance(other,2-held,held);
    assert.equal((await call(receiver,deletion,200,{body:{action:'request',understood:true}})).sent,true);
    const token=tokenFrom(receiver.deletionLink), mailbox=extra(receiver,'delete-browser');
    const inspectDelete={action:'inspect-link',token},commitDelete={action:'confirm-link',token,understood:true};
    await call(mailbox,deletion,400,{body:{...inspectDelete,token:token.slice(0,12)}});
    assert.equal((await call(mailbox,deletion,200,{body:inspectDelete})).email,receiver.email);
    await call(mailbox,deletion,400,{body:{...commitDelete,understood:false}});
    await balance(other,2-held,held);
    assert.equal((await call(mailbox,deletion,200,{body:commitDelete})).deleted,true);
    await call(mailbox,deletion,400,{body:commitDelete});
    for(const v of [receiver,other]){await call(v,'demo',401);await call(v,'settings',401);await call(v,'export',401);}
    count('emailConfirmedDeletions');
}
async function accountJourney(id){
    // Alternate device every eight accounts so both devices see each wallet and link branch.
    const sender=device(id,'account-'+id+'@example.invalid',start+id*12*minute);
    const remote=Math.floor(id/8)%2===1, guest=id%5<=2,save=guest && id%5!==2;
    const receiver=remote?extra(sender,'mail-browser'):sender;
    await call(sender,'demo',401);
    let saved=null;
    if(guest){
        assert.equal(await history(sender),null);
        saved=await call(sender,calendar,200,{body:{}});
        assert.equal(saved.kind,'moon');assert.equal(saved.phases.length,4);
        assert.deepEqual((await history(sender)).result,saved);
        assert.deepEqual(await call(sender,calendar,200,{body:{}}),saved);
        count('guestResults');
    }
    let token=await requestSignIn(sender,{savePreview:save});
    assert.equal((await call(sender,auth,200)).pending,true);
    if(id%8===0){
        await inspect(receiver,token.slice(0,24),400);
        await confirm(receiver,token.slice(0,24),400);
        count('partialLinksRejected');
    }
    if(id%8===1){
        await call(sender,auth,429,{body:{action:'request',email:sender.email}});
        sender.now+=minute+1;receiver.now=sender.now;
        const replacement=await requestSignIn(sender,{savePreview:save});
        await confirm(receiver,token,400);
        token=replacement;count('resendReplacements');
    }
    if(id%8===2){
        sender.now+=10*minute+1;receiver.now=sender.now;
        await inspect(receiver,token,400);await confirm(receiver,token,400);
        token=await requestSignIn(sender,{savePreview:save});count('expiredLinksRecovered');
    }
    assert.equal((await inspect(receiver,token)).email,sender.email);
    assert.equal((await inspect(receiver,token)).email,sender.email);
    await call(receiver,'demo',401);
    assert.equal((await confirm(receiver,token)).signedIn,true);
    await confirm(receiver,token,400);
    await inspect(extra(sender,'reopen'),token,400);
    assert.equal((await settings(receiver)).email,sender.email);
    await balance(receiver,2,0);
    assert.ok(!verified.has(sender.email));verified.add(sender.email);
    count(remote?'crossBrowserSignups':'sameBrowserSignups');
    if(remote)await call(sender,'demo',401);
    const transferred=guest&&save&&!remote;
    assert.deepEqual((await history(receiver))?.result??null,transferred?saved:null);
    if(guest&&remote){assert.deepEqual((await history(sender)).result,saved);count('remoteGuestPreserved');}
    if(transferred)count('savedGuestResults');
    if(guest&&!remote&&!save){
        assert.equal((await call(receiver,calendar,200,{body:{}})).kind,'moon');
        assert.equal(await history(receiver),null);count('declinedGuestTransfers');
    }
    const expectedHistory=transferred?saved:null;
    const used=guest&&!remote;
    assert.deepEqual(await call(receiver,'demo/preview?status=1',200),{used,canOpenPrevious:transferred});
    if(!guest){
        const reading=await call(receiver,calendar,200,{body:{}});
        assert.equal(reading.kind,'moon');
        await call(receiver,calendar,429,{body:{}});
        assert.equal((await call(receiver,calendar,200,{body:{},now:receiver.now+5_000})).kind,'moon');
        assert.deepEqual(await call(receiver,'demo/preview?status=1',200),{used:false,canOpenPrevious:false});
        assert.equal(await history(receiver),null);
        await balance(receiver,2,0);
        count('memberRepeatableOutlooks');
    }
    const old=await call(receiver,'demo/preferences',200);
    const kind=['ready','refund','result','weekly'][id%4];
    assert.equal(old[kind],false);
    assert.equal((await call(receiver,'demo/preferences',200,{body:{kind,enabled:true}}))[kind],true);

    const other=extra(receiver,'returning');
    assert.equal((await confirm(other,await requestSignIn(other))).signedIn,true);
    await balance(other,2,0);
    assert.equal((await call(other,'demo/preferences',200))[kind],true);
    assert.deepEqual((await history(other))?.result??null,expectedHistory);
    count('returningAccounts');
    const exportData=await call(other,'export',200);
    assert.ok(Array.isArray(exportData.records));

    const held=await reviewCopper(id,receiver,other);
    if(id%8===4)await switchWallet(id,receiver,other,held,kind);
    if(id%8===7)await deleteWallet(receiver,other,held);
    await call(receiver,auth,200,{body:{action:'logout'}});await call(receiver,'settings',401);
}

// A separate unconsumed burst verifies when capacity returns even if nobody opens mail.
async function outstandingLimit(){
    const now=start+500*12*minute;
    const users=Array.from({length:61},(_,i)=>device('idle-'+i,'idle-'+i+'@example.invalid',now));
    await Promise.all(users.slice(0,60).map(v=>requestSignIn(v)));
    const waiting=users[60],body={action:'request',email:waiting.email};
    await call(waiting,auth,429,{body});
    await call(waiting,auth,429,{body,now:now+minute+1});
    waiting.now=now+10*minute+1;
    await requestSignIn(waiting);
    users[0].now=waiting.now;
    await inspect(users[0],tokenFrom(users[0].confirmationLink),400);
    return {outstanding:60,blockedImmediately:true,blockedAfterOneMinute:true,acceptedAfterTenMinutes:true};
}

try{
    for(let id=0;id<400;id++)await accountJourney(id);
    assert.equal(verified.size,400);
    assert.deepEqual(counters,{
        guestResults:240,partialLinksRejected:50,sameBrowserSignups:200,savedGuestResults:80,returningAccounts:400,
        ineligibleRefusals:100,resendReplacements:50,crossBrowserSignups:200,remoteGuestPreserved:120,
        abandonedEligibleReviews:100,expiredLinksRecovered:50,declinedGuestTransfers:40,uncheckedTermsRefused:200,
        concurrentIdempotentConfirms:100,twoCreditLimitChecks:50,expiredQuotes:100,explicitAccountSwitches:50,emailConfirmedDeletions:50,memberRepeatableOutlooks:160,
    });
    const outstanding=await outstandingLimit();
    assert.equal(stats.unexpectedOutboundRequests,0);
    console.log(JSON.stringify({result:'passed',distinctVerifiedAccounts:verified.size,sharedNetworkAddresses:1,
        ...stats,...counters,outstanding,realEmailsSent:0}));
}finally{hooks.deregister();}
