import test from 'node:test';
import assert from 'node:assert/strict';
import {contextPlan,parseContext} from '../lib/core/market-context.ts';
import {transmissionPath} from '../lib/core/transmission.ts';

const now=Date.UTC(2026,10,27);
test('market-specific issuer and regulatory searches preserve source identity and date limits',()=>{
    const plans=contextPlan('NVDA',now);
    const company=plans.find(p=>p.kind==='company'), policy=plans.find(p=>p.kind==='policy');
    assert.equal(new URL(policy.url).searchParams.get('conditions[term]'),'semiconductors');
    assert.equal(contextPlan('SPY',now).some(p=>p.kind==='company'),false);
    assert.throws(()=>parseContext(company,{cik:1},now),/identity/);
    const row={type:'Proposed Rule',title:'Test proposal',publication_date:'2026-11-25',html_url:'https://www.federalregister.gov/documents/1'};
    const rows=parseContext(policy,{results:[row,row,{...row,html_url:'https://example.org/1'},{...row,publication_date:'2026-11-28',html_url:row.html_url+'a'}]},now);
    assert.equal(rows.length,1);
    assert.match(rows[0].title,/Proposed Rule/);
});
test('coverage deduplicates publishers and filters stale coverage, scripts and invalid calendar dates',()=>{
    const plan=contextPlan('ETH',now).find(p=>p.kind==='coverage');
    const news={title:'coverage',url:'https://example.org/report',seendate:'20261126T115000Z'};
    const rows=parseContext(plan,{articles:[news,{...news,url:news.url+'2'},{...news,url:'javascript:alert(1)'},{...news,url:'https://example.com/',seendate:'20260333T000000Z'}]},now);
    assert.equal(rows.length,1);assert.equal(rows[0].source,'example.org');
});
test('transmission requires measured changing families and uses previous observations only',()=>{
    const rows=Array.from({length:300},(_,i)=>({scores:[Math.sin(i),Math.sin(i-1),-Math.sin(i-2)]}));
    const families=['geopolitics','energy','risk'];
    const result=transmissionPath(rows,families,families);
    assert.ok(result.slopes[0]>0.8 && result.slopes[1]<-0.8);
    assert.ok(result.changes[1]<0 && result.changes[2]>0);
    assert.equal(result.observations,250);
    assert.deepEqual(result,transmissionPath([...rows.slice(0,-1),{scores:[-100,50,-20]}],families,families));
    assert.equal(transmissionPath(rows,families,['geopolitics','missing']),null);
});

import {cryptoLiquidity} from '../lib/core/liquidity.ts';
test('liquidity screen cannot pass on a single spike, ignores older prices and rejects missing volume',()=>{
    const days=Array.from({length:30},()=>({close:10,volume:90_000}));
    const result=cryptoLiquidity([{close:1e6,volume:1e6},...days.slice(1),{close:1,volume:1e12}],'venue');
    assert.equal(result.medianDailyNotionalUSD,900_000);assert.ok(result.medianDailyNotionalUSD<result.minimumUSD);
    assert.throws(()=>cryptoLiquidity(days.slice(1),'venue'));
    assert.throws(()=>cryptoLiquidity([...days.slice(1),{close:100,volume:NaN}],'venue'));
});

import {additionalSources,feedRecords} from '../lib/core/context-feeds.ts';
test('syndication and policy fallbacks enforce dates, publisher and publication type',()=>{
    const feeds=additionalSources('AAPL','consumer electronics'),rss=feeds.find(p=>p.format==='rss'),atom=feeds.find(p=>p.format==='atom');
    const entry=(title,host,date='Thu, 26 Nov 2026 13:00:00 GMT')=>`<item><title>${title}</title><pubDate>${date}</pubDate><link>https://${host}/a</link></item>`;
    assert.deepEqual(feedRecords(rss,'<rss>'+entry('Tariffs &amp; trade','www.bbc.co.uk')+entry('Tariffs','bbc.co.uk.evil.example')+entry('A trade story','bbc.com','Tue, 01 Sep 2026 01:00:00 GMT')+'</rss>',now).map(x=>x.title),['Tariffs & trade']);
    assert.throws(()=>feedRecords(rss,'<html>error</html>',now));
    assert.equal(feedRecords(atom,'<feed><entry><title><![CDATA[Issuer news]]></title><published>2026-11-25T19:00:00Z</published><link href="https://www.apple.com/newsroom/item/"/></entry></feed>',now)[0].source,'Apple Newsroom');
    const row={title:'Consumer electronics policy',format:'consultation_outcome',link:'/government/consultations/test',public_timestamp:'2026-11-24T00:00:00Z'};
    const data={results:[row,{...row,format:'news_story'},{...row,link:'//example.com/'},{...row,title:'Unrelated topic'}]};
    assert.equal(feedRecords(feeds[0],JSON.stringify(data),now).length,1);
    const releases=additionalSources('ETH','digital assets').find(p=>p.format==='releases'), release={draft:false,prerelease:false,tag_name:'v1',html_url:'https://github.com/ethereum/go-ethereum/releases/tag/v1',published_at:'2026-11-25T13:00:00Z'};
    assert.equal(feedRecords(releases,JSON.stringify([release,{...release,html_url:'https://github.com/other/repo/releases/tag/v2'}]),now).length,1);
});
