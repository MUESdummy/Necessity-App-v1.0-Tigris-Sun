// Node 24.5+: node --use-env-proxy scripts/simulate-users.mjs [public-recording-directory]
// Only published data are fetched during preflight. All 200 journeys then use real handlers
// with isolated in-memory SQLite and a local test mailbox. No customer data or live writes.
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {context,noticeCount,publicReplay} from './qa/isolated-runtime.mjs';
import {DEMO_POLICY} from '../lib/core/demo-policy.ts';
import {sha256} from '../lib/core/analysis.ts';

const names=['demo','demo/preview','trial/explore','trial/markets','events','commodities','weather','sky','economic-outlook','geopolitics','auth/email'];
const routes=Object.fromEntries(await Promise.all(names.map(async name=>[name,await import('../app/api/'+name+'/route.ts')])));
const origin='https://simulation.invalid';
const folder=process.argv[2]?join(process.argv[2],new Date().toISOString().slice(0,10)):mkdtempSync(join(tmpdir(),'necessity-public-replay-'));
const feeds=publicReplay(folder);
const visitor=n=>({jar:new Map(),persistent:new Set(),email:'visitor-'+n+'@example.invalid'});
const counters={requests:0,users:0,guestResults:0,restoredAfterSignIn:0,declinedPreviewSave:0,freshAfterClose:0,replays:0,blockedSecondResults:0,
    invalidChoices:0,recoveredOutages:0,sourceAbstentions:0,concurrentChoices:0,declinedTerms:0,verifiedWallets:0,eligibleQuotes:0,
    ineligibleQuotes:0,expiredQuotes:0,confirmed:0,duplicateConfirms:0,ownershipChecks:0,emailOptIns:0,restoredJobs:0,independentPreviews:0,secondReservations:0,doubleSpendBlocks:0,previewTransfersWithTwoCredits:0};

