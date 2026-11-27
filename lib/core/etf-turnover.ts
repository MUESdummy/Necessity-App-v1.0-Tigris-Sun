import { DAY } from './trial.ts';
import type { MarketDay } from './forecast-evidence.ts';
import { listingCurrency, type ListedMarket } from './forecast-markets.ts';

type Rates={at:number;rates:Map<string,number>};
export function dailyFX(xml:string):Rates[]{
    const dates:Rates[]=[];
    for(const match of xml.matchAll(/<Cube\s+time=['"](\d{4}-\d\d-\d\d)['"]\s*>([\s\S]*?)<\/Cube>/g)){
        const at=Date.parse(match[1]+'T00:00:00Z'),rates=new Map<string,number>();
        for(const entry of match[2].matchAll(/<Cube\s+currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]\s*\/>/g)){
            const amount=Number(entry[2]);
            if(amount>0&&Number.isFinite(amount))rates.set(entry[1],amount);
        }
        if(Number.isFinite(at)&&rates.has('USD'))dates.push({at,rates});
    }
    return dates.sort((a,b)=>b.at-a.at);
}
/** Closing price times reported units is a turnover proxy. Each session is converted separately. */
export function measuredTurnover(symbol:ListedMarket,prices:MarketDay[],rates:Rates[]){
    if(prices.length!==30)throw Error('30 completed trading sessions are required.');
    const currency=listingCurrency(symbol);
    let fxAsOf:number|undefined;
    const amounts=prices.map(({at,close,volume})=>{
        let fx=1;
        if(currency!=='USD'){
            const applicable=rates.find(r=>r.at<=at&&r.rates.has(currency));
            if(!applicable||at-applicable.at>5*DAY)throw Error('Missing recent exchange rate.');
            fx=applicable.rates.get('USD')!/applicable.rates.get(currency)!;
            fxAsOf=applicable.at;
        }
        const amount=close*volume*fx;
        if(!(amount>0)||!Number.isFinite(amount))throw Error('Invalid turnover.');
        return amount;
    }).sort((a,b)=>a-b);
    return {medianDailyTurnoverUsd:(amounts[14]+amounts[15])/2,
        turnoverThrough:new Date(prices[29].at).toISOString().slice(0,10),
        ...(fxAsOf!==undefined?{fxAsOf:new Date(fxAsOf).toISOString().slice(0,10)}:{})};
}
