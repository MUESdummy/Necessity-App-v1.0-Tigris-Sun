import {HORIZON} from '@/lib/core/market-horizon';
import { isMarket, VERIFIED_MARKETS, isListedMarket } from '@/lib/core/forecast-markets';
import { computeEntForecast } from '@/lib/server/ent-trial';
import { body, failure, HttpError, json } from '@/lib/server/http';
import { withDemoPrediction } from '@/lib/server/demo-preview';

/** Stateless public research. Only the signed-in confirmation route can reserve a credit. */
export async function POST(request:Request){
    try {
        const {instrument,days}=await body(request);
        if(days!==undefined&&days!==HORIZON)throw new HttpError(400,'Choose the available forecast window.');
        if(!isMarket(instrument)||!(isListedMarket(instrument)||VERIFIED_MARKETS.has(instrument)))throw new HttpError(400,'Choose a listed market.');
        return await withDemoPrediction(request,async()=>({forecast:await computeEntForecast(instrument,async()=>{})}),instrument);
    } catch(error){return failure(error);}
}
