import test from 'node:test';
import assert from 'node:assert/strict';
import '../scripts/qa/isolated-runtime.mjs';
import { FRED_LENSES } from '../lib/core/forecast-evidence.ts';
import {EXTENDED_CANDLE_DAYS} from '../lib/core/price-tape.ts';
import { usPriceTape } from '../lib/core/us-equity-tape.ts';
const {collectLenses} = await import('../lib/server/ent-data.ts');
const day = 86400000;

test('a wider FRED response can supply the same series through the same cutoff',async t=>{
    const anchor=Date.UTC(2026,10,29), start=anchor-(EXTENDED_CANDLE_DAYS+40)*day;
    const shortStart=new Date(start).toISOString().slice(0,10);
    const lens=FRED_LENSES.find(l=>l.id==='DEXUSEU');
    const urls=[];
    t.mock.method(globalThis,'fetch',async url=>{
        const requested=new URL(url);urls.push(requested);
        assert.equal(requested.searchParams.get('id'),'DEXUSEU');
        assert.equal(requested.searchParams.get('coed'),'2026-11-28');
        if(requested.searchParams.get('cosd')===shortStart)return new Response('',{status:503});
        const rows=['observation_date,DEXUSEU'];
        for(let at=start-day;at<=anchor;at+=day)rows.push(new Date(at).toISOString().slice(0,10)+',1.15');
        return new Response(rows.join('\n'),{headers:{'Content-Type':'text/csv'}});
    });
    const [observed]=await collectLenses(anchor,async()=>{},[lens],'BTC');
    assert.ok(observed);
    assert.equal(urls.length,2);
    assert.equal(observed.requestUrl,urls[1].href);
    assert.equal(observed.points[0].at,start);
    assert.equal(observed.points.at(-1).at,anchor-day);
    assert.equal(observed.lens.provider,lens.provider);
});

test('identical daily OHLCV duplicates collapse while conflicting records reject the session',async()=>{
    const anchor=Date.UTC(2026,10,28);
    const result={meta:{symbol:'IOZ.AX',currency:'AUD',instrumentType:'ETF',dataGranularity:'1d',exchangeTimezoneName:'Australia/Sydney'},
        timestamp:[Date.parse('2026-11-26T23:00Z')/1000,Date.parse('2026-11-27T05:10Z')/1000],
        indicators:{quote:[{open:[35.19,35.19],high:[35.51,35.51],low:[35.19,35.19],close:[35.49,35.49],volume:[246711,246711]}]}};
    const read=()=>usPriceTape('IOZ.AX',anchor,async()=>({chart:{error:null,result:[result]}}),1);
    assert.deepEqual((await read()).prices,[{at:anchor-day,high:35.51,low:35.19,close:35.49,volume:246711}]);
    result.indicators.quote[0].open[1]=35.20;
    await assert.rejects(read,/duplicate/);
});

test('Hong Kong supplements require two matching publishers and original-series overlap; the reference never changes',async()=>{
    const {historicalHongKongBars}=await import('../lib/core/hk-market-history.ts');
    const start=Date.UTC(2026,8,1),last=start+26*day,close=24.12;
    const iso=at=>new Date(at).toISOString().slice(0,10);
    const primary=new Map(Array.from({length:21},(_,i)=>{
        const at=start+i*day;
        return [at,{at,high:25,low:23,close:Math.fround(close),volume:1000}];
    }));
    const tencent=Array.from({length:27},(_,i)=>[iso(start+i*day),'24',String(close),'25','23','1000']);
    const eastmoney=tencent.map(row=>[...row]);
    eastmoney[22][5]='1001';
    eastmoney[23][2]='24.13';
    const quotes={code:0,data:{hk02800:{qt:{hk02800:['name','fund','02800']},day:tencent}}};
    const secondary={rc:0,data:{code:'02800',market:116,klines:eastmoney.map(r=>r.join(','))}};
    const read=async url=>url.includes('eastmoney')?secondary:quotes;
    const check=()=>historicalHongKongBars('2800.HK',start,last,primary,read);
    const {supplement,urls}=await check();
    assert.deepEqual([...supplement.keys()],[21,24,25].map(i=>start+i*day));
    assert.ok(urls[0].includes('hk02800,day,'));
    assert.ok(urls[1].includes('116.02800'));
    primary.delete(start);primary.delete(start+day);
    await assert.rejects(check,/overlapping/);
    secondary.data.code='02828';
    await assert.rejects(check,/listing/);
});
