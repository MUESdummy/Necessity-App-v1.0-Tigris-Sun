import assert from 'node:assert/strict';
import test from 'node:test';
import {browser,captureMail,context,requestRoute} from '../scripts/qa/isolated-runtime.mjs';
import {commodityTargetPeriod} from '../lib/core/commodity-receipt.ts';
import {commodityIds,monthLabel} from '../lib/core/commodity-model.ts';
import {precisionForecast} from '../lib/core/commodity-precision.ts';
import archive from '../public/validation/commodity-pink-sheet-2026-10.json' with {type:'json'};

test('UTC target period includes the first and final calendar date, including leap years',()=>{
    assert.deepEqual(commodityTargetPeriod('2024-02'),{from:'2024-02-01',through:'2024-02-29'});
    assert.deepEqual(commodityTargetPeriod('2025-02'),{from:'2025-02-01',through:'2025-02-28'});
    assert.deepEqual(commodityTargetPeriod('2026-12'),{from:'2026-12-01',through:'2026-12-31'});
});

test('new commodity API and saved receipt expose the issued price and historical reliability before legacy fields',async t=>{
    t.mock.method(Date,'now',()=>Date.UTC(2026,10,28,23));
    t.mock.method(globalThis,'fetch',async()=>{throw new Error('Using frozen public releases only.');});
    const {GET}=await import('../app/api/demo/preview/route.ts');
    const {POST}=await import('../app/api/commodities/route.ts');
    const origin='https://simulation.invalid';
    const headers=new Headers({Origin:origin,'Content-Type':'application/json'});
    const history=()=>context.run({headers},()=>GET(new Request(origin+'/api/demo/preview',{headers})));
    const initial=await history();
    headers.set('Cookie',initial.headers.getSetCookie().map(c=>c.split(';')[0]).join('; '));
    const issue=()=>context.run({headers},()=>POST(new Request(origin+'/api/commodities?target=gold',{method:'POST',headers,body:'{}'})));
    const response=await issue();
    assert.equal(response.status,200);
    const report=await response.json(),p=report.publishedForecast;
    assert.equal(Object.keys(report)[0],'publishedForecast');
    assert.equal(report.receiptVersion,2);
    assert.equal(report.publicConsensus.status,'unavailable');
    assert.equal(report.publicConsensus.context.source.name,'London Bullion Market Association');
    assert.equal(report.publicConsensus.differencePoints,undefined);
    assert.equal(p.model,'commodity-ent-threshold-band-v1');
    assert.deepEqual([p.commodity,p.unit,p.measure],['gold','USD/troy oz','calendar-month average']);
    assert.deepEqual(p.period,{from:'2026-12-01',through:'2026-12-31'});
    assert.equal(Math.round(p.estimate*100),381844);
    assert.deepEqual([p.lower,p.upper],[3633,4004]);
    assert.deepEqual(p.historicalCoverage,{lowPercent:65,highPercent:88,hits:57,count:75,recent:{hits:5,count:12}});
    assert.equal(report.precision.cases.filter(c=>c.actual>=c.lower&&c.actual<=c.upper).length,p.historicalCoverage.hits);
    assert.equal(report.compatibility.topLevelPriceFields,'legacy-comparison');
    assert.equal(report.model,'commodity-monthly-analogs-v1');
    assert.notEqual(report.estimate,p.estimate);
    assert.deepEqual((await (await history()).json()).preview.result,report);
    assert.deepEqual(await (await issue()).json(),report);
});


test('commodity menu reports dated coverage separately from the legacy point-tolerance score',async t=>{
    let now=Date.UTC(2026,10,29,12);
    t.mock.method(Date,'now',()=>now);
    t.mock.method(globalThis,'fetch',async()=>{throw new Error('Using frozen public releases only.');});
    const {GET}=await import('../app/api/commodities/route.ts');
    const menu=async()=>{const response=await GET(new Request('https://simulation.invalid/api/commodities'));
        assert.equal(response.status,200);return (await response.json()).options;};
    const options=await menu();
    assert.equal(options.length,8);
    const gold=options.find(option=>option.id==='gold');
    assert.deepEqual(gold.rangeReplay,{model:'commodity-ent-threshold-band-v1',checked:'2026-11-29',
        issueDate:'2026-11-28',through:'2026-10',hits:57,count:75});
    assert.equal(gold.count,36);
    now=Date.UTC(2026,10,28,23);
    assert.ok((await menu()).every(option=>option.rangeReplay===null));
});

