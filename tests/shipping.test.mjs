import test from 'node:test';
import assert from 'node:assert/strict';
import { shippingEstimate, shippingHistoryDays } from '../lib/core/shipping.ts';
import { shippingOutlook, parseShipping, shippingURL, verifiedShippingPublication } from '../lib/server/shipping-data.ts';
import publication from '../lib/server/shipping-publication-2026-12-19.json' with {type:'json'};
import report from '../public/validation/domain-comparisons-2026-12-19.json' with {type:'json'};

test('the dated traffic comparison matches all four archived sources and their issue lag',()=>{
    const issue=Date.parse(report.shipping.publicationChecked);
    assert.equal(report.shipping.publicationChecked,publication.checkedAt);
    assert.equal(Object.keys(report.shipping.routes).length,4);
    for(const [route,row] of Object.entries(report.shipping.routes)){
        const data=verifiedShippingPublication(route,issue);
        assert.equal(row.sha256,publication.routes[route].sha256);
        assert.equal(row.lag,Math.floor((issue-data.latest)/86400000));
        const r=shippingEstimate(data.counts,row.lag);
        assert.deepEqual([r.mae,r.recentMae,r.candidateMae,r.hits],[row.selectedMae,row.fourWeekMae,row.thresholdMae,row.hits]);
    }
});
const day=86400000,now=Date.parse('2026-11-27T18:42Z'),today=Date.UTC(2026,10,27);
function fake(lag=5){
    return {exceededTransferLimit:true,features:Array.from({length:shippingHistoryDays},(_,i)=>({
        attributes:{portid:'chokepoint1',date:new Date(today-(lag+i)*day).toISOString().slice(0,10),n_total:32},
    }))};
}
test('verified daily crossings become the next seven full UTC dates, with publication lag recorded',async()=>{
    const r=await shippingOutlook('suez',async url=>{
        assert.ok(url.toString().includes('arcgis'));
        assert.equal(url.searchParams.get('returnGeometry'),'false');
        assert.equal(url.searchParams.get('outFields'),'portid,date,n_total');
        return Response.json(fake());
    },now);
    assert.equal(r.observedEnd,'2026-11-22');assert.equal(r.publicationLagDays,5);assert.equal(r.targetStart,'2026-11-28');
    assert.equal(r.targetEnd,'2026-12-04');assert.equal(r.estimate,224);assert.equal(r.lower,224);
    assert.equal(r.upper,224);assert.equal(r.hits,104);assert.equal(r.cases,104);assert.equal(r.mae,0);
    assert.ok(shippingURL('malacca','2026-11-27').searchParams.get('where').includes("portid='chokepoint5'"));
});
test('the same price-free observation spike reaches different held-out target dates under different issue lags',()=>{
    const traffic=Array(shippingHistoryDays).fill(10);traffic[traffic.length-1]=114;
    const lag5=shippingEstimate(traffic,5),lag7=shippingEstimate(traffic,7);
    assert.equal(lag5.mae,0);assert.equal(lag5.hits,104);
    assert.equal(lag7.mae,1);assert.equal(lag7.hits,103);
    assert.equal(lag5.lastWeek,174);
});
test('unavailable live source recalculates all four forecasts from the exact dated original bytes',async()=>{
    const issue=Date.parse(publication.checkedAt)+86_400_000;
    for(const route of Object.keys(publication.routes)){
        const data=verifiedShippingPublication(route,issue);
        const report=await shippingOutlook(route,async()=>new Response(null,{status:503}),issue);
        const independently=shippingEstimate(data.counts,report.publicationLagDays);
        assert.equal(report.sourceMode,'dated-publication');
        assert.equal(report.observedEnd,publication.routes[route].through);
        assert.equal(report.sourceUrl,publication.routes[route].url);
        assert.equal(report.cases,104);
        assert.deepEqual([report.estimate,report.lower,report.upper,report.hits],
            [independently.estimate,independently.lower,independently.upper,independently.hits]);
    }
});
test('dated publication rejects future retrieval, stale capture, mismatched checksum, route and observation cutoff',async()=>{
    const at=Date.parse(publication.checkedAt);
    for(const issue of [at-1,at+7*86_400_000+1])
        await assert.rejects(shippingOutlook('suez',async()=>{throw Error('offline');},issue),/recent verified/);
    for(const change of [{sha256:'0'.repeat(64)},{url:publication.routes.panama.url},{through:'2000-01-01'}]){
        const source=structuredClone(publication);
        Object.assign(source.routes.suez,change);
        assert.throws(()=>verifiedShippingPublication('suez',at,source));
    }
    const fakeLater=structuredClone(publication);
    const latest=Date.parse(publication.routes.suez.through+'T00:00:00Z'), issue=latest+15*86_400_000;
    fakeLater.checkedAt=new Date(issue).toISOString();
    fakeLater.routes.suez.url=shippingURL('suez',fakeLater.checkedAt.slice(0,10)).href;
    assert.throws(()=>verifiedShippingPublication('suez',issue,fakeLater),/too old/);
    await assert.rejects(shippingOutlook('suez',async()=>Response.json(fake(35)),at+1),/publication lag/);
});
test('incomplete, missing, duplicate, stale and wrong-route source data do not become estimates',async()=>{
    assert.throws(()=>parseShipping({features:[]},'suez',today));
    for(const mutate of [
        a=>{a[4].attributes.n_total=null;},
        a=>{a[4].attributes.portid='chokepoint2';},
        a=>{a[4].attributes.date=a[3].attributes.date;},
    ]){
        const d=fake();mutate(d.features);assert.throws(()=>parseShipping(d,'suez',today));
    }
    await assert.rejects(shippingOutlook('suez',async()=>Response.json(fake(30)),now),/publication lag/);
    assert.throws(()=>shippingEstimate(Array(shippingHistoryDays).fill(0),7));
});

