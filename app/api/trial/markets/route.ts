import { isMarket } from '@/lib/core/forecast-markets';
import { latestCopperScreens, latestMarketStatus } from '@/lib/server/market-monitoring';
import { marketCatalog } from '@/lib/core/market-catalog';
import { json } from '@/lib/server/http';
import { rankedETFs } from '@/lib/server/etf-ranking';

export async function GET(request: Request) {
    const query = new URL(request.url).searchParams;
    if(query.get('copper')==='1')return json({screens:await latestCopperScreens()});
    if(query.has('status')){
        const id=query.get('status');
        return isMarket(id)?json({status:await latestMarketStatus(id)}):json({error:'Choose a listed market.'},400);
    }
    const includeTurnover = query.get('turnover') === '1';
    return json({markets: marketCatalog(includeTurnover ? await rankedETFs() : [])});
}
