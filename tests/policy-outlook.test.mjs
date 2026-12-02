import test from 'node:test';
import assert from 'node:assert/strict';
import {publicPolicyEdition,policyIssuedAt} from '../lib/core/policy-outlook.ts';
import {policyIndexEntries,policyReport} from '../lib/server/policy-monitor.ts';

const issued=Date.parse(policyIssuedAt);
test('each policy call is timestamped, falsifiable, expires on its original cutoff and never moves with the reader',()=>{
    for(const key of ['iran','us','ukraine','opec']){
        assert.throws(()=>publicPolicyEdition(key,issued-1));
        const a=publicPolicyEdition(key,issued);
        assert.equal(a.start,'2026-12-03');assert.equal(a.end,'2026-12-17');
        assert.equal(a.expired,false);assert.ok(a.evidence.length>=2);assert.ok(a.test.length);
        const b=publicPolicyEdition(key,Date.parse('2026-12-18T00:00:00Z'));
        assert.equal(b.end,a.end);assert.equal(b.expired,true);
        for(const item of a.evidence){assert.ok(item.date<=a.issuedAt.slice(0,10));assert.match(item.url,/^https:\/\//);}
    }
});
test('publisher index checks validate dates, publishers and topical matches',()=>{
    const listing='<a href="/recent-actions/20261201">Iran-related designations</a><a href="/recent-actions/20261129">Unrelated designations</a><a href="/recent-actions/20261230">Iran-related actions</a><a href="https://wrong.test/recent-actions/20261201">Iran</a>';
    assert.deepEqual(policyIndexEntries('treasury',listing,issued).map(x=>x.url),['https://ofac.treasury.gov/recent-actions/20261201']);
    assert.throws(()=>policyIndexEntries('treasury','No data',issued));
    const kyiv='<div class="item_stat_headline"><h3><a href="https://www.president.gov.ua/en/news/statement-12345">Peace talks</a></h3><p class="date ">1 December 2026</p></div>';
    assert.equal(policyIndexEntries('kyiv',kyiv,issued)[0].date,'2026-12-01');
    const opec='<div class="article pritem"><h1>Ministerial meeting</h1><a href="./pr-detail/600-1-december-2026.html">Read more</a></div>';
    assert.equal(policyIndexEntries('opec',opec,issued)[0].date,'2026-12-01');
});
test('a failed live index never appears as evidence of unchanged policy',async()=>{
    const result=await policyReport('iran',issued,async()=>{throw Error('offline');});
    assert.equal(result.monitor.status,'dated index');assert.equal(result.issuedAt,policyIssuedAt);
    const stale=await policyReport('iran',issued+8*86_400_000,async()=>{throw Error('offline');});
    assert.equal(stale.monitor.status,'unavailable');assert.equal(stale.monitor.entries,null);
});
