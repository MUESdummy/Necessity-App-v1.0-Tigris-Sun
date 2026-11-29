import { ETF_LISTINGS, LISTED_MARKETS, MARKETS, VERIFIED_MARKETS, isListedMarket, listing, marketField, type Market, type MarketOption } from './forecast-markets.ts';
import {checkedUSListings,isCheckedUSListing} from './nasdaq-close-check.ts';
import { publishedTurnover } from './option-accuracy.ts';

export type CatalogMarket = MarketOption & {
    group: ReturnType<typeof marketField>;
    turnoverCheck?: ReturnType<typeof publishedTurnover>;
};

/** Every instrument accepted by the trial. ETF turnover is optional enrichment. */
export function marketCatalog(ranked: MarketOption[] = []): CatalogMarket[] {
    const etfTurnover = new Map<Market, MarketOption>();
    for (const row of ranked) {
        if (!row || !Object.hasOwn(ETF_LISTINGS, row.symbol) || !Number.isFinite(row.medianDailyTurnoverUsd) ||
            !(row.medianDailyTurnoverUsd! > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(row.turnoverThrough ?? '')) continue;
        etfTurnover.set(row.symbol, row);
    }
    const exchangeNames={PCX:'NYSE Arca',NGM:'Nasdaq Global Market',NYQ:'New York Stock Exchange'};
    const listed = (Object.keys(LISTED_MARKETS) as (keyof typeof LISTED_MARKETS)[]).map(symbol => {
        const {venue, currency} = listing(symbol);
        const listingVenue=isCheckedUSListing(symbol)?exchangeNames[checkedUSListings[symbol].exchange]:venue;
        const row = etfTurnover.get(symbol);
        return {symbol, name: MARKETS[symbol], group: marketField(symbol), listingVenue, currency,
            ...(row && {medianDailyTurnoverUsd: row.medianDailyTurnoverUsd, turnoverThrough: row.turnoverThrough, fxAsOf: row.fxAsOf})};
    });
    const etfs = listed.filter(row => row.group === 'etfs').sort((a,b) =>
        (b.medianDailyTurnoverUsd ?? 0) - (a.medianDailyTurnoverUsd ?? 0) || a.name.localeCompare(b.name, 'en'));
    const crypto = [...VERIFIED_MARKETS].filter(symbol => !isListedMarket(symbol)).map(symbol => ({
        symbol, name: MARKETS[symbol], group: marketField(symbol), turnoverCheck: publishedTurnover(symbol),
    }));
    return [...etfs, ...listed.filter(row => row.group === 'equities'), ...crypto];
}