async function call(v,path,{body,mail=false,offline=false,offset=0}={}) {
    const method=body===undefined?'GET':'POST',target=path.split('?')[0];
    const headers=new Headers({'Content-Type':'application/json',Origin:origin,Cookie:[...v.jar].map(e=>e.join('=')).join('; ')});
    const req=new Request(origin+'/api/'+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
    const res=await context.run({visitor:v,headers,mail,offline,offset},()=>routes[target][method](req));
    for(const cookie of res.headers.getSetCookie()){
        assert.ok(cookie.includes('HttpOnly')&&cookie.includes('Secure'));
        const pair=cookie.split(';')[0],sep=pair.indexOf('=');
        const name=pair.slice(0,sep);
        if(cookie.includes('Max-Age=0')){v.jar.delete(name);v.persistent.delete(name);}
        else {v.jar.set(name,pair.slice(sep+1));if(cookie.includes('Max-Age='))v.persistent.add(name);else v.persistent.delete(name);}
    }
    counters.requests++;return {status:res.status,data:await res.json()};
}
function expect(res,status){assert.equal(res.status,status,'Expected HTTP '+status+', received '+res.status+' '+(res.data?.error??''));return res.data;}
const preview=async v=>expect(await call(v,'demo/preview'),200).preview;
async function start(v){assert.equal(await preview(v),null);assert.ok(v.jar.size>=1);}
async function signIn(v,{wrong=false,savePreview=false}={}) {
    expect(await call(v,'auth/email',{body:{action:'request',email:v.email,savePreview},mail:true}),200);
    const code=v.inbox;assert.ok(code);delete v.inbox;
    if(wrong)expect(await call(v,'auth/email',{body:{action:'verify',email:v.email,savePreview,code:code==='00000000'?'00000001':'00000000'}}),400);
    expect(await call(v,'auth/email',{body:{action:'verify',email:v.email,savePreview,code}}),200);
    assert.equal(expect(await call(v,'demo'),200).email,v.email);
}
const market=symbol=>({name:symbol,path:'trial/explore',body:{instrument:symbol},type:'market'});
const topic=(name,path,type)=>({name,path,type,body:{}});
const choices=[
    ...['ETH','BTC','AVAX','DOGE','NEAR','LTC','SOL','BCH','ADA','LINK','SPY','AAPL','GLD','CSPX.L','1306.T','2800.HK','IOZ.AX','XIU.TO','EIMI.L','2828.HK'].map(market),
    topic('Japan earthquakes','events?target=japan-m50','events'),
    topic('US environmental proposals','events?target=epa-proposals','events'),
    topic('Riyadh heat','weather?target=riyadh','weather'),
    topic('Sydney heat','weather?target=sydney','weather'),
    topic('Moon phases','sky?target=moon','moon'),
    topic('Sunspots','sky?target=sunspots','solar'),
    topic('Suez Canal shipping','geopolitics?route=suez','shipping'),
    topic('Gold','commodities?target=gold','commodity'),
    topic('Silver','commodities?target=silver','commodity'),
    topic('Brent crude oil','commodities?target=brent','commodity'),
    {name:'Brazil economic outlook',path:'economic-outlook',type:'economy',body:{country:'BRA'}},
    {name:'Canada economic outlook',path:'economic-outlook',type:'economy',body:{country:'CAN'}},
    {name:'Swiss economic outlook',path:'economic-outlook',type:'economy',body:{country:'CHE'}},
];
function validateMonthlyDynamics(d,referenceMonth){
    assert.ok(d && d.stateMonth===referenceMonth && d.trainingFrom<d.trainingThrough && d.trainingThrough<d.stateMonth);
    assert.equal(d.trainingMonths,120);assert.equal(d.nullRuns,64);assert.equal(d.nullBlockMonths,2);
    assert.equal(d.halfLifeMonths,3);assert.ok(d.threshold>1 && d.support>0 && d.disruption>0);
    const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,'Monthly state must reproduce from its receipt.');
    const labels=d.familyScores.map(f=>f.label),scores=d.familyScores.map(f=>f.score);
    assert.ok(labels.length>=3 && new Set(labels).size===labels.length && scores.every(Number.isFinite));
    close(d.support,.2+scores.reduce((sum,score)=>sum+Math.max(0,score),0)/(3*scores.length));
    close(d.tau,d.support/(d.disruption+.05));close(d.margin,d.tau-d.threshold);
    const retain=2**(-1/d.halfLifeMonths);
    close(d.persistence,retain*d.previousPersistence+(1-retain)*Math.tanh(d.margin));
    assert.ok(Math.abs(d.persistence)<=1 && Math.abs(d.previousPersistence)<=1);
    assert.ok(Number.isInteger(d.monthsAbove) && d.monthsAbove>=0 && (d.monthsAbove>0)===(d.tau>=d.threshold));
    assert.ok(Number.isInteger(d.crossingsLast12) && d.crossingsLast12>=0 && d.crossingsLast12<=12);
    assert.ok(labels.includes(d.neutralizedFamily.label));close(d.neutralizedFamily.change,d.neutralizedFamily.tau-d.tau);
}
async function validate(c,r){
    const comparison=(c.type==='market'?r.forecast:r).publicConsensus;
    assert.ok(['matched','unavailable','inapplicable'].includes(comparison?.status),'Missing public comparison for '+c.name);
    if(comparison.status==='matched'){
        assert.ok(comparison.source.url.startsWith('https://') && comparison.source.vintage && comparison.explanation);
        assert.ok(Math.abs(comparison.estimate-comparison.panelMean-comparison.differencePoints)<1e-9);
    }
    if(c.type==='market'){
        const f=r.forecast;assert.equal(f.instrument,c.name);
        assert.ok(f.lower>0 && f.lower<=f.estimate && f.estimate<=f.upper && f.referenceAt<=f.issuedAt && f.issuedAt<f.maturesAt);
        const {evidenceHash,...snapshot}=f;assert.equal(await sha256(snapshot),evidenceHash);
        assert.ok(f.backtest.cases.length>=12 && f.backtest.cases.every(t=>t.resolvesAt<=f.referenceAt));
        assert.deepEqual([...f.evidenceReview.numericalInputs].sort(),f.sources.map(s=>s.id).sort());
    }else if(c.type==='events'){assert.ok(r.observed>0 && r.observedEnd<r.targetStart && r.cases>=52 && r.lower<=r.upper);}
    else if(c.type==='weather'){assert.equal(r.days.length,7);assert.ok(r.days.every(d=>r.kind==='met'?Number.isFinite(d.low)&&d.high>=d.low&&d.precipitation>=0:Number.isFinite(d.american)&&Number.isFinite(d.european)&&Number.isFinite(d.threshold)));}
    else if(c.type==='moon'){assert.equal(r.phases.length,4);assert.ok(r.phases.every((p,i)=>i===0||r.phases[i-1].at<p.at));}
    else if(c.type==='solar'){assert.ok(r.lower<=r.upper && Number.isFinite(r.estimate));}
    else if(c.type==='shipping'){assert.ok(r.shipping.cases>=104 && r.shipping.lower<=r.shipping.upper && r.shipping.observedEnd<r.shipping.targetStart);assert.equal(r.shipping.route,'suez');}
    else if(c.type==='commodity'){
        assert.equal(r.id,new URL(c.path,origin).searchParams.get('target'));
        assert.ok(r.referenceMonth<r.targetMonth && r.lower>0 && r.upper>=r.lower && r.count>=12);
        assert.equal(r.rangeHits,r.cases.filter(row=>row.actual>=row.lower && row.actual<=row.upper).length);
        if(r.id==='gold')assert.ok(r.precision,'A new gold issue must include its evaluated narrower band.');
        if(r.precision){
            const p=r.precision;
            validateMonthlyDynamics(p.entDynamics,r.referenceMonth);
            assert.ok(p.lower>0 && p.lower<=p.estimate && p.estimate<=p.upper);
            assert.ok(Math.abs((p.upper-p.lower)-p.width)<1e-6);
            assert.equal(p.count,p.cases.length);
            assert.ok(p.cases.every(row=>row.origin<row.target && row.target<=r.referenceMonth));
            assert.equal(p.hits,p.cases.filter(row=>row.actual>=row.lower && row.actual<=row.upper).length);
            const measuredRate=100*p.hits/p.count;
            assert.ok(0<=p.confidenceLow && p.confidenceLow<=measuredRate && measuredRate<=p.confidenceHigh && p.confidenceHigh<=100);
            if(r.id==='gold'){
                assert.ok(Math.abs(p.width-r.reference*.09)<=2,'Gold band width must scale with the reference price.');
                const unchangedHits=p.cases.filter(row=>row.actual>=Math.floor(row.reference*.955) && row.actual<=Math.ceil(row.reference*1.045)).length;
                assert.equal(p.baselineHits,unchangedHits,'The unchanged-price comparison must use the same gold band.');
            }
        }
    }
    else if(c.type==='economy'){
        assert.equal(r.code,c.body.country);assert.ok(r.outlook && r.sources.length>=3);
        if(comparison.status==='matched'){
            assert.equal(comparison.estimate,r.outlook.estimate);
            assert.equal(comparison.period,String(r.outlook.targetYear));
            assert.equal(comparison.ent.estimate,r.outlook.calls.structural);
            assert.equal(comparison.ent.issuedMethod,r.outlook.selected);
            assert.ok(Math.abs(comparison.ent.estimate-comparison.panelMean-comparison.ent.differencePoints)<1e-9);
        }
    }
}
const issue=(v,c,options={})=>call(v,c.path,{body:c.body,...options});
const verified=[],gates=new Map(),unavailable=[];
const fieldRuns={};
async function capture(c,i){
    const v=visitor('capture-'+i);await start(v);
    const res=await issue(v,c);
    if([422,503].includes(res.status)){
        assert.equal(typeof res.data.error,'string');assert.equal(await preview(v),null);
        unavailable.push({selection:c.name,status:res.status,reason:res.data.error});return;
    }
    const r=expect(res,200);await validate(c,r);verified.push(c);
    if(c.type==='market'){
        const cases=r.forecast.backtest.cases;
        const passed=cases.filter(({ent,actual})=>actual>=ent.lower && actual<=ent.upper && Math.abs(ent.estimate-actual)<=0.12*ent.estimate);
        gates.set(c.name,100*passed.length>=70*cases.length);
    }
}
const terms={accepted:true,policyVersion:DEMO_POLICY};
async function issueAndReplay(v,c){
    const result=expect(await issue(v,c),200);await validate(c,result);
    fieldRuns[c.name]=(fieldRuns[c.name]??0)+1;counters.guestResults++;
    assert.deepEqual((await preview(v)).result,result);
    assert.deepEqual(expect(await issue(v,c),200),result);counters.replays++;
    const other=verified.find(x=>x!==c);
    const blocked=expect(await issue(v,other),409);assert.equal(blocked.code,'DEMO_USED');counters.blockedSecondResults++;
    return result;
}
async function racePrequalifiedQuotes(symbols){
    if(symbols.length<2)return {tested:false,availableEligibleMarkets:symbols.length};
    const selections=[symbols[0],symbols[1],symbols[2]??symbols[0]];
    const devices=[visitor('reservation-race'),visitor('reservation-race')];
    for(const device of devices){await start(device);await signIn(device);}
    const quotes=[];
    for(const [index,symbol] of selections.entries()){
        const response=await call(devices[index%2],'demo',{body:{action:'quote',instrument:symbol},offset:index*6000});
        const quote=expect(response,200);assert.equal(quote.eligible,true);quotes.push(quote);
    }
    assert.equal(new Set(quotes.map(q=>q.id)).size,3);
    const attempts=await Promise.all(quotes.map((q,index)=>call(devices[index%2],'demo',{
        body:{action:'confirm',id:q.id,delivery:'wallet',accepted:true,policyVersion:q.policyVersion},offset:12000
    })));
    assert.deepEqual(attempts.map(a=>a.status).sort(),[200,200,409]);
    const expected=quotes.filter((_,index)=>attempts[index].status===200).map(q=>q.id).sort();
    for(const device of devices){
        const wallet=expect(await call(device,'demo'),200);
        assert.deepEqual([wallet.available,wallet.held,wallet.jobs.map(j=>j.id).sort()],[0,2,expected]);
    }
    return {tested:true,submitted:3,distinctMarketWindows:new Set(selections).size,held:2,blocked:1};
}
async function walletJourney(v,i){
    await signIn(v,{wrong:i%3===0});
    const startingWallet=expect(await call(v,'demo'),200);
    assert.deepEqual([startingWallet.enrolled,startingWallet.available,startingWallet.held,startingWallet.consumed],[true,2,0,0]);
    const enroll=body=>call(v,'demo',{body:{action:'enroll',...terms,...body}});
    if(i%5===0){expect(await enroll({accepted:false}),400);assert.equal(expect(await call(v,'demo'),200).available,2);counters.declinedTerms++;}
    assert.equal(expect(await enroll({}),200).available,2);
    assert.equal(expect(await enroll({}),200).available,2);counters.verifiedWallets++;
    const eligible=[...gates].find(s=>s[1]),ineligible=[...gates].find(s=>!s[1]);
    const candidate=(i%4===0?ineligible:eligible)??eligible??ineligible;
    assert.ok(candidate,'At least one market must produce a real receipt.');
    const q=expect(await call(v,'demo',{body:{action:'quote',instrument:candidate[0]}}),200);
    assert.equal(q.eligible,candidate[1]);assert.equal(q.estimate,undefined);
    const confirm={action:'confirm',id:q.id,accepted:true,policyVersion:q.policyVersion,delivery:'wallet'};
    if(!q.eligible){
        expect(await call(v,'demo',{body:confirm}),409);counters.ineligibleQuotes++;
        assert.equal(expect(await call(v,'demo'),200).available,2);return;
    }
    counters.eligibleQuotes++;
    if(i%7===0){
        expect(await call(v,'demo',{body:confirm,offset:q.expiresAt-Date.now()+100}),409);counters.expiredQuotes++;return;
    }
    expect(await call(v,'demo',{body:{...confirm,accepted:false}}),400);
    expect(await call(v,'demo',{body:{...confirm,delivery:'email'}}),503);
    assert.equal(expect(await call(v,'demo'),200).available,2);
    const mail=i%5===1;
    const confirmed={...confirm,delivery:mail?'email':'wallet'};
    const state=expect(await call(v,'demo',{body:confirmed,mail}),200);
    assert.deepEqual([state.available,state.held,state.forecasts.length,state.jobs.length],[1,1,0,1]);
    const [job]=state.jobs;
    assert.equal(job.id,q.id);assert.equal(job.instrument,q.instrument);assert.equal(job.maturesAt,q.maturesAt);
    assert.equal(job.status,'researching');assert.equal(job.delivery,confirmed.delivery);
    assert.ok(job.minimumResearchMs>=600000);assert.ok(job.activeResearchMs<job.minimumResearchMs);
    for(const key of ['estimate','payload','consensus','forecast','evidenceHash'])assert.equal(job[key],undefined);
    counters.confirmed++;if(mail)counters.emailOptIns++;
    const repeat=expect(await call(v,'demo',{body:confirmed,mail}),200);
    assert.deepEqual([repeat.available,repeat.held,repeat.jobs.length,repeat.jobs[0].startedAt],[1,1,1,job.startedAt]);
    counters.duplicateConfirms++;
    const peer=visitor('peer-'+i);await start(peer);await signIn(peer);expect(await call(peer,'demo',{body:{action:'enroll',...terms}}),200);
    expect(await call(peer,'demo',{body:confirm}),409);
    const peerWallet=expect(await call(peer,'demo'),200);
    assert.deepEqual([peerWallet.jobs,peerWallet.forecasts],[[],[]]);counters.ownershipChecks++;
    assert.equal((await preview(v)),null);
    const freeSelection=verified.find(x=>x.type==='events')??verified[0];
    const freeResult=expect(await issue(v,freeSelection),200);await validate(freeSelection,freeResult);
    assert.equal(expect(await call(v,'demo'),200).available,1);counters.independentPreviews++;
    const jobIds=[q.id];
    const secondMarket=[...gates].find(([symbol,pass])=>pass&&symbol!==q.instrument);
    if(secondMarket && i%2===0){
        const secondQuote=expect(await call(v,'demo',{body:{action:'quote',instrument:secondMarket[0]},offset:6000}),200);
        assert.equal(secondQuote.eligible,true);
        const secondConfirmation={...confirmed,id:secondQuote.id,delivery:'wallet'};
        const otherDevice=visitor(i);await start(otherDevice);await signIn(otherDevice);
        const attempts=await Promise.all([call(v,'demo',{body:secondConfirmation,offset:6000}),call(otherDevice,'demo',{body:secondConfirmation,offset:6000})]);
        for(const attempt of attempts){
            const next=expect(attempt,200);
            assert.deepEqual([next.available,next.held,next.jobs.length],[0,2,2]);
        }
        jobIds.push(secondQuote.id);counters.secondReservations++;
        expect(await call(v,'demo',{body:{action:'quote',instrument:q.instrument},offset:12000}),409);counters.doubleSpendBlocks++;
    }
    expect(await call(v,'auth/email',{body:{action:'logout'}}),200);
    const returning=visitor(i);await start(returning);await signIn(returning);
    const restored=expect(await call(returning,'demo'),200);
    assert.deepEqual([restored.jobs.map(j=>j.id).sort(),restored.available,restored.held,restored.forecasts.length],[jobIds.sort(),2-jobIds.length,jobIds.length,0]);
    assert.deepEqual((await preview(returning)).result,freeResult);
    counters.restoredJobs++;
}
async function journey(i){
    const v=visitor(i), cohort=Math.floor(i/50),c=verified[i%verified.length];await start(v);
    if(cohort===2){await walletJourney(v,i);counters.users++;return;}
    if(i%4===0){
        expect(await call(v,'weather?target=custom&lat=91&lon=0',{body:{}}),400);
        assert.equal(await preview(v),null);counters.invalidChoices++;
    }
    if(cohort===3){
        if(unavailable.length && i%4===0) {
            const a=unavailable[i%unavailable.length];
            expect(await issue(v,choices.find(c=>c.name===a.selection)),a.status);
            assert.equal(await preview(v),null);counters.sourceAbstentions++;
        }
        expect(await call(v,'weather?target=custom&lat=24.72&lon=46.64',{body:{},offline:true}),503);
        assert.equal(await preview(v),null);counters.recoveredOutages++;
        if(i%3===0){
            const [a,b]=await Promise.all([issue(v,c),issue(v,c)]);
            assert.ok([a,b].some(r=>r.status===200));
            assert.ok([a,b].every(r=>r.status===200||(r.status===409&&r.data.code==='DEMO_BUSY')));
            counters.concurrentChoices++;
        }
    }
    const result=await issueAndReplay(v,c);
    if(cohort===0){
        for(const key of v.jar.keys())if(!v.persistent.has(key))v.jar.delete(key);
        await start(v);expect(await issue(v,c),409);counters.freshAfterClose++;
    }
    if(cohort===1){
        if(i%3===0){expect(await call(v,'auth/email',{body:{action:'request',email:v.email}}),503);assert.deepEqual((await preview(v)).result,result);}
        const savePreview=i%5!==0;
        await signIn(v,{wrong:i%4===0,savePreview});
        assert.equal(expect(await call(v,'demo'),200).available,2);counters.previewTransfersWithTwoCredits++;
        assert.deepEqual((await preview(v))?.result??null,savePreview?result:null);
        expect(await call(v,'auth/email',{body:{action:'logout'}}),200);await start(v);
        const secondBrowser=visitor(i);await start(secondBrowser);await signIn(secondBrowser);
        assert.equal(expect(await call(secondBrowser,'demo'),200).available,2);
        assert.deepEqual((await preview(secondBrowser))?.result??null,savePreview?result:null);
        if(savePreview){counters.restoredAfterSignIn++;const other=verified.find(x=>x!==c);expect(await issue(secondBrowser,other),409);}
        else counters.declinedPreviewSave++;
    }
    const stranger=visitor('stranger-'+i);await start(stranger);assert.equal(await preview(stranger),null);counters.ownershipChecks++;
    counters.users++;
}
try{
    const menu=expect(await call(visitor('menu'),'trial/markets'),200).markets;
    assert.ok(menu.some(m=>m.symbol==='CSPX.L'&&m.group==='etfs')&&menu.some(m=>m.symbol==='1306.T'));
    const measured=menu.filter(m=>typeof m.medianDailyTurnoverUsd==='number');
    assert.ok(measured.every((m,i)=>!i||measured[i-1].medianDailyTurnoverUsd>=m.medianDailyTurnoverUsd));
    for(let i=0;i<choices.length;i+=3){await Promise.all(choices.slice(i,i+3).map((c,k)=>capture(c,i+k)));}
    assert.ok(verified.some(c=>c.name==='Gold'),'Fresh Gold forecast unavailable in simulation.');
    for(const required of ['market','events','weather','moon','commodity'])assert.ok(verified.some(c=>c.type===required),'No verified '+required+' data.');
    verified.sort((a,b)=>choices.indexOf(a)-choices.indexOf(b));feeds.seal();counters.requests=0;
    const eligibleMarkets=[...gates].filter(([,pass])=>pass).map(([symbol])=>symbol);
    console.log(JSON.stringify({captured:verified.map(c=>c.name),eligibleMarkets,unavailable,...feeds.stats()}));
    const threeWayReservation=await racePrequalifiedQuotes(eligibleMarkets);
    counters.requests=0;
    const cohorts=[];
    for(let k=0;k<4;k++){
        const n=counters.requests;
        for(let i=50*k;i<50*(k+1);i+=5)await Promise.all(Array.from({length:5},(_,j)=>journey(i+j)));
        cohorts.push({users:50,requests:counters.requests-n});console.log(JSON.stringify({cohort:k+1,...cohorts.at(-1)}));
    }
    assert.equal(counters.users,200);assert.equal(counters.guestResults,150);
    assert.equal(counters.restoredAfterSignIn,40);assert.equal(counters.declinedPreviewSave,10);
    assert.equal(counters.freshAfterClose,50);assert.equal(counters.recoveredOutages,50);
    assert.equal(counters.restoredJobs,counters.confirmed);assert.equal(counters.previewTransfersWithTwoCredits,50);
    assert.equal(counters.independentPreviews,counters.confirmed);assert.equal(counters.doubleSpendBlocks,counters.secondReservations);
    assert.equal(noticeCount(),0,'Pending research should not queue issuance or settlement messages.');
    assert.equal(feeds.stats().attemptsOutsideRecording,0);
    console.log(JSON.stringify({result:'passed',...counters,cohorts,fieldRuns,threeWayReservation,unavailable,realEmailsSent:0,...feeds.stats()}));
} finally {if(!process.argv[2])rmSync(folder,{recursive:true,force:true});}
