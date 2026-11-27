import { MARKETS, VERIFIED_MARKETS, US_MARKETS, marketField, type Market } from '@/lib/core/forecast-markets';
import { meetsPublishedLiquidityCheck } from '@/lib/core/option-accuracy';
import { json } from '@/lib/server/http';
import { rankedETFs } from '@/lib/server/etf-ranking';

/** Market visibility uses the published turnover check. Each forecast rechecks the live price tape. */
export async function GET(){
    const symbols=[...Object.keys(US_MARKETS) as Market[],...[...VERIFIED_MARKETS].filter(symbol=>meetsPublishedLiquidityCheck(symbol))];
    const etfs=await rankedETFs();
    return json({markets:[...etfs.map(m=>({...m,group:'etfs'})),...[...new Set(symbols)].filter(s=>marketField(s)!=='etfs').map(symbol=>({symbol,name:MARKETS[symbol],group:marketField(symbol)}))]});
}
