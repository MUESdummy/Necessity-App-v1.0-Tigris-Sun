// Node 24+. No argument verifies the dated summary offline. To collect fresh evidence:
// node --use-env-proxy scripts/qa/check-public-issuance.mjs --collect RECORDINGS > report.json
// node scripts/qa/check-public-issuance.mjs --verify report.json
// Use a new recording directory for a fresh run. A same-day directory reuses checksummed
// public GETs. Only the isolated in-memory handlers see POSTs. No sign-in or reservation.
// Collection writes the report even when a persistent source gap sets exit code 1.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {LISTED_MARKETS, VERIFIED_MARKETS, marketField} from '../../lib/core/forecast-markets.ts';
import {HORIZON} from '../../lib/core/market-horizon.ts';
import {weatherLocations} from '../../lib/core/weather.ts';
import {commodityTargets} from '../../lib/core/commodity-model.ts';
import {eventTargets} from '../../lib/core/event-count.ts';
import {shippingRoutes} from '../../lib/core/shipping.ts';
import {outlookQuestions} from '../../lib/core/policy-outlook.ts';
import menu from '../../lib/core/economic-menu.json' with {type:'json'};
import {sha256} from '../../lib/core/analysis.ts';

const symbols=[...Object.keys(LISTED_MARKETS),...VERIFIED_MARKETS];
const list=(kind,items,route=kind,key='target')=>Object.keys(items).map(target=>({kind,target,path:route+'?'+key+'='+target,body:{}}));
const groups={
    market:symbols.map(target=>({kind:'market',target,path:'trial/explore',body:{instrument:target,days:HORIZON}})),
    world:[...list('weather',weatherLocations),{kind:'weather',target:'custom',path:'weather?target=custom&lat=47.38&lon=8.54',body:{}},
        ...list('events',eventTargets),...list('commodity',commodityTargets,'commodities'),
        ...list('shipping',shippingRoutes,'geopolitics','route'),...list('sky',{moon:true,sunspots:true})],
    economy:menu.options.map(({code:target})=>({kind:'economy',target,path:'economic-outlook',body:{country:target}})),
    question:Object.keys(outlookQuestions).map(target=>({kind:'question',target,path:'geopolitics?question='+target})),
};
const key=row=>row.kind+'/'+row.target;
const expected=Object.values(groups).flat().map(key);
const scope={
    method:'Isolated handlers with public GET recordings and application archive fallbacks. Each HTTP 503 receives one retry. No production accounts, email or copper.',
    results:'A 200 response means the requested content was returned. Policy judgments are fixed, and the economic trend and pressure questions use the same three indicators.',
    errors:'MAPE is mean absolute percentage error. MAE is mean absolute error in the measured units. Lower is better. The historical comparisons use revised data where applicable.',
    markets:'Disjoint test cases and overlapping rolling cases are reported separately. Signal counts do not measure independent sources.',
    commodities:'Main cases describe the broader range. Other commodity metrics describe the narrower precision band. Dates overlap across commodities.',
    limits:'These are retrospective checks. Offline verification checks catalog coverage, metric bounds and summary arithmetic. It cannot authenticate publishers or validate future accuracy.',
};
const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,'Reported metric does not reproduce');
const count=(xs,test)=>xs.filter(test).length;
const hits=rows=>count(rows,x=>x.lower<=x.actual&&x.actual<=x.upper);

