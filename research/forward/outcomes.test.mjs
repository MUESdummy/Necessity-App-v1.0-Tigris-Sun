import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {score, resolve} from './outcomes.mjs';

const day = 86_400_000;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const freeze = readFileSync(new URL('../../examples/research/btc-2026-12-07/forward-receipt.json', import.meta.url));
const original = JSON.parse(freeze);
const body = JSON.parse(gunzipSync(readFileSync(new URL('../continuity/raw/btc.json.gz', import.meta.url))));
const record = {
    id: sha(freeze), instrument: 'BTC', venue: original.venue, currency: 'USD', days: 15,
    referenceAt: Date.parse(original.reference_time_utc),
    issuedAt: Date.parse(original.registered_at_utc), maturesAt: Date.parse(original.target_utc),
    confidenceScore: original.model_gate.confidenceScore, eligible: original.model_gate.eligible,
    models: {
        ent: original.forecasts.issued_ENT, standard: original.forecasts.matched_regression,
        noChange: original.forecasts.unchanged, expanded: original.forecasts.expanded_ENT,
    }
};
const now = Date.parse(body.at);
// The provider returned identical bytes for the repository's equivalent UTC query and the
// canonical URL below. This offline fixture exercises the canonical parser, never publication.
const canonical = 'https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=86400&start=2026-12-21T00:00:00Z&end=2026-12-22T00:00:00Z';
const observation = {
    id:record.id, instrument:'BTC', venue:record.venue, currency:'USD', maturesAt:record.maturesAt,
    requestedAt:now, retrievedAt:now, sourceUrl:canonical, raw:body.raw, sourceSha256:body.sha256, close:44995.99,
};

test('replays the December BTC source and compares all alternatives at the same close', async () => {
    const result = await score([record],[observation],now);
    assert.equal(result.counts.observed,1);
    assert.equal(result.results[0].scores.ent.jointHit,true);
    assert.equal(result.results[0].scores.ent.errorPct,
        Math.abs(46915.208328339446 - 44995.99) / 44995.99 * 100);
    assert.ok(result.comparison.expanded.vsNoChange.improvementPctPoints > 0);
    assert.ok(result.comparison.ent.vsNoChange.improvementPctPoints < 0);
    assert.equal(result.confidenceBands[0].jointHits,1);
    assert.equal(result.confidenceBands[0].observed,1);
    assert.equal(result.confidenceBands[0].meanConfidenceScore,record.confidenceScore);
    assert.equal(result.confidenceBands[1].meanConfidenceScore,null);
    assert.equal(result.eligible.jointHitPct,null);
});

test('open candles and withdrawn forecasts trigger no requests', async t => {
    const fetch = t.mock.method(globalThis,'fetch',() => { throw Error('unexpected network'); });
    const withdrawn = {...record,id:sha('withdrawal'),instrument:'ETH',withdrawnAt:record.issuedAt+1000};
    const captured = await resolve([record,withdrawn],[],record.maturesAt-1);
    assert.equal(captured.observations.length,0);
    const report = await score([record,withdrawn],[],record.maturesAt-1);
    assert.equal(report.counts.pending,1);
    assert.equal(report.counts.withdrawn,1);
    assert.equal(fetch.mock.callCount(),0);
});

test('unknown outcomes and repeated origins cannot inflate the denominator', async () => {
    const repeated = {...record,id:sha('second'),issuedAt:record.issuedAt+1};
    const missing = {...record,id:sha('missing'),instrument:'ETH'};
    const report = await score([repeated,record,missing],[observation],now);
    assert.equal(report.counts.repeated,1);
    assert.equal(report.counts.observed,1);
    assert.equal(report.counts.unavailable,1);
    assert.equal(report.confidenceBands[0].worstCasePct,50);
    assert.equal(report.confidenceBands[0].bestCasePct,100);
    assert.equal(report.comparison.ent.n,1);
    await assert.rejects(score([record,record],[],now));
});

test('calendar, venue, gate and forecast identity are checked before accepting data', async () => {
    for (const patch of [
        {days:12}, {referenceAt:record.referenceAt-1}, {issuedAt:record.maturesAt}, {currency:'GBP'},
        {maturesAt:record.maturesAt+day}, {venue:'Yahoo Finance'}, {eligible:true,confidenceScore:70},
        {models:{...record.models,ent:{estimate:1,lower:2,upper:3}}}
    ]) await assert.rejects(score([{...record,...patch}],[],now));
    const listed = {...record,instrument:'AAPL',venue:'Yahoo Finance',referenceAt:Date.parse('2026-12-12'),
        issuedAt:Date.parse('2026-12-12T05:00Z'),maturesAt:Date.parse('2027-01-06')};
    assert.equal((await score([listed],[],now)).counts.pending,1);
    await assert.rejects(score([{...listed,maturesAt:Date.parse('2026-12-27')}],[],now));
});

test('rejects malformed or substituted receipts even when an attacker recomputes a digest', async () => {
    const wrongDay = JSON.stringify(JSON.parse(body.raw).slice(0,1));
    for (const patch of [
        {id:sha('other')}, {instrument:'ETH'}, {currency:'CAD'}, {venue:'Kraken'},
        {maturesAt:observation.maturesAt+day}, {raw:body.raw+' '}, {close:1},
        {sourceUrl:canonical.replace('BTC','ETH')}, {sourceUrl:canonical.replace('https','http')},
        {requestedAt:record.maturesAt-1}, {retrievedAt:now+1},
        {raw:wrongDay,sourceSha256:sha(wrongDay)}
    ]) await assert.rejects(score([record],[{...observation,...patch}],now));
    await assert.rejects(score([record],[observation,observation],now));
});

