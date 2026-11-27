import {body, failure, HttpError, identity, json} from '@/lib/server/http';
import {CROSS_MARKET_LENSES} from '@/lib/core/forecast-evidence';
import {collectLenses} from '@/lib/server/ent-data';
import {valueWatch, watchContext, WatchInputError} from '@/lib/core/watch-valuation';

export async function POST(request: Request) {
    try {
        await identity();
        const valuation=valueWatch(await body(request));
        const ids=CROSS_MARKET_LENSES.map(l=>l.id);
        // Price evidence is processed in memory. Only fixed public-series endpoints are contacted.
        const inputs=await collectLenses(valuation.asOf,async()=>{},CROSS_MARKET_LENSES).catch(()=>[]);
        return json({valuation,context:watchContext(valuation,inputs,ids)});
    } catch(e) {
        if(e instanceof WatchInputError)return json({error:e.message},422);
        if(e instanceof HttpError && e.status===401)return json({error:'Sign in to check your watch comparables.'},401);
        return failure(e);
    }
}
