import { coinbaseUrl, krakenOHLC, hasKrakenTrades } from './price-tape.ts';
import { HORIZON, type MarketHorizon } from './market-horizon.ts';
import { DAY } from './trial.ts';
import { accuracy } from './predictions.ts';
import { PRICE_SCORE_METRIC } from './token-policy.ts';
import { exchangeCandles, sourceNumber } from './forecast-evidence.ts';
import { matchesUSHistory, usClosingPrice } from './us-equity-tape.ts';
import { isListedMarket, type Market } from './forecast-markets.ts';
import type { EntForecast } from './ent-forecast.ts';

export type OutcomeVenue = 'Kraken' | 'Coinbase Exchange' | 'Yahoo Finance';
export type ClosingPrice =
    | { status: 'pending' | 'unavailable'; message: string }
    | { status: 'observed'; venue: OutcomeVenue; instrument: Market; closesAt: number; close: number; sourceUrl: string };

function krakenPair(symbol: Market) {
    const base = symbol === 'BTC' ? 'XBT' : symbol === 'DOGE' ? 'XDG' : symbol;
    return { pair: base + 'USD', keys: new Set([base + 'USD', 'X' + base + 'ZUSD', symbol + 'USD', symbol+'/USD']) };
}

/** Older ENT records can omit the provider name but still contain the original exchange URL. */
export function outcomeVenue(f: Pick<EntForecast, 'instrument'|'historyUrl'> & { historyProvider?: string }): OutcomeVenue | null {
    try {
        const url = new URL(f.historyUrl);
        if (isListedMarket(f.instrument)) {
            return matchesUSHistory(url,f.instrument) && f.historyProvider==='Yahoo Finance' ? 'Yahoo Finance' : null;
        }
        let venue: OutcomeVenue | null = null;
        if (url.origin === 'https://api.kraken.com' && url.pathname === '/0/public/OHLC' &&
            url.searchParams.get('interval') === '1440' && krakenPair(f.instrument).keys.has(url.searchParams.get('pair') || '')) venue = 'Kraken';
        if (url.origin === 'https://api.exchange.coinbase.com' && url.pathname === '/products/' + f.instrument + '-USD/candles' &&
            url.searchParams.get('granularity') === '86400') venue = 'Coinbase Exchange';
        return f.historyProvider && f.historyProvider !== venue ? null : venue;
    } catch { return null; }
}

export async function readClosingPrice(instrument: Market, venue: OutcomeVenue, closesAt: number, now: number,
    fetchJSON: (url: string) => Promise<unknown>, horizon:MarketHorizon=HORIZON): Promise<ClosingPrice> {
    if (now < closesAt) return { status: 'pending', message: 'The target daily candle is still open.' };
    const start = closesAt - DAY;
    const noCandle: ClosingPrice = { status: 'unavailable', message: 'The original exchange did not confirm a unique, completed candle for this target.' };
    try {
        let sourceUrl: string;
        let rows: unknown;
        if (venue === 'Yahoo Finance') {
            if (!isListedMarket(instrument)) return noCandle;
            return {status:'observed',venue,instrument,closesAt,...await usClosingPrice(instrument,closesAt,now,fetchJSON,horizon)};
        }
        if (isListedMarket(instrument)) return noCandle;
        if (venue === 'Kraken') {
            const { pair, keys } = krakenPair(instrument);
            // Canonical Kraken AssetPairs IDs for markets with legacy X/Z prefixes.
            const canonical:Partial<Record<Market,string>>={BTC:'XXBTZUSD',ETH:'XETHZUSD',LTC:'XLTCZUSD',ETC:'XETCZUSD',XLM:'XXLMZUSD',ZEC:'XZECZUSD'};
            const queries=[{pair,interval:'1440'},{pair:canonical[instrument]??pair,interval:'1440',since:String(start/1000)},{pair:instrument+'/USD',interval:'1440'}];
            for(const query of queries) {
                try {
                    const url='https://api.kraken.com/0/public/OHLC?'+new URLSearchParams(Object.entries(query).filter((p):p is [string,string]=>typeof p[1]==='string'));
                    const matches=krakenOHLC(await fetchJSON(url),keys).filter(r=>sourceNumber(r[0])===start/1000);
                    if(matches.length!==1)continue;
                    const r=matches[0];
                    if(!hasKrakenTrades(r))continue;
                    const completed=exchangeCandles([[r[0],r[3],r[2],r[1],r[4],r[6]]],start,closesAt);
                    if(completed.length===1)return {status:'observed',venue,instrument,closesAt,close:completed[0].close,sourceUrl:url};
                }catch{ /* Retry the same venue with its bounded window. */ }
            }
            return noCandle;
        } else {
            sourceUrl=coinbaseUrl(instrument,start,closesAt);
            const bars = await fetchJSON(sourceUrl);
            if (!Array.isArray(bars) || bars.length > 300) return noCandle;
            rows = bars.filter(row => Array.isArray(row) && sourceNumber(row[0]) === start / 1000);
        }
        const matches = exchangeCandles(rows, start, closesAt);
        if (matches.length !== 1) return noCandle;
        return { status:'observed', venue, instrument, closesAt, close:matches[0].close, sourceUrl };
    } catch { return { status:'unavailable', message:'The original exchange price could not be verified. You can retry this check.' }; }
}

export function withinTwelvePercent(estimate:number,close:number) {
    const score=accuracy({status:'resolved',metric:PRICE_SCORE_METRIC,point_estimate:estimate,observed_value:close,observed_at:0});
    if(!score.exactFraction)throw new Error('Invalid prices for the recorded forecast.');
    const [n,d]=score.exactFraction.slice(0,-1).split('/').map(BigInt);
    return n>=BigInt(88)*d;
}
export function outcomeScores(f: Pick<EntForecast,'estimate'|'lower'|'upper'|'comparison'|'maturesAt'>, close: number) {
    const error = (estimate: number) => 100 * Math.abs(estimate - close) / close;
    return {
        inRange: close >= f.lower && close <= f.upper,
        inTolerance: withinTwelvePercent(f.estimate,close),
        entError: error(f.estimate), standardError: error(f.comparison.standard.estimate), noChangeError: error(f.comparison.noChange.estimate),
    };
}
