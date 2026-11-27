import current from '../../public/validation/market-accuracy-v5.json' with { type: 'json' };
import archive from '../../public/validation/option-accuracy.json' with { type: 'json' };

type Liquidity = { medianDailyNotionalUSD:number; minimumUSD:number };
type Measurement =
    | {metric:'range-coverage';hits:number;cases:number;through?:string;liquidity?:Liquidity}
    | {metric:'unavailable';reason:string;liquidity?:Liquidity}
    | {metric:'weekly-count-mae'};

function measurement(snapshot:{options:Record<string,unknown>},id:string){
    return (Object.hasOwn(snapshot.options,id)?snapshot.options[id]:undefined) as Measurement|undefined;
}
export function getOptionAccuracy(id:string):string {
    const measured=measurement(current,id);
    if(measured?.metric==='range-coverage'){
        return `The closing price landed inside the predicted range in ${measured.hits} of ${measured.cases} earlier tests. Checked ${current.checkedOn}.`;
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
/** Retain dated liquidity verification for markets not included in a subsequent partial check. */
export function meetsPublishedLiquidityCheck(id:string):boolean {
    const measured=measurement(current,id)??measurement(archive,id);
    if(measured?.metric!=='range-coverage'||!measured.liquidity)return false;
    const {medianDailyNotionalUSD,minimumUSD}=measured.liquidity;
    return Number.isFinite(medianDailyNotionalUSD)&&minimumUSD>0&&medianDailyNotionalUSD>=minimumUSD;
}
/** Deterministic missing-history gates stay visible until the next published check. */
export function marketForecastUnavailable(id:string):boolean {
    const measured=measurement(current,id);
    return measured?.metric==='unavailable'&&measured.reason.startsWith('Too little verified price history');
}