test('all eight December selections serve dated evidence and issue a January average before the November benchmark arrives',async t=>{
    t.mock.method(Date,'now',()=>Date.UTC(2026,11,2,1));
    t.mock.method(globalThis,'fetch',async(input,options)=>{
        const message=captureMail(input,options);
        if(message)return message;
        throw new Error('Using frozen public releases only.');
    });
    const origin='https://simulation.invalid';
    const {GET:preview}=await import('../app/api/demo/preview/route.ts');
    const {GET:catalog,POST:issue}=await import('../app/api/commodities/route.ts');
    const visitor=browser('commodity-edition-check');
    const routes={'auth/email':await import('../app/api/auth/email/route.ts'),'research/ticker':await import('../app/api/research/ticker/route.ts')};
    const read=(path,body)=>requestRoute(routes,visitor,path,{body,mail:true});
    assert.equal((await read('auth/email',{action:'request',email:visitor.email})).data.sent,true);
    const token=new URLSearchParams(visitor.confirmationLink.hash.slice(1)).get('confirm');
    assert.equal((await read('auth/email',{action:'confirm-link',token})).status,200);
    const menu=await (await catalog(new Request(origin+'/api/commodities'))).json();
    assert.equal(menu.leadMonths,3);
    assert.deepEqual(menu.options.map(o=>o.id),commodityIds);
    assert.ok(menu.options.every(o=>o.referenceMonth==='2026-10'&&o.rangeReplay===null));
    for(const id of commodityIds){
        const headers=new Headers({Origin:origin,'Content-Type':'application/json'});
        const initial=await context.run({headers},()=>preview(new Request(origin+'/api/demo/preview',{headers})));
        headers.set('Cookie',initial.headers.getSetCookie().map(c=>c.split(';')[0]).join('; '));
        const ticker=await read('research/ticker?kind=commodity&target='+id);
        assert.equal(ticker.status,200,id);
        const snapshot=ticker.data;
        assert.equal(snapshot.readings[0].period,'2026-10');
        const response=await context.run({headers},()=>issue(new Request(origin+'/api/commodities?target='+id,{method:'POST',headers,body:'{}'})));
        const result=await response.json();
        assert.equal(response.status,200,id+' '+(result.error??''));
        assert.equal(result.leadMonths,3);
        assert.equal(result.reference,archive.rows.at(-1).values[id]);
        assert.equal(result.referenceMonth,'2026-10');
        assert.equal(result.targetMonth,'2027-01');
        assert.deepEqual(result.publishedForecast.period,{from:'2027-01-01',through:'2027-01-31'});
        const {cases}=result.precision;
        assert.ok(cases.length>=24);
        assert.equal(result.publishedForecast.historicalCoverage.hits,cases.filter(c=>c.actual>=c.lower&&c.actual<=c.upper).length);
        for(const [i,c] of cases.entries()){
            const row=archive.rows.find(r=>monthLabel(r.month)===c.origin);
            assert.equal(c.target,monthLabel(row.month+3));
            assert.equal(c.actual,archive.rows.find(r=>r.month===row.month+3).values[id]);
            if(i)assert.ok(c.origin>=cases[i-1].target);
        }
        // Re-issue the last scored silver fold using only prices then available.
        if(id==='silver'){
            const fold=cases.at(-1);
            const prefix=archive.rows.filter(r=>monthLabel(r.month)<=fold.origin);
            const vintage=prefix.at(-1).month+2;
            const replay=precisionForecast(prefix,id,Date.UTC(Math.floor(vintage/12),vintage%12,2));
            assert.deepEqual([replay.estimate,replay.lower,replay.upper],[fold.estimate,fold.lower,fold.upper]);
        }
    }
});
