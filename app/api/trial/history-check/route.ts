import { isMarket } from '@/lib/core/forecast-markets';
import { publicMarketReview } from '@/lib/server/market-review';
import { body, HttpError, json } from '@/lib/server/http';

export async function POST(request: Request) {
    try {
        const { instrument } = await body(request);
        if (!isMarket(instrument)) throw new HttpError(400, 'Choose a supported market.');
        return json(await publicMarketReview(instrument));
    } catch (error) {
        if (error instanceof HttpError) return json({ error: error.message }, error.status);
        console.error('Historical market check failed', error instanceof Error ? error.name : 'Unknown');
        return json({ error: 'Historical results are unavailable. Please try again.' }, 503);
    }
}
