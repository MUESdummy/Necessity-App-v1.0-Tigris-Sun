import { isMarket, VERIFIED_MARKETS, isUSMarket } from '@/lib/core/forecast-markets';
import { computeEntForecast } from '@/lib/server/ent-trial';
import { body, failure, HttpError, json } from '@/lib/server/http';

/** Stateless public research. Only the signed-in confirmation route can reserve a credit. */
export async function POST(request:Request){
    try {
        const {instrument}=await body(request);
        if(!isMarket(instrument)||!(isUSMarket(instrument)||VERIFIED_MARKETS.has(instrument)))throw new HttpError(400,'Choose a listed market.');
        const forecast=await computeEntForecast(instrument,async()=>{});
        return json({forecast});
    } catch(error){return failure(error);}
}