test('a conflicting follow-up close quarantines the origin and preserves both values', async t => {
    t.mock.timers.enable({apis:['Date'],now:now+day});
    const rows = JSON.parse(body.raw);
    rows[1][4] = 45000;
    const raw = JSON.stringify(rows);
    const change = {...observation,requestedAt:now+day,retrievedAt:now+day,raw,sourceSha256:sha(raw),close:45000};
    const report = await score([record],[observation,change],now+day);
    assert.equal(report.counts.revised,1);
    assert.equal(report.counts.observed,0);
    assert.deepEqual(report.results[0].closes,[44995.99,45000]);
    assert.deepEqual(report.comparison,{});
});

test('future clocks, pooled protocols and stale issuance anchors fail closed', async () => {
    await assert.rejects(score([record],[],Date.now()+day));
    await assert.rejects(resolve([record],[],Date.now()+day));
    await assert.rejects(score([record,{...record,id:sha('other'),protocol:'other'}],[],now));
    await assert.rejects(score([{...record,issuedAt:record.issuedAt+day}],[],now));
});

test('live collection requires the original URL and bounded valid JSON, then replays from cache', async t => {
    const fetch = t.mock.method(globalThis,'fetch',async (url,options) => {
        assert.equal(url,canonical);
        assert.equal(options.redirect,'error');
        assert.ok(options.signal);
        const response = new Response(body.raw,{headers:{'content-type':'application/json'}});
        Object.defineProperty(response,'url',{value:url});
        return response;
    });
    const collected = await resolve([record],[]);
    assert.equal(collected.observations[0].sourceSha256,body.sha256);
    assert.equal((await score([record],collected.observations)).counts.observed,1);
    await resolve([record],collected.observations);
    assert.equal(fetch.mock.callCount(),1);
    const headers={'content-type':'application/json'};
    for (const [reply,url=canonical] of [
        [new Response(body.raw)],[new Response(body.raw,{status:503,headers})],
        [new Response(' '.repeat(3_000_000)+body.raw,{headers})],
        [new Response(body.raw,{headers}),'https://wrong.invalid/'],
        [new Response('{',{headers})]
    ]) {
        Object.defineProperty(reply,'url',{value:url});
        fetch.mock.mockImplementation(async()=>reply);
        assert.equal((await resolve([record],[])).observations.length,0);
    }
});

test('paired linear comparator uses exactly the same origins and loss sign as historical evaluation',async()=>{
    const matched={...record,models:{...record.models,add_test:record.models.expanded,
        linear_test:original.forecasts.expanded_matched_regression,add_missing:record.models.standard}};
    const {comparison,disjointWindows,distinctMaturities}=await score([matched],[observation],now);
    const pair=comparison.add_test.vsMatchedLinear;
    assert.equal(pair.n,1);
    assert.equal(pair.benchmark,'linear_test');
    assert.equal(pair.wins,1);
    assert.equal(pair.mapeDelta,-pair.improvementPctPoints);
    assert.ok(pair.mapeDelta<0);
    assert.equal(comparison.add_missing.vsMatchedLinear,null);
    assert.equal(disjointWindows,1);
    assert.equal(distinctMaturities,1);
});

test('a provider outage does not discard another exchange response, and missing prices stay unscored',async t=>{
    const other={...record,id:sha('network-error'),instrument:'ETH',venue:'Kraken'};
    t.mock.method(globalThis,'fetch',async url=>{
        if (url!==canonical) throw new Error('test outage');
        const reply=new Response(body.raw,{headers:{'content-type':'application/json'}});
        Object.defineProperty(reply,'url',{value:canonical});
        return reply;
    });
    const records=[other,record];
    const result=await resolve(records,[]);
    assert.equal(result.attempted,2);
    assert.equal(result.unavailable,1);
    assert.equal(result.added,1);
    const report=await score(records,result.observations);
    assert.equal(report.counts.unavailable,1);
    assert.equal(report.comparison.ent.n,1);
    assert.equal(report.confidenceBands[0].jointHitPct,100);
    assert.equal(report.confidenceBands[0].worstCasePct,50);
});

test('revision checks run at the one- and seven-day cutoffs and never duplicate scores',async t=>{
    t.mock.timers.enable({apis:['Date'],now});
    const mock=t.mock.method(globalThis,'fetch',async url=>{
        const reply=new Response(body.raw,{headers:{'content-type':'application/json'}});
        Object.defineProperty(reply,'url',{value:url});
        return reply;
    });
    let cache=[observation];
    for(const [offset,length] of [[day-1,1],[day,2],[day*7-1,2],[day*7,3],[day*8,3]]) {
        t.mock.timers.setTime(now+offset);
        cache=(await resolve([record],cache)).observations;
        assert.equal(cache.length,length);
        assert.equal((await score([record],cache)).comparison.ent.n,1);
    }
    assert.equal(mock.mock.callCount(),2);
});

test('withdrawal after maturity cannot erase a loss, and an earlier withdrawal stays visible in bounds',async()=>{
    const post={...record,withdrawnAt:record.maturesAt+1};
    const pre={...record,id:sha('pre'),instrument:'ETH',withdrawnAt:record.maturesAt-1};
    const report=await score([post,pre],[observation],now);
    assert.equal(report.counts.withdrawn,1);
    assert.equal(report.comparison.ent.vsNoChange.losses,1);
    assert.equal(report.confidenceBands[0].worstCasePct,50);
    assert.equal(report.confidenceBands[0].bestCasePct,100);
});
