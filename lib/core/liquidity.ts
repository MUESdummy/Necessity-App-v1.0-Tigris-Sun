import type { MarketDay } from './forecast-evidence.ts';
const SESSIONS=30;
const MINIMUM_USD=1_000_000;

/** Venue-specific proxy for daily turnover; not depth or executable size. */
export function cryptoLiquidity(prices:MarketDay[],provider:string){
    const days=prices.slice(-SESSIONS);
    if(days.length!==SESSIONS)throw new Error('Liquidity requires 30 completed daily volume observations.');
    const amounts=days.map(p=>p.close*p.volume).sort((a,b)=>a-b);
    if(amounts.some(v=>!Number.isFinite(v)||v<=0))throw new Error('Daily traded notional could not be verified.');
    const medianDailyNotionalUSD=(amounts[14]+amounts[15])/2;
    return {medianDailyNotionalUSD,minimumUSD:MINIMUM_USD,sessions:SESSIONS,provider};
}