async function receipt({kind,target},r) {
    if(kind==='question'){
        assert.equal(r.question,target);
        const d=r.data;
        assert.ok(d.start<d.end);
        if(target==='global'||target==='stress'){
            assert.equal(r.kind,'indicators');
            assert.ok(d.indicators.length);
            return {model:r.kind,indicators:d.indicators.map(({id,publication,cases,hits,mae,baselineMae,observedDate})=>
                ({id,publication,cases,hits,mae,baselineMae,observedDate})),missing:d.unavailable.length};
        }
        assert.equal(r.kind,'policy');
        assert.equal(d.question,target);
        return {model:r.kind,issuedAt:d.issuedAt,cutoff:d.cutoff,expired:d.expired,
            citations:d.evidence.length,notices:d.monitor.status};
    }
    const consensus=(kind==='market'?r.forecast:r).publicConsensus?.status;
    assert.ok(['matched','unavailable','inapplicable'].includes(consensus));
    if(kind==='market'){
        const {evidenceHash,...f}=r.forecast;
        assert.equal(evidenceHash,await sha256(f));
        assert.equal(f.instrument,target);
        assert.ok(f.lower>0&&f.lower<=f.estimate&&f.estimate<=f.upper&&f.referenceAt<=f.issuedAt&&f.issuedAt<f.maturesAt);
        assert.equal(f.fit.thresholdMethod,'family-block-null-maxima');
        close(f.state.tau,f.state.support/(f.state.disruption+.05));
        close(f.state.resilience,f.state.tau/f.state.threshold);
        assert.deepEqual([...f.evidenceReview.numericalInputs].sort(),f.sources.map(s=>s.id).sort());
        const b=f.backtest, rolling=b.rollingOrigins;
        assert.ok(b.cases.every((c,i)=>c.trainingThrough<=c.at&&c.at<c.resolvesAt&&c.resolvesAt<=f.referenceAt&&
            (!i||b.cases[i-1].resolvesAt<=c.at)&&c.above===(c.tau>=c.threshold)));
        for(const method of ['ent','standard','noChange']){
            close(b[method].mape,100*mean(b.cases.map(c=>Math.abs(c[method].estimate-c.actual)/c.actual)));
            assert.equal(b[method].rangeHits,count(b.cases,c=>c.actual>=c[method].lower&&c.actual<=c[method].upper));
        }
        return {group:marketField(target),signals:f.sources.length,skill:f.confidence.status,cases:b.cases.length,hits:b.ent.rangeHits,
            mape:b.ent.mape,standardMape:b.standard.mape,unchangedMape:b.noChange.mape,intervalLoss:b.ent.intervalLoss,
            standardLoss:b.standard.intervalLoss,unchangedLoss:b.noChange.intervalLoss,
            rollingCases:rolling.count,rollingJointHits:rolling.jointHits,rollingMape:rolling.pointErrorPercent,
            rollingMatchedMape:rolling.matchedPointErrorPercent,rollingUnchangedMape:rolling.noChangePointErrorPercent};
    }
    if(kind==='economy'){
        const o=r.outlook;
        assert.equal(r.code,target);
        assert.ok(o.replay.every(t=>t.origin<t.target&&t.target<=o.referenceYear));
        close(o.last.ratio,o.last.support/(o.last.disruption+.05));
        close(o.estimate,o.calls[o.selected]);
        close(o.selectedError,mean(o.replay.map(t=>Math.abs(t.estimate-t.actual))));
        assert.equal(o.hits,count(o.replay,t=>t.inside));
        return {mode:r.mode,checked:r.checked,consensus,selected:o.selected,cases:o.cases,hits:o.hits,mae:o.selectedError,
            unchangedMae:o.baselineError,structuralMae:o.benchmarkErrors.structural,signalsMae:o.benchmarkErrors.signals,
            matchingCases:o.paired?.count??0,externalPanels:r.externalSources.length};
    }
    if(kind==='commodity'){
        const p=r.precision,d=p.entDynamics;
        assert.equal(r.id,target);
        assert.equal(d.stateMonth,r.referenceMonth);
        assert.ok(d.trainingThrough<d.stateMonth&&d.threshold>1&&d.trainingMonths===120);
        close(d.tau,d.support/(d.disruption+.05));
        close(d.margin,d.tau-d.threshold);
        const retain=2**(-1/d.halfLifeMonths);
        close(d.persistence,retain*d.previousPersistence+(1-retain)*Math.tanh(d.margin));
        assert.ok(p.cases.every(c=>c.origin<c.target&&c.target<=r.referenceMonth));
        assert.equal(p.hits,hits(p.cases));
        assert.equal(r.rangeHits,hits(r.cases));
        close(p.mape,100*mean(p.cases.map(c=>Math.abs(c.estimate-c.actual)/c.actual)));
        return {referenceMonth:r.referenceMonth,mainCases:r.count,mainHits:r.rangeHits,cases:p.count,hits:p.hits,
            unchangedHits:p.baselineHits,noStructureHits:p.noStructureHits,mape:p.mape,unchangedMape:p.baselineMape,noStructureMape:p.noStructureMape};
    }
    if(kind==='weather'){
        assert.equal(r.days.length,7);
        assert.ok(r.days.every(d=>r.kind==='met'?d.low<=d.high&&d.precipitation>=0:[d.american,d.european,d.threshold].every(Number.isFinite)));
        return {days:r.days.length,mode:r.kind==='met'?'weather-only':'two-model-threshold'};
    }
    if(kind==='sky'){
        assert.equal(r.kind,target);
        if(target==='moon'){
            assert.ok(r.phases.every((p,i)=>!i||r.phases[i-1].at<p.at));
            return {phases:r.phases.length};
        }
        assert.ok(Number.isFinite(r.estimate)&&r.lower<=r.upper);
        return {source:r.sunspotSource,latest:r.latest};
    }
    const c=kind==='shipping'?r.shipping:r;
    assert.equal(kind==='shipping'?c.route:c.target,target);
    assert.ok(c.observedEnd<c.targetStart&&c.lower<=c.upper);
    return {cases:c.cases,hits:c.hits,mae:c.mae,baselineMae:c.baselineMae,observedEnd:c.observedEnd,selected:c.selectedMethod};
}

