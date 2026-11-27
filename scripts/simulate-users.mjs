// Run with Node 24.5+ and network access to the public data providers:
// node --use-env-proxy scripts/simulate-users.mjs [directory-for-public-feed-replay]
// This exercises real Request/Response handlers, models and SQL, without a live Site or wallet.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { context, noticeCount, publicReplay } from './qa/isolated-runtime.mjs';
import { DEMO_POLICY, evidenceGate } from '../lib/core/demo-policy.ts';
import { sha256 } from '../lib/core/analysis.ts';
import { answersFor, marketExplanation } from '../lib/core/result-explanation.ts';
import { catalog } from '../lib/collectibles/catalog.ts';

const origin='https://simulation.invalid';
const routes=Object.fromEntries(await Promise.all(['demo','trial','trial/explore','trial/markets','collectibles','commodities','events','geopolitics','societal'].map(async name=>
    [name,await import('../app/api/'+name+'/route.ts')])));
const folder=process.argv[2]?join(process.argv[2],new Date().toISOString().slice(0,10)):mkdtempSync(join(tmpdir(),'necessity-public-replay-'));
const feeds=publicReplay(folder);
const counters={users:0,requests:0,publicPriceReceipts:0,quotes:0,holds:0,guestOnly:0,declinedTerms:0,retries:0,
    noMailFallbacks:0,insufficientHistoricalScores:0,expired:0,unavailablePrices:0,ownershipChecks:0,returnVisits:0,invalidSelections:0,secondFieldVisits:0};