test('alternate-passage evidence uses identical publication dates and stays outside the issued forecast',async()=>{
    const issue=Date.parse(publication.checkedAt);
    const offline=async()=>new Response(null,{status:503});
    const output=await shippingOutlook('suez',offline,issue);
    const alone=shippingEstimate(verifiedShippingPublication('suez',issue).counts,output.publicationLagDays);
    assert.equal(output.alternateSource.route,'cape');
    assert.equal(output.pairedRoute.comparison.cases,104);
    assert.equal(output.pairedRoute.comparison.wins+output.pairedRoute.comparison.ties+output.pairedRoute.comparison.losses,104);
    assert.deepEqual([output.estimate,output.lower,output.upper],[alone.estimate,alone.lower,alone.upper]);
    const mismatch=await shippingOutlook('suez',async url=>{
        const isPeer=url.searchParams.get('where').includes('chokepoint7');
        const data=fake(isPeer?6:5);
        if(isPeer)for(const row of data.features)row.attributes.portid='chokepoint7';
        return Response.json(data);
    },now);
    assert.equal(mismatch.pairedRoute,null);
    assert.equal(mismatch.alternateSource,null);
    const single=await shippingOutlook('panama',offline,issue);
    assert.equal(single.pairedRoute,null);
});

test('ticker requests one complete dated crossing and forecast retains its full history',()=>{
    const row={features:[fake().features[0]]};
    assert.equal(shippingURL('suez','2026-11-27','latest').searchParams.get('resultRecordCount'),'1');
    assert.equal(shippingURL('suez','2026-11-27').searchParams.get('resultRecordCount'),String(shippingHistoryDays));
    assert.deepEqual(parseShipping(row,'suez',today,'latest').counts,[32]);
    assert.throws(()=>parseShipping(row,'suez',today));
    assert.throws(()=>parseShipping(row,'panama',today,'latest'));
    assert.throws(()=>parseShipping({error:{code:429}},'suez',today,'latest'));
    assert.throws(()=>parseShipping({features:[fake(0).features[0]]},'suez',today,'latest'));
});