async function collect(directory){
    const {browser,noticeCount,requestRoute,publicReplay}=await import('./isolated-runtime.mjs');
    const paths=['demo/preview','trial/markets','trial/explore','events','weather','commodities','geopolitics','sky','economic-outlook'];
    const routes=Object.fromEntries(await Promise.all(paths.map(async path=>[path,await import('../../app/api/'+path+'/route.ts')])));
    const original=globalThis.fetch, date=new Date().toISOString().slice(0,10), sources={}, rows=[];
    async function check(item,retry=false){
        const {kind,target,path,body}=item;
        const v=browser((retry?'retry-':'first-')+kind+'-'+target);
        const call=(p,b)=>requestRoute(routes,v,p,{body:b,ip:'192.0.2.30'});
        const unused=async()=>{
            const preview=await call('demo/preview');
            assert.equal(preview.status,200);
            assert.equal(preview.data.preview,null);
        };
        await unused();
        const {status,data}=await call(path,body);
        if(status===503||status===422){
            await unused();
            assert.equal(typeof data.error,'string');
            return {kind,target,status,reason:status===503?'source or history unavailable':
                data.error.includes('median daily traded notional')?'turnover below minimum':'market excluded'};
        }
        assert.equal(status,200,key(item)+' returned HTTP '+status);
        const metrics=await receipt(item,data);
        if(kind==='question')await unused();
        return {kind,target,status,...metrics};
    }
    async function batch(name,items,retry=false){
        const feeds=publicReplay(join(directory,date,(retry?'retry-':'')+name));
        try{
            const results=[];
            for(let i=0;i<items.length;i+=6)results.push(...await Promise.all(items.slice(i,i+6).map(item=>check(item,retry))));
            sources[(retry?'retry-':'')+name]=feeds.publicSourceManifest();
            return results;
        }finally{globalThis.fetch=original;}
    }
    const menuResponse=await requestRoute(routes,browser('menu'),'trial/markets');
    assert.equal(menuResponse.status,200);
    assert.deepEqual(menuResponse.data.markets.map(m=>m.symbol).sort(),[...symbols].sort());
    for(const [name,items] of Object.entries(groups)){
        const first=await batch(name,items);
        const retry=items.filter((_,i)=>first[i].status===503);
        if(retry.length){
            const second=await batch(name,retry,true);
            for(const row of second)first[items.findIndex(item=>key(item)===key(row))]={...row,initialStatus:503};
        }
        rows.push(...first);
    }
    assert.equal(noticeCount(),0);
    return {date,horizon:HORIZON,sources,rows};
}

function validateRow(r){
    const number=n=>assert.ok(Number.isFinite(n)&&n>=0,'Invalid metric for '+key(r));
    const tally=(n,h)=>assert.ok(Number.isInteger(n)&&n>0&&Number.isInteger(h)&&h>=0&&h<=n,key(r));
    assert.ok([200,422,503].includes(r.status));
    if(r.initialStatus!==undefined)assert.equal(r.initialStatus,503);
    if(r.status!==200){
        assert.ok(r.reason);
        if(r.status===503)assert.equal(r.initialStatus,503);
        if(r.status===422)assert.equal(r.kind,'market');
        return;
    }
    if(['market','economy','commodity','shipping','events'].includes(r.kind))tally(r.cases,r.hits);
    if(r.kind==='market'){
        assert.equal(r.group,marketField(r.target));
        assert.ok(r.cases>=12&&r.signals>0);
        tally(r.rollingCases,r.rollingJointHits);
        [r.mape,r.unchangedMape,r.standardMape,r.intervalLoss,r.standardLoss,r.unchangedLoss,
            r.rollingMape,r.rollingMatchedMape,r.rollingUnchangedMape].forEach(number);
        const added=r.mape<Math.min(r.standardMape,r.unchangedMape)&&r.intervalLoss<Math.min(r.standardLoss,r.unchangedLoss);
        assert.equal(r.skill,added?'limited':'no-added-skill');
    }else if(r.kind==='commodity'){
        tally(r.mainCases,r.mainHits);tally(r.cases,r.unchangedHits);tally(r.cases,r.noStructureHits);
        [r.mape,r.unchangedMape,r.noStructureMape].forEach(number);
    }else if(r.kind==='economy'){
        assert.ok(['live','archive'].includes(r.mode)&&['local','unchanged','structural','signals'].includes(r.selected));
        assert.ok(r.matchingCases>=0&&r.matchingCases<=r.cases);
        [r.mae,r.unchangedMae,r.structuralMae,r.signalsMae].forEach(number);
    }else if(r.kind==='weather'){
        assert.equal(r.days,7);
        assert.ok(['two-model-threshold','weather-only'].includes(r.mode));
    }else if(r.kind==='sky'){
        if(r.target==='moon')assert.equal(r.phases,4);
        else assert.ok(r.latest&&['silso','noaa'].includes(r.source));
    }else if(r.kind==='question'){
        if(['global','stress'].includes(r.target)){
            assert.equal(r.model,'indicators');
            assert.equal(r.indicators.length+r.missing,3);
            for(const i of r.indicators){
                tally(i.cases,i.hits);
                assert.ok(i.cases>=200);
                number(i.mae);number(i.baselineMae);
            }
        }else{
            assert.equal(r.model,'policy');
            assert.ok(r.citations>0&&Date.parse(r.issuedAt)<Date.parse(r.cutoff));
            assert.ok(['publisher','dated index','unavailable'].includes(r.notices));
        }
    }else{
        assert.equal(r.cases,r.kind==='events'?208:104);
        number(r.mae);number(r.baselineMae);
    }
}