const publicSymbols=['ETH','GLD','SPY','AAPL'];
const targets=['epa-proposals','faa-proposals','world-m55','japan-m50'];
const freshIds=new Set();
async function call(api,body,{query='',status=200}={}) {
    const method=body===undefined?'GET':'POST';
    const request=new Request(origin+'/api/'+api+query,{method,headers:{
        Origin:origin,'Content-Type':'application/json',Cookie:'necessity-trial=same-shared-device'},
        ...(body===undefined?{}:{body:JSON.stringify(body)})});
    const response=await routes[api][method](request);
    const value=await response.json();
    counters.requests++;
    assert.equal(response.status,status,api+' '+query+' '+response.status+' '+(value.error??''));
    return value;
}
async function checkPrice(f,symbol) {
    assert.equal(f.instrument,symbol);
    assert.ok(f.lower>0 && f.lower<=f.estimate && f.estimate<=f.upper && f.referenceAt<=f.issuedAt && f.issuedAt<f.maturesAt);
    const {evidenceHash,...snapshot}=f;
    assert.equal(await sha256(snapshot),evidenceHash);
    const {cases,diagnostics}=f.backtest;
    assert.ok(cases.length>=12 && cases.every(c=>c.resolvesAt<=f.referenceAt));
    assert.equal(diagnostics.directionHits,cases.filter(c=>Math.sign(c.actual-c.reference)===Math.sign(c.ent.estimate-c.reference)).length);
    assert.deepEqual([...f.evidenceReview.numericalInputs].sort(),f.sources.map(s=>s.id).sort());
    assert.ok(f.sources.every(s=>s.latest<=f.referenceAt) && f.research.checks.length>=2);
    const explanation=marketExplanation(f);
    assert.ok(answersFor(explanation,'How accurate was it before?')[0].text.includes(String(cases.length)));
    assert.ok(answersFor(explanation,'SERI')[0].text.includes('unmeasured'));
    assert.ok(!freshIds.has(f.id)); freshIds.add(f.id);
}
async function preflight(api,body,options) {
    try {return await call(api,body,options);}
    catch(error) {
        if(!await feeds.retryUnavailable())throw error;
        return call(api,body,options);
    }
}
const gates=new Map();
for(const symbol of publicSymbols) {
    const {forecast}=await preflight('trial/explore',{instrument:symbol});
    await checkPrice(forecast,symbol);
    gates.set(symbol,evidenceGate(forecast.backtest.ent).eligible);
}
for(const target of targets) {
    const r=await preflight('events',undefined,{query:'?target='+target});
    assert.equal(r.target,target); assert.equal(r.cases,16);
}
const eligible=publicSymbols.find(s=>gates.get(s)), ineligible=publicSymbols.find(s=>!gates.get(s));
assert.ok(eligible && ineligible,'Choose a current set containing both an eligible and an ineligible real score for the wallet checks.');
feeds.seal();
counters.requests=0;
console.log(JSON.stringify({phase:'public-source-preflight',symbols:publicSymbols,eventSeries:targets,eligible,ineligible,...feeds.stats()}));
const fields=['markets','ETFs','world events','societal','collectibles'];
const fieldRuns=Object.fromEntries(fields.map(field=>[field,0]));
const fieldsWithAbstentions = {societal:0,collectibles:0};
const terms={accepted:true,policyVersion:DEMO_POLICY};
const demos=(input,options)=>call('demo',input,options);
const offline=fn=>context.run({...context.getStore(),offline:true},fn);
const guest=fn=>context.run({user:null},fn);
const wallet=()=>demos();
const otherUserChecks=[];
const badChoices=[
    ['commodities',undefined,{query:'?target=unlisted',status:400}],
    ['trial/explore',{instrument:'unlisted'},{status:400}],
    ['events',undefined,{query:'?target=unlisted',status:400}],
    ['societal',undefined,{query:'?country=unlisted&metric=income-gini',status:400}],
    ['collectibles',{id:'unlisted',sales:[],attested:false},{status:400}],
];
const publicPrice=async symbol=>{
    const {forecast}=await call('trial/explore',{instrument:symbol});
    await checkPrice(forecast,symbol);
    counters.publicPriceReceipts++;
};
function checkEmptySession(state) {
    assert.deepEqual([state.previous,state.forecast,state.copper],[null,null,0]);
}
async function explore(index) {
    const field=fields[index%fields.length],variant=Math.floor(index/fields.length);
    fieldRuns[field]++;
    if(field==='ETFs') {
        const symbol=variant%2?'GLD':'SPY';
        const listing=await call('trial/markets');
        assert.ok(listing.markets.some(m=>m.symbol===symbol&&m.group==='etfs'));
        await publicPrice(symbol);
    } else if(field==='markets' && variant%3!==0) {
        await publicPrice(variant%3===1?'ETH':'AAPL');
    } else if(field==='markets') {
        const id=['gold','silver','copper','wheat'][Math.floor(variant/3)%4];
        const r=await offline(()=>call('commodities',undefined,{query:'?target='+id}));
        assert.equal(r.id,id); assert.ok(r.referenceMonth<r.targetMonth && r.lower>0 && r.lower<=r.upper);
        assert.ok(r.count>=12 && r.hits>=0 && r.hits<=r.count && r.baselineMape>=0);
    } else if(field==='world events' && variant%3!==0) {
        const target=targets[variant%targets.length];
        const r=await call('events',undefined,{query:'?target='+target});
        assert.equal(r.target,target); assert.equal(r.cases,16);
        assert.ok(r.observedEnd<r.targetStart && r.observed>0 && r.mae>=0 && r.previousWeekMae>=0);
    } else if(field==='world events') {
        const region=['GLOBAL','SAU','CHN','USA'][Math.floor(variant/3)%4];
        const r=await offline(()=>call('geopolitics',undefined,{query:'?region='+region}));
        assert.equal(r.region,region); assert.equal(r.cases,36); assert.ok(r.latest<r.target && r.analogs.length===12);
        assert.ok(r.flatMae>=0 && r.context.length===2);
    } else if(field==='societal') {
        const country=['SAU','BRA','USA','JPN','GBR','CHN','IND','ARE'][variant%8];
        const metric=['labor-parity','income-gini','bottom-fifth','representation'][Math.floor(variant/3)%4];
        const r=await offline(()=>call('societal',undefined,{query:'?country='+country+'&metric='+metric}));
        assert.equal(r.country,country); assert.equal(r.metric,metric); assert.ok(r.sourceUrl && r.fallback);
        if(r.estimate===null) {assert.ok(r.reason);fieldsWithAbstentions.societal++;}
        else {assert.ok(Number.isFinite(r.estimate) && r.validation.cases.length>=6 && r.targetYear>r.latest.year);}
    } else {
        const target=catalog[variant%catalog.length];
        const r=await call('collectibles',{id:target.id,sales:[],attested:false});
        assert.deepEqual(r.sales.map(s=>s.lot).sort(),target.sales.map(s=>s.lot).sort());
        assert.ok(r.sales.every(s=>s.usd>0 && s.origin==='archive'));
        if(r.estimate===null)fieldsWithAbstentions.collectibles++;
        else assert.ok(r.estimate>0 && r.dates>=3);
    }
}
async function journey(index) {
    const user={userId:'sim-'+index,email:'visitor-'+index+'@example.invalid'};
    // Twenty users take each path, spread evenly across the five public fields.
    const path=Math.floor(index/fields.length)%10;
    await guest(async()=>{
        checkEmptySession(await call('trial'));
        await demos(undefined,{status:401});
        if(index%4===0) {
            const rejection=await call(...badChoices[index%fields.length]);
            assert.equal(typeof rejection.error,'string');counters.invalidSelections++;
        }
        await explore(index);
        if(path===7) {
            await explore(index+1);counters.secondFieldVisits++;
        }
    });
    if(path===0) {counters.guestOnly++;counters.users++;return;}
    await context.run({user,mail:path===8},async()=>{
        const initial=await wallet();
        assert.equal(initial.enrolled,false);assert.equal(initial.email,user.email);assert.deepEqual(initial.forecasts,[]);
        if(path===1) {
            await demos({action:'enroll',accepted:false,policyVersion:DEMO_POLICY},{status:400});
            await demos({action:'enroll',accepted:true,policyVersion:'retired'},{status:400});
            assert.equal((await wallet()).available,0);counters.declinedTerms++;return;
        }
        const initialWallet=await demos({action:'enroll',...terms});
        assert.equal(initialWallet.available,2);
        assert.equal((await demos({action:'enroll',...terms})).available,2);
        if(path===9) {
            // An outage for an uncached instrument must leave the wallet available for a retry.
            await offline(()=>demos({action:'quote',instrument:'IWM'},{status:503}));
            assert.equal((await wallet()).available,2);counters.unavailablePrices++;return;
        }
        const instrument=path===2?ineligible:eligible;
        const quote=await demos({action:'quote',instrument});counters.quotes++;
        assert.equal(quote.instrument,instrument); assert.equal(quote.eligible,path!==2);
        assert.equal(quote.estimate,undefined);assert.ok(quote.referenceAt<quote.maturesAt);
        if(path===2) {
            await demos({action:'confirm',id:quote.id,...terms,delivery:'wallet'},{status:409});
            assert.equal((await wallet()).available,2);counters.insufficientHistoricalScores++;return;
        }
        const confirm={action:'confirm',id:quote.id,...terms,delivery:path===8?'email':'wallet'};
        if(path===3) {
            await context.run({...context.getStore(),offset:quote.expiresAt-Date.now()+100},()=>demos(confirm,{status:409}));
            assert.equal((await wallet()).available,2);counters.expired++;return;
        }
        if(path===4) {
            await demos({...confirm,accepted:false},{status:400});
            await demos({...confirm,delivery:null},{status:400});
            assert.equal((await wallet()).available,2);
        }
        if(path===5) {
            await demos({...confirm,delivery:'email'},{status:503});
            assert.equal((await wallet()).available,2); counters.noMailFallbacks++;
        }
        const confirmations=await Promise.all(Array.from({length:path===6?2:1},()=>demos(confirm)));
        const [state]=confirmations; counters.holds++;
        assert.equal(state.email,user.email);
        assert.deepEqual([state.held,state.available,state.consumed],[1,1,0]);
        assert.equal(state.forecasts.length,1);
        assert.equal(state.forecasts[0].id,quote.id);
        assert.equal(state.forecasts[0].emailStatus,path===8?'queued':'wallet_only');
        await checkPrice(state.forecasts[0].forecast,instrument);
        if(path===6) {
            assert.deepEqual(confirmations[1],state);counters.retries++;
        }
        await guest(async()=>{await demos(undefined,{status:401});checkEmptySession(await call('trial'));});
        await context.run({user},async()=>{
            const returned=await wallet();
            assert.equal(returned.email,user.email);assert.equal(returned.forecasts.length,1);
            assert.equal(returned.forecasts[0].forecast.evidenceHash,state.forecasts[0].forecast.evidenceHash);
            counters.returnVisits++;
        });
        otherUserChecks.push({owner:index,id:quote.id});
    });
    counters.users++;
}

