import {commodityTargets, type CommodityEstimate} from './commodity-model.ts';
import type {CommodityPrecision} from './commodity-precision.ts';

export function commodityTargetPeriod(month:string) {
    const from=month+'-01';
    const lastDay=new Date(from+'T00:00:00Z');
    lastDay.setUTCMonth(lastDay.getUTCMonth()+1,0);
    return {from,through:lastDay.toISOString().slice(0,10)};
}

/** The visitor's issued outlook, separate from the old model kept for comparison. */
export function publishedCommodityForecast(
    target:Pick<CommodityEstimate,'id'|'targetMonth'>,
    precision:CommodityPrecision,
) {
    const market=commodityTargets[target.id];
    return {
        model:precision.model, commodity:target.id, label:market.label,
        measure:'calendar-month average' as const, period:commodityTargetPeriod(target.targetMonth),
        unit:market.unit, estimate:precision.estimate, lower:precision.lower, upper:precision.upper,
        historicalCoverage:{
            lowPercent:precision.confidenceLow, highPercent:precision.confidenceHigh,
            hits:precision.hits, count:precision.count,
            recent:{hits:precision.recentHits,count:precision.recentCount},
        },
    };
}

export type PublishedCommodityForecast=ReturnType<typeof publishedCommodityForecast>;
