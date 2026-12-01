import current from '../../public/validation/market-accuracy-2026-11-29-expanded.json' with { type: 'json' };
import archive from '../../public/validation/option-accuracy.json' with { type: 'json' };

export const publicFinanceCodeHash=current.financeCodeHash;

type Liquidity = { medianDailyNotionalUSD:number; minimumUSD:number; checkedOn?:string; provider?:string };
type Measurement =
    | {metric:'range-coverage';hits:number;cases:number;jointHits?:number;through?:string;liquidity?:Liquidity}
    | {metric:'unavailable';reason:string;liquidity?:Liquidity}
    | {metric:'weekly-count-mae'};

function measurement(snapshot:{options:Record<string,unknown>},id:string){
    return (Object.hasOwn(snapshot.options,id)?snapshot.options[id]:undefined) as Measurement|undefined;
}
export function getOptionAccuracy(id:string):string {
    const measured=measurement(current,id);
    if(measured?.metric==='range-coverage'){
        const joint=measured.jointHits;
        const copper=joint===undefined?'':` In ${joint} of those ${measured.cases} tests the close was also within 12% of the estimate.`;
        return `The closing price landed inside the predicted range in ${measured.hits} of ${measured.cases} earlier tests.${copper} Checked ${current.checkedOn}.`;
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
