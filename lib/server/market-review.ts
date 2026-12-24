import { ENT_MODEL } from '../core/ent-forecast';
import { reviewThreshold } from '../core/threshold-review';
import { isListedMarket, type Market } from '../core/forecast-markets';
import { listingReference } from '../core/listing-sessions';
import { DAY } from '../core/trial';
import { gatherCopperPanel } from './ent-trial';
import { cacheRead } from './feeds';
import { HttpError } from './http';

/** Whitelist public historical aggregates. Never cache a quote or new estimate here. */
export async function publicMarketReview(symbol:Market) {
    const today=()=>Math.floor(Date.now()/DAY)*DAY;
    const anchor=today(), ttl=600_000;
    let failure:unknown;
    const result=await cacheRead(`threshold-review-v3:${ENT_MODEL}:${anchor}:${symbol}`,ttl,async()=>{
        try {
            const panel=await gatherCopperPanel(symbol);
            const {instrument,historyProvider,referenceAt,fit,backtest,sources,issuedAt,sourceChecks}=panel.receipt;
            const {ent,standard,noChange}=backtest;
            const review=reviewThreshold(panel);
            if(!review||!(['ent','standard','noChange'] as const).every(k=>
                backtest[k].count===review.all.count && Math.abs(backtest[k].mape-review.all[k])<1e-9))
                throw new HttpError(503,'The source checks disagree. Try another market or check again later.');
            const indicators=sources.map(({domain,provider,family,latest,sourceUrl})=>({domain,provider,group:family,latest,sourceUrl}));
            const excluded=sourceChecks.filter(s=>!s.used).map(({domain,reason})=>({domain,reason}));
            return {instrument,historyProvider,referenceAt,holdoutFrom:fit.holdoutFrom,domains:sources.length+1,indicators,excluded,
                checkedAt:issuedAt,backtest:{ent,standard,noChange},review};
        } catch(e){
            // A verified market refusal is a valid result for this close.
            // Provider errors stay transient and are never recorded as refusals.
            if(e instanceof HttpError&&e.status===422)return {instrument:symbol,checkedAt:Date.now(),rejection:e.message};
            failure=e;
            throw e;
        }
    },AbortSignal.timeout(46_000));
    if(today()===anchor&&result?.instrument===symbol&&result.checkedAt<=Date.now()&&Date.now()-result.checkedAt<ttl){
        if(result.rejection!==undefined)throw new HttpError(422,result.rejection);
        if(result.referenceAt===(isListedMarket(symbol)?listingReference(symbol,anchor):anchor))return result;
    }
    if(failure instanceof HttpError)throw failure;
    throw new HttpError(503,'The comparison could not be verified. Try again shortly. No copper was used.');
}
