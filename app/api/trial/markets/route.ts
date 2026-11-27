import { MARKETS, VERIFIED_MARKETS, US_MARKETS, marketField, type Market } from '@/lib/core/forecast-markets';
import { meetsPublishedLiquidityCheck } from '@/lib/core/option-accuracy';
import { json } from '@/lib/server/http';

/** Market visibility uses the published turnover check. Each forecast rechecks the live price tape. */
export async function GET(){
    const symbols=[...Object.keys(US_MARKETS) as Market[],...[...VERIFIED_MARKETS].filter(symbol=>meetsPublishedLiquidityCheck(symbol))];
    return json({markets:[...new Set(symbols)].map(symbol=>({symbol,name:MARKETS[symbol],group:marketField(symbol)}))});
}