try {
    const started=performance.now();
    const cohorts=[];
    for(let cohort=0;cohort<4;cohort++) {
        const before=counters.requests,from=cohort*50;
        for(let i=from;i<from+50;i+=5) {
            await Promise.all(Array.from({length:5},(_,n)=>journey(i+n)));
        }
        cohorts.push({users:50,handlerRequests:counters.requests-before});
    }
    for(const {owner,id} of otherUserChecks) {
        const peer=owner<199?owner+1:owner-1;
        const user={userId:'sim-'+peer,email:'visitor-'+peer+'@example.invalid'};
        await context.run({user},async()=>{
            const prior=await wallet();
            assert.ok(prior.forecasts.every(f=>f.id!==id));
            await demos({action:'confirm',id,...terms,delivery:'wallet'},{status:409});
            const after=await wallet();
            assert.deepEqual(after,prior);
            counters.ownershipChecks++;
        });
    }
    const totals={enrolled:0,available:0,held:0,consumed:0};
    const ownedIds=new Map(otherUserChecks.map(row=>[row.owner,row.id]));
    await Promise.all(Array.from({length:200},async(_,i)=>{
        const user={userId:'sim-'+i,email:'visitor-'+i+'@example.invalid'};
        const state=await context.run({user},wallet);
        assert.deepEqual(state.forecasts.map(f=>f.id),ownedIds.has(i)?[ownedIds.get(i)]:[]);
        assert.equal(state.email,user.email);
        assert.equal(state.available+state.held+state.consumed,state.enrolled?2:0);
        assert.equal(state.held,state.forecasts.length);
        if(state.enrolled)totals.enrolled++;
        for(const key of ['available','held','consumed'])totals[key]+=state[key];
    }));
    assert.deepEqual(totals,{enrolled:160,available:220,held:100,consumed:0});
    assert.equal(counters.users,200);
    assert.equal(counters.guestOnly,20); assert.equal(counters.holds,100);
    assert.equal(counters.ownershipChecks,counters.holds);
    assert.equal(noticeCount(),20); // Only the simulated email-opt-in cohort queued reminders.
    assert.equal(feeds.stats().attemptsOutsideRecording,0);
    console.log(JSON.stringify({...counters,cohorts,fieldRuns,fieldsWithAbstentions,totals,queuedConsentedReminders:noticeCount(),
        realEmailsSent:0,maxConcurrentJourneys:5,simultaneousWalletReads:200,elapsedSeconds:Math.round((performance.now()-started)/100)/10,...feeds.stats()}));
} finally { if(!process.argv[2])rmSync(folder,{recursive:true,force:true}); }
