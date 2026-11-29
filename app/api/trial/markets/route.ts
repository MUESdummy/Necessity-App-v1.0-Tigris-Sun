import { marketCatalog } from '@/lib/core/market-catalog';
import { json } from '@/lib/server/http';
import { rankedETFs } from '@/lib/server/etf-ranking';

export async function GET(request: Request) {
    const includeTurnover = new URL(request.url).searchParams.get('turnover') === '1';
    return json({markets: marketCatalog(includeTurnover ? await rankedETFs() : [])});
}
