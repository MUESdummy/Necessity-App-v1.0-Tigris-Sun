import test from 'node:test';
import assert from 'node:assert/strict';
import {valueWatch, watchContext} from '../lib/core/watch-valuation.ts';
const DAY=86400000, today=Date.UTC(2026,10,27), date=d=>new Date(today-d*DAY).toISOString().slice(0,10);
const sale=(i,price=10000+1000*i)=>({date:date(i*4+1),usd:price,currency:'USD',basis:'sold-premium-ex-tax',source:i%2?'https://www.phillips.com/detail/rolex/'+(234200+i):"https://www.christies.com/en/lot/lot-"+(6040000+i)});
const spec=(n)=>({brand:'Maker',reference:'A.12',variant:'Steel/blue',condition:'Very good',contents:'Watch only',confirmed:true,sales:Array.from({length:n},(_,i)=>sale(i))});
test('median and middle half describe actual observations, not future prices',()=>{
    const inp=spec(5);inp.sales[4].usd=1000000;
    const v=valueWatch(inp,today);
    assert.deepEqual([v.median,v.p25,v.p75,v.houses,v.count],[12000,11000,13000,2,5]);
    assert.deepEqual(v.sales.map(x=>x.usd),[1000000,13000,12000,11000,10000]);
});
test('refuses duplicates, stale/future dates, missing consent, asks, non-USD and mixed source quality',()=>{
    const cases=[
        x=>{x.sales[4].source='https://christies.com/lot/a-new-name-6040000?ref=a#lot';},
        x=>{x.sales.forEach((s,i)=>s.source='https://www.phillips.com/detail/maker/'+(234000+i));},
        x=>{x.sales.forEach((s,i)=>s.date=date(61+i*5));},
        x=>{x.sales[0].date='2026-02-30';},x=>{x.sales[0].date=date(-1);},
        x=>{x.sales.forEach(s=>s.date=date(2));},
        x=>{x.confirmed=false;},x=>{x.sales[0].basis='hammer';},x=>{x.sales[0].currency='EUR';},
        x=>{x.sales[0].source='https://bonhams.com.example.org/auction/111/lot/11/item';},
        x=>{x.sales[0].source='https://www.sothebys.com/en/buy/auction/2025/a';},x=>{x.sales.pop();},
    ];
    for(const modify of cases){const o=spec(5);modify(o);assert.throws(()=>valueWatch(o,today));}
});
function feed(id,family,phase=0){return {lens:{id,domain:id,family,provider:'test',sourceUrl:'https://unit.test/',lag:2,maxDelay:3,sign:1,mode:'level'},points:Array.from({length:400},(_,i)=>({at:today+(i-399)*DAY,value:10+Math.sin((i+phase)/14)})),retrievedAt:today,requestUrl:'test',fingerprint:'fixture'};}
test('conditional median uses lagged evidence, reflects only actual nearby sales, and abstains on unsupported comparisons',()=>{
    const input=[feed('FX','dollar'),feed('LABOR','households',3),feed('GPR','geopolitics',1)],ids=input.map(x=>x.lens.id);
    const v=valueWatch(spec(12),today),ctx=watchContext(v,input,ids);
    assert.ok(ctx.matched);assert.equal(ctx.matched.count,6);
    const prices=v.sales.filter(x=>ctx.matched.sources.includes(x.source)).map(x=>x.usd).sort((a,b)=>a-b);
    assert.equal(ctx.matched.median,(prices[2]+prices[3])/2);
    const revisedLater=input.map(s=>({...s,points:s.points.map(p=>p.at>today-2*DAY?{...p,value:1e6}:p)}));
    assert.deepEqual(watchContext(v,revisedLater,ids),ctx);
    assert.equal(watchContext(v,input.slice(1),ids).matched,null);
    assert.equal(watchContext(valueWatch(spec(5),today),input,ids).matched,null);
    assert.equal(watchContext(v,input.map(x=>({...x,points:x.points.slice(0,-20)})),ids).matched,null);
});
