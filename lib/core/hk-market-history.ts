import { dateUTC, sourceNumber, type MarketDay } from './forecast-evidence.ts';

type Tencent = {code?: number; data?: Record<string,{day?: unknown; qt?: Record<string,unknown[]>}>};
type Eastmoney = {rc?: number; data?: {market?:number; code?:string; klines?:unknown}};
type Reader = (url:string)=>Promise<unknown>;
type ComparableBar = MarketDay & {open:number};

function pricesByDate(rows:unknown[], csv:boolean) {
    const dates=new Map<number,ComparableBar>();
    for(const row of rows) {
        const fields=csv&&typeof row==='string'?row.split(','):row;
        if(!Array.isArray(fields)||fields.length<6)continue;
        const at=dateUTC(String(fields[0]));
        const [open,close,high,low,volume]=fields.slice(1,6).map(sourceNumber);
        if(!Number.isSafeInteger(at)||![open,close,high,low].every(v=>Number.isFinite(v)&&v>0)||
            !Number.isSafeInteger(volume)||volume<=0||low>Math.min(open,close)||high<Math.max(open,close))continue;
        if(dates.has(at))throw new Error('Repeated Hong Kong source date');
        dates.set(at,{at,open,close,high,low,volume});
    }
    return dates;
}

/** Only admissible for missing historical sessions. The original listing supplies both the reference and settlement closes. */
export async function historicalHongKongBars(symbol:'2800.HK'|'2828.HK',first:number,last:number,primary:Map<number,MarketDay>,read:Reader) {
    const code=symbol.split('.')[0].padStart(5,'0'),key='hk'+code;
    const iso=(at:number)=>new Date(at).toISOString().slice(0,10);
    const begin=iso(first),end=iso(last);
    const urls=['https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param='+key+',day,'+begin+','+end+',1500,',
        'https://push2his.eastmoney.com/api/qt/stock/kline/get?'+new URLSearchParams({secid:'116.'+code,klt:'101',fqt:'0',
            beg:begin.replaceAll('-',''),end:end.replaceAll('-',''),fields1:'f1,f2,f3,f4,f5,f6',fields2:'f51,f52,f53,f54,f55,f56'})];
    const [tx,em]=await Promise.all(urls.map(read)) as [Tencent|null,Eastmoney|null];
    const item=tx?.data?.[key],other=em?.data;
    if(tx?.code!==0||item?.qt?.[key]?.[2]!==code||em?.rc!==0||other?.market!==116||other?.code!==code||
        !Array.isArray(item?.day)||!Array.isArray(other.klines)||item.day.length>1500||other.klines.length>1500)
        throw new Error('Unverified Hong Kong listing or source fields');
    const one=pricesByDate(item.day,false),two=pricesByDate(other.klines,true);
    const supplement=new Map<number,MarketDay>();
    let overlaps=0;
    for(const [at,bar] of one) {
        const otherBar=two.get(at);
        if(at<first||at>last||!otherBar||bar.open!==otherBar.open||bar.high!==otherBar.high||bar.low!==otherBar.low||
           bar.close!==otherBar.close||bar.volume!==otherBar.volume)continue;
        const original=primary.get(at);
        if(original) {
            // Yahoo represents many same-currency prices as 32-bit floating point.
            if(original.high===Math.fround(bar.high)&&original.low===Math.fround(bar.low)&&
                original.close===Math.fround(bar.close)&&original.volume===bar.volume)overlaps++;
        } else if(at<last) {
            const {at:date,close,high,low,volume}=bar;
            supplement.set(date,{at:date,close,high,low,volume});
        }
    }
    if(overlaps<20)throw new Error('Insufficient overlapping original-listing observations');
    return {supplement,urls};
}
