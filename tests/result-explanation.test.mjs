import test from 'node:test';
import assert from 'node:assert/strict';
import { answersFor, marketExplanation, eventExplanation, resultQuestions } from '../lib/core/result-explanation.ts';
import { manuscriptSources } from '../lib/core/financial-evidence-review.ts';
import { eventEstimate, EVENT_DAYS } from '../lib/core/event-count.ts';
import { withinResearchBudget } from '../lib/server/research-deadline.ts';
import { boundedText } from '../lib/server/response-size.ts';

test('event answers use this specific source, counted target, recorded benchmark and time window',()=>{
    const r={...eventEstimate(Array(EVENT_DAYS).fill(1)),target:'faa-proposals',issuedAt:'2026-11-27',observedStart:'2026-06-11',observedEnd:'2026-11-26',
        latestEvent:'2026-11-25',targetStart:'2026-11-28',targetEnd:'2026-12-04',source:'Federal Register',sourceUrl:'https://www.federalregister.gov/'};
    const e=eventExplanation(r);
    assert.match(e.summary,/7 notices about proposed rules/);
    assert.match(e.assumptions,/testable adaptation/);
    assert.match(answersFor(e,'What agency did you use?')[0].text,/US aviation rules · FAA/);
    assert.match(answersFor(e,'how accurate was it?')[0].text,/208 of 208 separate weeks/);
    assert.match(answersFor(e,'Why?', 'how accurate was it?')[0].text,/coverage of Federal Register/);
    assert.match(answersFor(e,'What are the assumptions?')[0].text,/coverage of Federal Register/);
    assert.ok(resultQuestions.every(q=>answersFor(e,q.question).length));
    assert.deepEqual(answersFor(e,'Who will win in 2050?'),[]);
});
test('market follow-up distinguishes source directions, the actual model comparison and scenario conditions',()=>{
    const sample=(mape,intervalLoss)=>({mape,intervalLoss,count:20,rangeHits:12,toleranceHits:15});
    const sourceUrl='https://example.org/series',at=Date.UTC(2026,10,20);
    const f={instrument:'SPY',referencePrice:100,estimate:99,changePercent:-1,days:12,horizonUnit:'trading sessions',historyUrl:'https://example.org/price',fit:{protocol:'rolling-origin'},
        state:{tau:.81,threshold:.87,support:.35,disruption:.38},backtest:{ent:sample(2.8,.18),standard:sample(2.7,.16),noChange:sample(2.1,.15)},
        comparison:{standard:{estimate:101}},sources:[{domain:'Geopolitical risk',family:'geopolitics',id:'GPRD',value:45,score:-1.25,latest:at,lag:9,provider:'Test news index',sourceUrl,interpretation:'Newspaper coverage.'}],
        scenarios:[{name:'Observed inputs'},{name:'geopolitics → energy → risk',assumption:'A one-unit shock under historical one-step associations.',estimate:98,lower:91,upper:105}]};
    const e=marketExplanation(f);
    assert.match(e.mechanics,/0.810 fell below.*0.870/);
    assert.match(e.validation,/12 fell inside/);
    const threshold=answersFor(e,'How was the threshold chosen?')[0];
    assert.match(threshold.text,/greater than one.*maxima from null or baseline/);
    assert.match(threshold.text,/0\.870 is the 75th percentile.*can fall below one/);
    assert.equal(threshold.source.label,'ENT Practical Application, sections 2 and 5');
    assert.match(answersFor(e,'Where did GPRD come from?')[0].text,/45 on 2026-11-20/);
    assert.match(answersFor(e,'What does the risk cascade imply?').map(a=>a.text).join(' '),/one-unit shock/);
    assert.equal(answersFor(e,'Where are your sources?')[0].source.url,f.historyUrl);
    assert.match(e.counterevidence,/2.10%/);
    assert.match(marketExplanation({...f,scenarios:[]}).connections,/no fitted/);
    assert.deepEqual(answersFor(e,'SERI'),[]);
    const paired={closer:7,tied:0,farther:13};
    const reviewed=marketExplanation({...f,state:{...f.state,resilience:.93,persistence:.05},
        backtest:{...f.backtest,diagnostics:{directionHits:10,cases:20,versusNoChange:paired,versusStandard:paired}},
        evidenceReview:{manuscripts:manuscriptSources}});
    assert.match(answersFor(reviewed,'direction')[0].text,/10 of 20/);
    assert.match(answersFor(reviewed,'direction')[0].text,/7 cases, tied in 0/);
    assert.equal(answersFor(reviewed,'K84')[0].source.url,manuscriptSources.k84.url);
    const seriAnswer=answersFor(reviewed,'SERI')[0];
    assert.equal(seriAnswer.heading,'Structural Ethics Readiness Index (SERI)');
    assert.match(seriAnswer.text,/unmeasured/);
    assert.match(seriAnswer.source.url,/SERI-ENT-Structural-Ethics/);
    assert.equal(answersFor(reviewed,'contradiction entropy')[0].source.url,manuscriptSources.ethicalStructurism.url);
    const oldReceipt=marketExplanation({...f,state:{...f.state,resilience:.93,persistence:.05},evidenceReview:{
        schemaVersion:1,manuscripts:{k84:manuscriptSources.k84,seri:manuscriptSources.ethicalStructurism}}});
    assert.equal(answersFor(oldReceipt,'contradiction entropy')[0].source.url,manuscriptSources.ethicalStructurism.url);
});
test('the research deadline covers a stalled operation and checks time after synchronous work',async()=>{
    let aborted=false;
    await assert.rejects(withinResearchBudget(10,signal=>new Promise(()=>signal.addEventListener('abort',()=>{aborted=true;})),()=>Error('Research timeout')),/Research timeout/);
    assert.equal(aborted,true);
    await assert.rejects(withinResearchBudget(3,async()=>{const end=Date.now()+6;while(Date.now()<end){};return 'late';},()=>Error('Late result')),/Late result/);
    assert.equal(await withinResearchBudget(200,async()=>7,()=>Error('Late result')),7);
    await assert.rejects(boundedText(new Response('oversized'),4),/too large/);
});
