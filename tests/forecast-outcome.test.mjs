import test from 'node:test';
import assert from 'node:assert/strict';
import { outcomeVenue, readClosingPrice, outcomeScores } from '../lib/core/forecast-outcome.ts';

const day=86400000, end=Date.UTC(2026,10,20), start=(end-day)/1000;
const kraken=(rows,key='XXBTZUSD')=>({error:[],result:{[key]:rows,last:end/1000}});
const k=(at,price='100')=>[at,price,price,price,price,price,'12',10];
const c=(at,price)=>[at,price,price,price,price,8];

test('matches the locked exchange, symbol and USD product including old Coinbase records',()=>{
    const record={instrument:'BTC',historyProvider:'Kraken',historyUrl:'https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=1440'};
    assert.equal(outcomeVenue(record),'Kraken');
    assert.equal(outcomeVenue({...record,instrument:'ETH'}),null);
    assert.equal(outcomeVenue({...record,historyProvider:'Unrecognized'}),null);
    const old={instrument:'ETH',historyUrl:'https://api.exchange.coinbase.com/products/ETH-USD/candles?granularity=86400'};
    assert.equal(outcomeVenue(old),'Coinbase Exchange');
    assert.equal(outcomeVenue({...old,historyProvider:'Kraken'}),null);
    assert.equal(outcomeVenue({...old,historyUrl:old.historyUrl.replace('ETH-USD','ETH-USDT')}),null);
});

test('pending targets never fetch; resolves only the exact completed Kraken bucket',async()=>{
    const none=()=>{throw new Error('Unexpected fetch');};
    const pending=await readClosingPrice('BTC','Kraken',end,end-1,none);
    assert.equal(pending.status,'pending');
    const rows=[k(start-86400,'66'),k(start,'101'),k(end/1000,'120')];
    const yes=await readClosingPrice('BTC','Kraken',end,end+100,async url=>{assert.equal(url,'https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=1440');return kraken(rows);});
    assert.equal(yes.close,101);
    assert.equal(yes.closesAt,end);
    assert.equal(yes.instrument,'BTC');
    for (const m of [true,[1],.5,'0x2']) {
        const malformed=k(start);malformed[7]=m;
        assert.equal((await readClosingPrice('BTC','Kraken',end,end+100,async()=>kraken([malformed,rows[2]]))).status,'unavailable');
    }
    for(const envelope of [kraken(rows.slice(0,2)),kraken([rows[0],rows[2]]),kraken(rows,'XETHZUSD'),kraken([rows[1],k(start,'99'),rows[2]]),kraken([k(start,'0'),rows[2]]),{error:['unavailable']}]){
        assert.equal((await readClosingPrice('BTC','Kraken',end,end+100,async()=>envelope)).status,'unavailable');
    }
});

test('retrieves the exact Coinbase product bucket; never substitutes the following close',async()=>{
    const rows=[c(end/1000,108),c(start,110),c(start-86400,88)];
    const yes=await readClosingPrice('ETH','Coinbase Exchange',end,end+10,async url=>{assert.match(url,/products\/ETH-USD\/candles/);return rows;});
    assert.equal(yes.close,110);
    for(const malformed of [true,[110],'0x6e']){
        assert.equal((await readClosingPrice('ETH','Coinbase Exchange',end,end+10,async()=>[c(start,malformed)])).status,'unavailable');
    }
    assert.equal((await readClosingPrice('ETH','Coinbase Exchange',end,end+10,async()=>[rows[0],rows[2]])).status,'unavailable');
    assert.equal((await readClosingPrice('ETH','Coinbase Exchange',end,end+10,async()=>{throw Error('unavailable');})).status,'unavailable');
});

test('point errors use the actual close; the inclusive tolerance uses the original forecast price',()=>{
    const f={maturesAt:end,estimate:100,lower:88,upper:112,comparison:{standard:{estimate:105},noChange:{estimate:98}}};
    const hit=outcomeScores(f,112);
    assert.equal(hit.inRange,true);
    assert.equal(hit.inTolerance,true);
    assert.ok(Math.abs(hit.entError-100*12/112)<1e-10);
    assert.equal(hit.standardError,6.25);
    assert.equal(hit.noChangeError,12.5);
    assert.equal(outcomeScores(f,87.99).inTolerance,false);
    assert.equal(outcomeScores(f,112.001).inRange,false);
    assert.equal(outcomeScores({...f,estimate:.05},.044).inTolerance,true);
    assert.equal(outcomeScores({...f,estimate:.05},.04399999).inTolerance,false);
});
