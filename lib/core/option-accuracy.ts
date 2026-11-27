import snapshot from '../../public/validation/option-accuracy.json' with { type: 'json' };

type Liquidity = { medianDailyNotionalUSD:number; minimumUSD:number; sessions:number; provider:string };
type MeasuredOption =
    | { metric:'range-coverage'; hits:number; cases:number; liquidity?:Liquidity }
    | { metric:'weekly-count-mae'; mae:number; cases:number }
    | { metric:'unavailable'; reason:string };
const options = snapshot.options as Record<string, MeasuredOption>;

export function getOptionAccuracy(id: string): string {
    const result = Object.hasOwn(options,id) ? options[id] : undefined;
    if (!result) return 'No historical score available.';
    const checked = ' · checked '+snapshot.checkedOn;
    if (result.metric === 'range-coverage') {
        const percentage = Number((100*result.hits/result.cases).toFixed(1));
        return 'Historical range coverage '+percentage+'% ('+result.hits+'/'+result.cases+')'+checked;
    }
    if (result.metric === 'weekly-count-mae') {
        const unit=id==='epa-proposals' || id==='faa-proposals' ? 'documents' : 'earthquakes';
        return 'Mean absolute error '+Number(result.mae.toFixed(2))+' '+unit+'/week ('+result.cases+' weeks)'+checked;
    }
    return 'No historical score. '+result.reason+checked;
}

export function meetsPublishedLiquidityCheck(id: string): boolean {
    const result = Object.hasOwn(options,id) ? options[id] : undefined;
    if (result?.metric !== 'range-coverage' || !result.liquidity) return false;
    const { medianDailyNotionalUSD, minimumUSD } = result.liquidity;
    return Number.isFinite(medianDailyNotionalUSD) && minimumUSD > 0 && medianDailyNotionalUSD >= minimumUSD;
}
