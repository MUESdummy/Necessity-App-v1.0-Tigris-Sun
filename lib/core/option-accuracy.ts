import current from '../../public/validation/market-accuracy-2026-12-02.json' with { type: 'json' };
import archive from '../../public/validation/option-accuracy.json' with { type: 'json' };

export const publicFinanceCodeHash=current.financeCodeHash;

type Liquidity = { medianDailyNotionalUSD:number; minimumUSD:number; checkedOn?:string; provider?:string };
type Measurement =
    | {metric:'range-coverage';hits:number;cases:number;jointHits?:number;confidenceScore?:number|null;rollingOrigins?:{count:number};through?:string;liquidity?:Liquidity}
    | {metric:'unavailable';reason:string;liquidity?:Liquidity}
    | {metric:'weekly-count-mae'};

function measurement(snapshot:{options:Record<string,unknown>},id:string){
    return (Object.hasOwn(snapshot.options,id)?snapshot.options[id]:undefined) as Measurement|undefined;
}
export function getOptionAccuracy(id:string):string {
    const measured=measurement(current,id);
    if(measured?.metric==='range-coverage'){
        const studies=measured.rollingOrigins?.count;
        const score=typeof measured.confidenceScore==='number'?
            `Conservative historical copper score ${Math.floor(measured.confidenceScore*10)/10}%. `:'The evidence is insufficient for a copper score. ';
        return `${score}${studies??0} historical forecast starts evaluated for this market. Overlapping dates share outcomes. Checked ${current.checkedOn}.`;
    }
    if(measured?.metric==='unavailable'){
        return `No current-model score on ${current.checkedOn}. ${measured.reason}`;
    }
    const previous=measurement(archive,id);
    if(previous?.metric==='range-coverage'){
        return `The earlier version covered ${previous.hits} of ${previous.cases} closing prices (checked ${archive.checkedOn}). The current version is checked when you run it.`;
    }
    return 'No historical score available.';
}
/** A published exchange turnover observation is separate from a forecast score. */
export function publishedTurnover(id:string) {
    for(const snapshot of [current,archive]){
        const measured=measurement(snapshot,id);
        if(!measured||measured.metric==='weekly-count-mae'||!measured.liquidity)continue;
        const {medianDailyNotionalUSD,minimumUSD,checkedOn,provider}=measured.liquidity;
        if(!Number.isFinite(medianDailyNotionalUSD)||medianDailyNotionalUSD<0||!Number.isFinite(minimumUSD)||minimumUSD<=0)continue;
        return {medianDailyNotionalUSD,minimumUSD,checkedOn:checkedOn??snapshot.checkedOn,provider,
            meetsMinimum:medianDailyNotionalUSD>=minimumUSD};
    }
}
export function meetsPublishedLiquidityCheck(id:string):boolean {
    return publishedTurnover(id)?.meetsMinimum??false;
}
/** Deterministic missing-history gates stay visible until the next published check. */
export function marketForecastUnavailable(id:string):boolean {
    const measured=measurement(current,id);
    return measured?.metric==='unavailable'&&measured.reason.startsWith('Too little verified price history');
}
