import type {Market} from './forecast-markets.ts';
import type {MarketObservation} from './market-monitoring.ts';

export type HeldAnchor={instrument:Market;referenceAt:number;referencePrice:number|null;venue:string|null;maturesAt:number};
export function heldObservation(anchor:HeldAnchor,observation:MarketObservation|null,now:number){
    if(!observation || !anchor.referencePrice || anchor.referencePrice<=0 || !anchor.venue || now>=anchor.maturesAt)return null;
    if(observation.instrument!==anchor.instrument || observation.venue!==anchor.venue
        || observation.referenceAt<=anchor.referenceAt || observation.referenceAt>=anchor.maturesAt
        || observation.referenceAt>observation.checkedAt || observation.checkedAt>now
        || now-observation.checkedAt>86400000 || !Number.isFinite(observation.referencePrice) || observation.referencePrice<=0)return null;
    return {observation,change:100*(observation.referencePrice-anchor.referencePrice)/anchor.referencePrice};
}