function summarize({date,horizon,rows,sources}){
    assert.equal(new Date(date).toISOString().slice(0,10),date);
    assert.equal(horizon,HORIZON);
    assert.deepEqual(rows.map(key),expected);
    assert.equal(new Set(expected).size,expected.length);
    for(const group of Object.keys(groups)){
        const retried=groups[group].some(item=>rows.some(r=>key(item)===key(r)&&r.initialStatus===503));
        for(const name of retried?[group,'retry-'+group]:[group]){
            const source=sources[name];
            assert.ok(source.publicGETs>=0&&/^[a-f0-9]{64}$/.test(source.sha256));
        }
    }
    rows.forEach(validateRow);
    const ok=rows.filter(r=>r.status===200), issued=kind=>ok.filter(r=>r.kind===kind);
    const market=issued('market'), economy=issued('economy'), commodity=issued('commodity'), questions=issued('question');
    const sum=field=>commodity.reduce((n,r)=>n+r[field],0);
    return {
        attempted:rows.length,firstPass200:count(ok,r=>!r.initialStatus),recovered:count(ok,r=>r.initialStatus===503),
        returned:ok.length,turnoverExcluded:count(rows,r=>r.reason==='turnover below minimum'),
        otherExcluded:count(rows,r=>r.status===422&&r.reason!=='turnover below minimum'),unavailable:count(rows,r=>r.status===503),
        market:{returned:market.length,lowerMapeThanUnchanged:count(market,r=>r.mape<r.unchangedMape),
            lowerRollingMapeThanUnchanged:count(market,r=>r.rollingMape<r.rollingUnchangedMape),
            beatBothOnMapeAndIntervalLoss:count(market,r=>r.skill==='limited')},
        economy:{returned:economy.length,archived:count(economy,r=>r.mode==='archive'),surveyMatches:count(economy,r=>r.consensus==='matched'),
            selectedStructural:count(economy,r=>r.selected==='structural'),lowerMaeThanUnchanged:count(economy,r=>r.mae<r.unchangedMae),
            lowerStructuralMaeThanUnchanged:count(economy,r=>r.structuralMae<r.unchangedMae)},
        commodityPrecision:{returned:commodity.length,cases:sum('cases'),hits:sum('hits'),unchangedHits:sum('unchangedHits'),
            noStructureHits:sum('noStructureHits'),lowerMapeThanUnchanged:count(commodity,r=>r.mape<r.unchangedMape),
            lowerMapeThanNoStructure:count(commodity,r=>r.mape<r.noStructureMape)},
        weatherOnly:count(issued('weather'),r=>r.mode==='weather-only'),
        fixedPolicy:count(questions,r=>r.model==='policy'),policyIndexUnavailable:count(questions,r=>r.notices==='unavailable'),
    };
}

const [mode='--verify',path]=process.argv.slice(2);
if(mode==='--collect'&&path){
    const report=await collect(path);
    const summary=summarize(report);
    console.log(JSON.stringify({scope,summary,...report},null,2));
    if(summary.unavailable||summary.policyIndexUnavailable||summary.weatherOnly)process.exitCode=1;
}else if(mode==='--verify'){
    const report=JSON.parse(readFileSync(path??new URL('../../public/validation/public-issuance-2026-12-12.json',import.meta.url),'utf8'));
    assert.deepEqual(report.scope,scope);
    assert.deepEqual(report.summary,summarize(report));
    console.log(JSON.stringify({verified:'catalog and recorded aggregates only',date:report.date,summary:report.summary}));
}else throw Error('Use --verify [report.json] or --collect RECORDINGS');
