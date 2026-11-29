// Exercise real route handlers, SQL, Web Crypto and cookies against an in-memory database.
// Every address is synthetic and the network transport is replaced before any requests.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { context } from '../scripts/qa/isolated-runtime.mjs';

const auth=await import('../app/api/auth/email/route.ts');
const session=await import('../lib/server/email-session.ts');
const {decryptEmail,encryptEmail}=await import('../lib/server/email-privacy.ts');
const demo=await import('../app/api/demo/route.ts');
const {environment}=globalThis.__necessitySimulation;
const d=environment.DB;
const originalFetch=globalThis.fetch;
const links=new Map(),destinations=new Map();
globalThis.fetch=async(url, options)=>{
    assert.equal(url,'https://api.resend.com/emails');
    const {to,text,html,subject}=JSON.parse(options.body);
    assert.match(to[0],/@example\.invalid$/);
    assert.equal(subject,'Your Necessity sign-in link');
    assert.doesNotMatch(text+html,/code|one.time.password/i);
    const link=new URL(text.split('\n').find(line=>line.startsWith('https://')));
    assert.equal(link.origin,'https://site.test');assert.equal(link.pathname,'/sign-in');assert.match(link.hash,/^#confirm=[0-9a-f]{64}$/);
    assert.ok(html.includes('href="'+link.href+'"'));destinations.set(to[0],link.search);
    links.set(to[0],link.hash.slice('#confirm='.length));
    return Response.json({id:crypto.randomUUID()});
};
after(()=>{globalThis.fetch=originalFetch;});

function request(action, cookie='', path='auth/email') {
    return new Request('https://site.test/api/'+path,{method:action?'POST':'GET',headers:{
        cookie,origin:'https://site.test','content-type':'application/json','cf-connecting-ip':'192.0.2.20',
    },...(action?{body:JSON.stringify(action)}:{})});
}
function call(action,cookie='',offset=0,mail=true) {
    const req=request(action,cookie);
    return context.run({mail,headers:req.headers,offset},()=>action?auth.POST(req):auth.GET(req));
}
function cookieOf(res,name) {
    const line=res.headers.getSetCookie().find(x=>x.startsWith(name+'='));
    assert.ok(line);assert.match(line,/; Secure; HttpOnly; SameSite=Lax/);
    return line.split(';')[0];
}
async function start(email) {
    const res=await call({action:'request',email});
    assert.equal(res.status,200);const cookie=cookieOf(res,session.CHALLENGE_COOKIE);
    return {cookie,token:links.get(email)};
}
async function verify(email,challenge) {
    const result=await call({action:'confirm-link',token:challenge.token});
    assert.equal(result.status,200);assert.equal((await result.json()).email,email);
    return cookieOf(result,session.SESSION_COOKIE);
}
const wallet=async(cookie)=>{
    const req=request(null,cookie,'demo');
    const res=await context.run({mail:true,headers:req.headers},()=>demo.GET(req));
    assert.equal(res.status,200);return res.json();
};
const total=async(table)=> (await d.prepare('SELECT count(*) n FROM '+table).first()).n;

test('150 wallets on one shared IP retain distinct accounts and one grant across 150 return visits',async()=>{
    const owners=new Set();
    for(let pass=0;pass<3;pass++) {
        for(let page=0;page<5;page++) {
            await Promise.all(Array.from({length:10},async(_,idx)=>{
                const email='person-'+pass+'-'+(10*page+idx)+'@example.invalid';
                const challenge=await start(email);
                const first=await verify(email,challenge), owner=await session.emailUser(first);
                assert.equal(owner.email,email); assert.ok(!owners.has(owner.userId)); owners.add(owner.userId);
                const summary=await wallet(first);
                assert.equal(summary.granted,2);assert.equal(summary.available,2);
                const second=await verify(email,await start(email));
                assert.deepEqual(await session.emailUser(second),owner);
                const again=await wallet(second);
                assert.equal(again.email,email);assert.equal(again.available,2);assert.equal(again.openedAt,summary.openedAt);
                assert.equal((await call({action:'logout'},first)).status,200);
                assert.equal(await session.emailUser(first),null);
                assert.deepEqual(await session.emailUser(second),owner);
            }));
        }
    }
    assert.equal(owners.size,150);assert.equal(await total('demo_accounts'),150);assert.equal(await total('private_email_contacts'),150);
    const sessions=await d.prepare('SELECT email FROM email_sessions').all();
    assert.equal(sessions.results.length,150);assert.ok(sessions.results.every(x=>x.email===''));
    for(const table of ['accounts','demo_accounts','private_email_contacts','email_sessions','email_challenges','email_privacy_keys'])
        assert.doesNotMatch(JSON.stringify((await d.prepare('SELECT * FROM '+table).all()).results),/@example\.invalid/i);
});

test('account settings links preserve their destination across browsers and ignore arbitrary redirect values',async()=>{
    for(const [view,expected] of [['settings','?view=settings'],['https://other.invalid/','']]){
        const email='destination-'+(expected?'settings':'default')+'@example.invalid';
        const requested=await call({action:'request',email,view});
        assert.equal(requested.status,200);assert.equal(destinations.get(email),expected);
        await verify(email,{token:links.get(email)});
    }
});

test('fresh links expire, survive mail outages, and permit one successful confirmation across browsers',async()=>{
    const email='verification@example.invalid',{cookie,token}=await start(email);
    assert.equal((await call({action:'request',email})).status,429);
    assert.deepEqual(await (await call(null,cookie)).json(),{configured:true,pending:true});
    assert.equal((await call({action:'confirm-link',token},'',601000)).status,400);
    for(let i=0;i<6;i++)assert.equal((await call({action:'verify',email,code:'A2345'},cookie)).status,400);
    const results=await Promise.all([0,1].map(()=>call({action:'confirm-link',token},'',0,false)));
    assert.deepEqual(results.map(x=>x.status).sort(),[200,400]);
    assert.equal((await call({action:'confirm-link',token})).status,400);
});

test('a send requires a provider receipt and never follows redirects before issuing a browser challenge',async t=>{
    const email='unacknowledged@example.invalid';
    const replies=[
        ()=>new Response(null,{status:204}),
        ()=>new Response('not JSON'),
        ()=>Response.json({}),
        ()=>Response.json({id:'-'.repeat(36)}),
        ()=>new Response(null,{status:429}),
        ...[301,302,303,307,308].map(status=>()=>Response.json({id:crypto.randomUUID()},
            {status,headers:{Location:'https://redirect-target.example.invalid/inbox'}})),
        ()=>{throw new TypeError('network unavailable');},
    ];
    const stub=t.mock.method(globalThis,'fetch');
    for(const reply of replies){
        const before=stub.mock.callCount();
        stub.mock.mockImplementationOnce(reply);
        const result=await call({action:'request',email});
        assert.equal(result.status,503);
        assert.deepEqual(await result.json(),{error:'Email delivery could not be confirmed. Please try again.'});
        assert.equal(result.headers.getSetCookie().length,0);
        assert.equal(stub.mock.callCount(),before+1);
        const [destination,options]=stub.mock.calls[before].arguments;
        assert.equal(destination,'https://api.resend.com/emails');
        assert.equal(options.redirect,'manual');
    }
    const issued=await start(email);
    await verify(email,issued);
});

test('a failed resend preserves the original link and expiry',async t=>{
    const email='resend-outage@example.invalid', original=await start(email),token=links.get(email);
    const key=await session.emailOwnerKey(email);
    const saved=()=>d.prepare('SELECT * FROM email_challenges WHERE address_key=?').bind(key).first();
    const before=await saved();
    const stub=t.mock.method(globalThis,'fetch');
    stub.mock.mockImplementationOnce(()=>Response.json({error:'no receipt'}));
    const resend=await call({action:'request',email},original.cookie,61000);
    assert.equal(resend.status,503);assert.equal(resend.headers.getSetCookie().length,0);
    assert.deepEqual(await saved(),before);
    assert.deepEqual(await (await call(null,original.cookie,61000)).json(),{configured:true,pending:true});
    assert.deepEqual(await (await call({action:'inspect-link',token},original.cookie,61000)).json(),{email});
    await verify(email,original);
});

test('an in-flight resend keeps the prior link usable and a late failure cannot revive it',async t=>{
    const email='resend-in-flight@example.invalid',original=await start(email);
    const reached=Promise.withResolvers(),delivery=Promise.withResolvers();
    t.mock.method(globalThis,'fetch').mock.mockImplementationOnce(()=>{
        reached.resolve();return delivery.promise;
    });
    const sending=call({action:'request',email},original.cookie,61000);
    await reached.promise;
    try{
        assert.equal((await call({action:'request',email},original.cookie,61000)).status,429);
        await verify(email,original);
    }finally{
        delivery.resolve(new Response(null,{status:503}));
        assert.equal((await sending).status,503);
    }
    assert.equal((await call({action:'confirm-link',token:original.token})).status,400);
});

test('an expired send reservation cannot replace or clear a newer challenge',async t=>{
    const stub=t.mock.method(globalThis,'fetch');
    for(const lateSuccess of [true,false]){
        const email='stale-'+lateSuccess+'@example.invalid';
        const reached=Promise.withResolvers(),delivery=Promise.withResolvers();
        stub.mock.mockImplementationOnce(()=>{reached.resolve();return delivery.promise;});
        const older=call({action:'request',email});
        await reached.promise;
        let newer;
        try {
            newer=await call({action:'request',email},'',61000);
            assert.equal(newer.status,200);
        } finally {
            delivery.resolve(lateSuccess?Response.json({id:crypto.randomUUID()}):new Response(null,{status:503}));
            const stale=await older;
            assert.equal(stale.status,lateSuccess?409:503);assert.equal(stale.headers.getSetCookie().length,0);
        }
        await verify(email,{cookie:cookieOf(newer,session.CHALLENGE_COOKIE),token:links.get(email)});
    }
});

test('acknowledged resends replace the old link',async()=>{
    const email='resend-accepted@example.invalid',original=await start(email),token=links.get(email);
    const sent=await call({action:'request',email},original.cookie,61000);
    assert.equal(sent.status,200);
    assert.equal((await call({action:'inspect-link',token},original.cookie,61000)).status,400);
    assert.equal((await call({action:'confirm-link',token:original.token},'',61000)).status,400);
    await verify(email,{cookie:cookieOf(sent,session.CHALLENGE_COOKIE),token:links.get(email)});
});

test('legacy sessions and eight-digit codes keep original wallet IDs, grants and closed-account markers',async()=>{
    const owner='historical-user',email='legacy@example.invalid',token='a'.repeat(64),nonce='b'.repeat(64),now=Date.now();
    await d.prepare('INSERT INTO accounts VALUES(?,0,?,?)').bind(owner,'old',now-500).run();
    await d.prepare('INSERT INTO demo_accounts VALUES(?,?,?,?)').bind(owner,email,'old terms',now-500).run();
    const hash=await session.digest('session/'+token);
    await d.prepare('INSERT INTO email_sessions VALUES(?,?,?,?)').bind(hash,owner,email,now+1000000).run();
    const legacyKey=await session.legacyEmailOwnerKey(email),code='01234567';
    const proof=await session.digest(JSON.stringify([nonce,legacyKey,code,false]));
    await d.prepare('INSERT INTO email_challenges VALUES(?,?,?,?,?,0)').bind(legacyKey,await session.digest('challenge/'+nonce),proof,now,now+600000).run();
    assert.deepEqual(await session.emailUser(session.SESSION_COOKIE+'='+token),{userId:owner,email});
    const stored=await d.prepare('SELECT email,policy,created_at FROM demo_accounts WHERE user_id=?').bind(owner).first();
    assert.equal(stored.email,await session.emailOwnerKey(email));assert.equal(stored.policy,'old terms');assert.equal(stored.created_at,now-500);
    assert.equal((await d.prepare('SELECT email FROM email_sessions WHERE token_hash=?').bind(hash).first()).email,'');
    const result=await call({action:'verify',email,code},session.CHALLENGE_COOKIE+'='+nonce);
    assert.equal(result.status,200);const verified=cookieOf(result,session.SESSION_COOKIE);
    assert.deepEqual(await session.emailUser(verified),{userId:owner,email});
    assert.equal((await wallet(verified)).available,2);

    const closed='previously-closed@example.invalid';
    await d.prepare('INSERT INTO closed_accounts VALUES(?,?)').bind(await session.legacyEmailOwnerKey(closed),now).run();
    const pending=await start(closed);
    const rejected=await call({action:'confirm-link',token:pending.token,switchFrom:email},verified);
    assert.equal(rejected.status,403);assert.match((await rejected.json()).error,/different verified email.*same network/);
    assert.deepEqual(await session.emailUser(verified),{userId:owner,email});
    assert.equal(await session.findEmailAccount(closed),null);
});

test('pending five-character codes and the links in those older messages keep their original single-use validity',async()=>{
    const nonce='2'.repeat(64),cookie=session.CHALLENGE_COOKIE+'='+nonce;
    const browser=await session.digest('challenge/'+nonce),now=Date.now(),code='A2F4P';
    for(const path of ['code','link','exhausted']){
        const email='old-'+path+'@example.invalid',address=await session.emailOwnerKey(email),token=session.randomSecret();
        const proof=JSON.stringify({code:await session.digest(JSON.stringify([nonce,address,code,false])),
            link:await session.digest('sign-in-link/'+token),contact:await encryptEmail(email,'challenge/'+browser),
            savePreview:false,guest:null,view:null});
        await d.prepare('INSERT INTO email_challenges VALUES (?,?,?,?,?,0)').bind(address,browser,proof,now,now+600000).run();
        const fromCode={action:'verify',email,code},fromLink={action:'confirm-link',token};
        assert.equal((await call(fromCode)).status,400);
        if(path==='exhausted'){
            for(let i=0;i<5;i++)assert.equal((await call({...fromCode,code:'WRONG'},cookie)).status,400);
        }else{
            const result=path==='link'?await call(fromLink):await call(fromCode,cookie);
            assert.equal(result.status,200);assert.equal((await wallet(cookieOf(result,session.SESSION_COOKIE))).email,email);
        }
        assert.equal((await call(fromCode,cookie)).status,400);assert.equal((await call(fromLink)).status,400);
    }
});

test('bounded maintenance encrypts dormant addresses and scrubs old sessions without changing ownership',async()=>{
    for(let i=0;i<4;i++) {
        const id='dormant-'+i,email=id+'@example.invalid';
        await d.prepare('INSERT INTO accounts VALUES(?,0,?,0)').bind(id,'old').run();
        await d.prepare('INSERT INTO demo_accounts VALUES(?,?,?,0)').bind(id,email,'terms').run();
        await d.prepare('INSERT INTO email_sessions VALUES(?,?,?,?)').bind('old-session-'+i,id,email,Date.now()+600000).run();
    }
    assert.deepEqual(await session.migrateLegacyEmails(2),{accounts:2,sessions:2});
    assert.deepEqual(await session.migrateLegacyEmails(2),{accounts:2,sessions:2});
    assert.deepEqual(await session.migrateLegacyEmails(2),{accounts:0,sessions:0});
    for(let i=0;i<4;i++)assert.equal(await session.accountEmail('dormant-'+i),'dormant-'+i+'@example.invalid');
});

test('encryption binds the owner, rotates the IV, and rejects missing or incorrect keys without issuing another wallet',async()=>{
    const email='person-0-0@example.invalid',owner=(await session.findEmailAccount(email)).user_id;
    const a=await encryptEmail(email,owner), b=await encryptEmail(email,owner);
    assert.notEqual(a,b);assert.equal(await decryptEmail(a,owner),email);
    await assert.rejects(()=>decryptEmail(a,'someone-else'));
    await assert.rejects(()=>decryptEmail(a.slice(0,-1)+(a.endsWith('0')?'1':'0'),owner));
    const key=environment.EMAIL_PRIVACY_KEY,before=await total('demo_accounts');
    try {
        delete environment.EMAIL_PRIVACY_KEY;
        assert.deepEqual(await (await call(null)).json(),{configured:false});
        assert.equal((await call({action:'request',email})).status,503);
        environment.EMAIL_PRIVACY_KEY='77'.repeat(32);
        assert.equal((await call({action:'request',email})).status,503);
        assert.equal(await total('demo_accounts'),before);
    } finally {environment.EMAIL_PRIVACY_KEY=key;}
    assert.equal(await session.accountEmail(owner),email);
});

test('scanner GET and inspection cannot grant a session; switching wallets requires explicit matching consent',async()=>{
    const email='cta@example.invalid', {cookie,token}=await start(email);
    const before=await total('email_sessions'), stored=(await d.prepare('SELECT * FROM email_challenges').all()).results;
    assert.ok(!JSON.stringify(stored).includes(token));assert.ok(!JSON.stringify(stored).includes(email));
    const scanned=await auth.GET(new Request('https://site.test/api/auth/email?confirm='+token));
    assert.equal(scanned.status,200);assert.equal(scanned.headers.getSetCookie().length,0);
    for(const header of ['',cookie,'']){
        const inspected=await call({action:'inspect-link',token},header);
        assert.deepEqual(await inspected.json(),{email});assert.equal(inspected.headers.getSetCookie().length,0);
    }
    assert.equal(await session.findEmailAccount(email),null);
    assert.equal(await total('email_sessions'),before);
    const otherEmail='other-wallet@example.invalid',other=await verify(otherEmail,await start(otherEmail));
    const otherDevice=await verify(otherEmail,await start(otherEmail));
    assert.deepEqual(await (await call({action:'inspect-link',token},other)).json(),{email,currentEmail:otherEmail});
    for(const switchFrom of [undefined,'unknown@example.invalid',true]){
        const rejected=await call({action:'confirm-link',token,switchFrom},other);
        assert.equal(rejected.status,409);assert.equal(rejected.headers.getSetCookie().length,0);
        assert.equal((await session.emailUser(other)).email,otherEmail);
    }
    assert.equal(await session.findEmailAccount(email),null);
    const accepted=await call({action:'confirm-link',token,switchFrom:otherEmail},other);
    assert.equal(accepted.status,200);assert.equal((await wallet(cookieOf(accepted,session.SESSION_COOKIE))).email,email);
    assert.equal(await session.emailUser(other),null);assert.equal((await wallet(otherDevice)).email,otherEmail);
    assert.equal((await call({action:'confirm-link',token})).status,400);
});

test('a confirmation link cannot attach a guest receipt from another browser identity',async()=>{
    const email='consented@example.invalid',origin=session.BROWSER_COOKIE+'='+'c'.repeat(64)+'; '+session.VIEW_COOKIE+'='+'d'.repeat(64);
    const other=session.BROWSER_COOKIE+'='+'e'.repeat(64)+'; '+session.VIEW_COOKIE+'='+'f'.repeat(64);
    const guest=await session.browserOwner(other),view=await session.browserViewKey(other);
    await d.prepare("INSERT INTO demo_previews(owner_key,user_id,lease_id,lease_until,selection,issued_at,payload) VALUES(?,NULL,?,0,'fixture',1,'{}')").bind(guest,view).run();
    const started=await call({action:'request',email,savePreview:true},origin);
    assert.equal(started.status,200);
    const confirmed=await call({action:'confirm-link',token:links.get(email)},cookieOf(started,session.CHALLENGE_COOKIE)+'; '+other);
    assert.equal(confirmed.status,200);assert.equal((await confirmed.json()).guestCopy,null);
    assert.equal((await d.prepare('SELECT user_id FROM demo_previews WHERE owner_key=?').bind(guest).first()).user_id,null);
});

test('closing a verified wallet revokes its pending sign-ins, in-flight resend and private exports',async t=>{
    const deletion=await import('../app/api/account/delete/route.ts');
    const exports=await import('../app/api/export/route.ts');
    const email='closing-wallet@example.invalid',otherEmail='retained-wallet@example.invalid';
    const active=await verify(email,await start(email)),other=await verify(otherEmail,await start(otherEmail));
    const otherPending=await start(otherEmail),pending=await start(email);
    const owner=(await session.emailUser(active)).userId,retained=(await session.emailUser(other)).userId;
    const seed=async(id,userId)=>d.prepare(`INSERT INTO research(id,user_id,request_key,question,instrument,days,created_at,policy_version)
        VALUES(?,?,'first','Synthetic market question','BTC',12,?,'fixture')`).bind(id,userId,Date.now()).run();
    await seed('closing-receipt',owner);
    await seed('retained-receipt',retained);

    async function records(cookie){
        const req=request(null,cookie,'export');
        return context.run({headers:req.headers},()=>exports.GET(req));
    }
    assert.equal((await records('')).status,401);
    assert.deepEqual((await (await records(active)).json()).records.map(r=>r.id),['closing-receipt']);
    assert.deepEqual((await (await records(other)).json()).records.map(r=>r.id),['retained-receipt']);

    const close=async (action,cookie=active)=>{
        const req=request({...action,understood:true},cookie,'account/delete');
        return context.run({headers:req.headers,mail:true},()=>deletion.POST(req));
    };
    let deletionToken;
    t.mock.method(globalThis,'fetch').mock.mockImplementationOnce(async(url,options)=>{
        const message=JSON.parse(options.body);
        assert.equal(message.subject,'Confirm deletion of your Necessity wallet');
        assert.deepEqual(message.to,[email]);
        deletionToken=message.text.match(/https:\/\/site\.test\/delete-account#confirm=([0-9a-f]{64})/)[1];
        return Response.json({id:crypto.randomUUID()});
    });
    const requested=await close({action:'request'});
    assert.equal(requested.status,200);assert.equal((await requested.json()).sent,true);
    assert.deepEqual(await (await close({action:'inspect-link',token:deletionToken},'')).json(),{email});
    assert.equal((await records(active)).status,200);
    const reached=Promise.withResolvers(),delivery=Promise.withResolvers();
    globalThis.fetch.mock.mockImplementationOnce(()=>{reached.resolve();return delivery.promise;});
    const resend=call({action:'request',email},pending.cookie,61000);
    await reached.promise;
    try{
        const closed=await close({action:'confirm-link',token:deletionToken},'');
        assert.equal(closed.status,200);assert.deepEqual(await closed.json(),{deleted:true});
        assert.equal((await records(active)).status,401);
        assert.equal(await session.findEmailAccount(email),null);
        assert.equal((await d.prepare('SELECT count(*) n FROM research WHERE user_id=?').bind(owner).first()).n,0);
        assert.deepEqual(await (await call(null,pending.cookie)).json(),{configured:true,pending:false});
    }finally{
        delivery.resolve(Response.json({id:crypto.randomUUID()}));
    }
    const late=await resend;
    assert.equal(late.status,409);assert.equal(late.headers.getSetCookie().length,0);
    assert.deepEqual((await (await records(other)).json()).records.map(r=>r.id),['retained-receipt']);
    assert.deepEqual(await (await call(null,otherPending.cookie)).json(),{configured:true,pending:true});
});
