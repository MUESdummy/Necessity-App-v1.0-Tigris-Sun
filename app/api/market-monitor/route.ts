import { isMarket } from '@/lib/core/forecast-markets';
import { latestMarketObservations } from '@/lib/server/market-monitoring';

export async function GET(request:Request){
    const symbol=new URL(request.url).searchParams.get('symbol');
    if(!isMarket(symbol))return Response.json({error:'Choose a listed market.'},{status:400});
    const result=await latestMarketObservations([symbol]);
    return Response.json({observation:result[symbol]??null},{headers:{'Cache-Control':'public, max-age=60'}});
}
