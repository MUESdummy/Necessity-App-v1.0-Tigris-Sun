import {isListedMarket,listing,marketField,type Market} from './forecast-markets.ts';
import type {EvidenceReading} from './research-ticker.ts';

const cryptoBase=(target:string)=>target==='BTC'?'XBT':target==='DOGE'?'XDG':target;
export function tradeURL(target:Market){
    return isListedMarket(target)?'https://query1.finance.yahoo.com/v8/finance/chart/'+target+'?interval=1d&range=5d':
        'https://api.kraken.com/0/public/Trades?pair='+cryptoBase(target)+'USD&count=1';
}
export function marketReading(target:Market,raw:unknown,now:number):EvidenceReading {
    const url=tradeURL(target);
    const source=isListedMarket(target)?'Yahoo Finance':'Kraken';
    let price:unknown,seconds:unknown,currency='USD';
    if(isListedMarket(target)){
        const chart=(raw as {chart?:{error?:unknown;result?:Array<{meta?:Record<string,unknown>}>}}|null)?.chart;
        const meta=chart?.result?.[0]?.meta;
        const venue=listing(target);
        if(chart?.error!==null||chart.result?.length!==1||meta?.symbol!==target||meta.currency!==venue.currency||
            meta.exchangeTimezoneName!==venue.zone||meta.instrumentType!==(marketField(target)==='etfs'?'ETF':'EQUITY'))
            throw Error('Listing could not be verified.');
        currency=venue.currency;price=meta.regularMarketPrice;seconds=meta.regularMarketTime;
    }else{
        const envelope=raw as {error?:unknown;result?:Record<string,unknown>}|null;
        if(!Array.isArray(envelope?.error)||envelope.error.length||!envelope.result)throw Error('Pair unavailable.');
        const keys=Object.keys(envelope.result).filter(k=>k!=='last');
        const base=cryptoBase(target);
        if(keys.length!==1||![base+'USD',base+'ZUSD','X'+base+'ZUSD'].includes(keys[0]))throw Error('Unexpected settlement pair.');
        const rows=envelope.result[keys[0]];
        if(!Array.isArray(rows)||rows.length!==1||!Array.isArray(rows[0])||
            typeof rows[0][0]!=='string'||!/^\d+(\.\d+)?$/.test(rows[0][0]))throw Error('Trade unavailable.');
        price=Number(rows[0][0]);seconds=rows[0][2];
    }
    if(typeof seconds!=='number'||!Number.isFinite(seconds)||seconds<=0||seconds*1000>now||now-seconds*1000>10*86400000||
        typeof price!=='number'||!Number.isFinite(price)||price<=0)throw Error('A dated price is unavailable.');
    const value=new Intl.NumberFormat('en',{style:'currency',currency,maximumFractionDigits:price<1?8:2}).format(price);
    return {label:isListedMarket(target)?'Latest reported price':'Latest trade',value,period:new Date(seconds*1000).toISOString(),source,url};
}
