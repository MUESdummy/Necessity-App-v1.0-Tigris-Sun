import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalog} from '../lib/collectibles/catalog.ts';
import {analyzeSales,reportFor} from '../lib/collectibles/valuation.ts';
const now=Date.UTC(2026,10,27);
const sales=[1,2,3,3,4].map((d,i)=>({date:'2026-11-0'+d,usd:[100,110,120,1000,120][i],lot:String(i),source:'https://example.org/'+i,origin:'archive'}));
test('same-day sales collapse before expanding holdout; future prices never enter the prior forecast',()=>{
    const v=analyzeSales(sales,now);
    assert.equal(v.dates,4);assert.equal(v.tests,1);assert.equal(v.hits,1);assert.equal(v.estimate,115);
    assert.equal(analyzeSales(sales.slice(0,2),now).tests,0);
});
test('date-aware estimates abstain on sparse or stale data while retaining archived sale evidence',()=>{
    const c=reportFor('morgan-1881s',[],false,now);
    assert.equal(c.sales.length,6);assert.equal(c.dates,4);assert.equal(c.tests,1);
    assert.notEqual(c.estimate,null);
    assert.equal(reportFor('mario-3',[],false,now).estimate,null);
    assert.equal(reportFor('mario-3',[],false,now).tests,0);
    assert.equal(reportFor('daytona-126500',[],false,now).estimate,null);
});
test('manual data stays separated by selection; rejects invalid, duplicate, future or unconfirmed evidence',()=>{
    const row={date:'2026-11-20',usd:200,source:'https://comics.ha.com/itm/memorabilia/a/1234-5678.s'};
    assert.equal(reportFor('jordan-fleer',[row],true,now).sales.length,1);
    assert.throws(()=>reportFor('jordan-fleer',[row],false,now),/Confirm/);
    assert.throws(()=>reportFor('jordan-fleer',[row,{...row,source:row.source+'?tracking=1'}],true,now),/already/);
    assert.throws(()=>reportFor('jordan-fleer',[{...row,date:'2027-01-01'}],true,now),/valid/);
    assert.throws(()=>reportFor('jordan-fleer',[{...row,source:'https://ha.com.other.org/1234'}],true,now),/listed venue/);
    assert.throws(()=>reportFor('invalid',[],false,now),/listed/);
    assert.equal(reportFor('jordan-fleer',[],false,now).sales.length,0);
});
test('each collectible category has multiple exact targets, with five watch brands and multiple references per maker',()=>{
    const watches=catalog.filter(x=>x.category==='watches');
    const makers=new Set(watches.map(x=>x.maker));
    assert.equal(makers.size,5);
    for(const maker of makers)assert.ok(watches.filter(x=>x.maker===maker).length>=2);
    for(const field of ['coins','cards','games'])assert.ok(catalog.filter(x=>x.category===field).length>=2);
    assert.equal(new Set(catalog.map(x=>x.id)).size,catalog.length);
});

test('vintage game publishes a dated next-sale change, with an independent flat baseline under the same eligibility rules',()=>{
    const v=reportFor('pokemon-red',[],false,now);
    assert.equal(v.estimate,62);assert.equal(v.latestPrice,69);assert.equal(v.tests,1);assert.equal(v.directionHits,0);
    assert.equal(v.mae,14);assert.equal(v.flatMae,14);
    assert.ok(Math.abs(v.nextChange-100*(62/69-1))<1e-9);
    assert.equal(v.archiveRevision,'2026-11-27.2');
    assert.equal(analyzeSales(sales,now+400*86400000).nextChange,null);
});

test('as-of snapshots exclude every sale after the requested date',()=>{
    const old=reportFor('pokemon-red',[],false,Date.UTC(2026,8,19));
    assert.equal(old.latest,'2026-09-19');assert.equal(old.sales.length,2);assert.equal(old.estimate,null);assert.equal(old.tests,0);
});

test('the GMT forecast isolates winning-bid prices and links published evidence for each archived amount',()=>{
    const target=catalog.find(x=>x.id==='gmt-126710');
    assert.ok(target.sales.length>=3);
    assert.ok(target.sales.every(x=>x.priceBasis==='winning-bid' && x.resultSource.startsWith('https://') && x.source.startsWith('https://shop.getbezel.com/listings/')));
    assert.notEqual(reportFor(target.id,[],false,now).estimate,null);
    assert.throws(()=>reportFor(target.id,[{date:'2026-11-26',usd:20000,source:'https://shop.getbezel.com/listings/11111'}],true,now),/before all fees/);
});
