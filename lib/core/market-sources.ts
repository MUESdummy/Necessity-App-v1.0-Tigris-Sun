import { ATTENTION, FRED_LENSES, GEOPOLITICS, EU_SURVEY, ONCHAIN, STABLES, dateUTC, type Lens, type Point } from './forecast-evidence.ts';
import { isListedMarket, MARKETS, type Market } from './forecast-markets.ts';

export type MarketLens = Lens & { activityAsset?: string; attentionArticle?: string };

// Native chains with a public daily TxCnt series in Coin Metrics' community catalog.
// For tokens there is no implicit substitution of their host chain's transactions.
const nativeActivity = new Set<Market>([
    'ADA', 'ALGO', 'BCH', 'BTC', 'DASH', 'DOGE', 'ETC', 'ETH', 'ICP', 'LTC', 'XLM', 'XRP', 'ZEC',
]);
const articles: Partial<Record<Market, string>> = {
    ADA: 'Cardano_(blockchain_platform)', ALGO: 'Algorand', AVAX: 'Avalanche_(blockchain_platform)',
    BCH: 'Bitcoin_Cash', BTC: 'Bitcoin', DASH: 'Dash_(cryptocurrency)', DOGE: 'Dogecoin',
    DOT: 'Polkadot_(blockchain_platform)', ETC: 'Ethereum_Classic', ETH: 'Ethereum', FIL: 'Filecoin',
    LTC: 'Litecoin', MANA: 'Decentraland', SHIB: 'Shiba_Inu_(cryptocurrency)', SOL: 'Solana_(blockchain_platform)',
    UNI: 'Uniswap', XLM: 'Stellar_(payment_network)', XRP: 'XRP_Ledger', XTZ: 'Tezos', ZEC: 'Zcash',
};

export function marketLenses(symbol: Market): readonly MarketLens[] {
    if (isListedMarket(symbol)) return [...FRED_LENSES, GEOPOLITICS, EU_SURVEY];
    const hasNative = nativeActivity.has(symbol);
    const network = hasNative ? symbol : 'BTC';
    const article = articles[symbol];
    const activity: MarketLens = {
        ...ONCHAIN, id: hasNative ? symbol.toLowerCase()+'-transactions' : 'btc-market-transactions',
        activityAsset: network.toLowerCase(), provider: hasNative ? 'Coin Metrics Community ('+network+')' : 'Coin Metrics Community (BTC market proxy)',
        interpretation: hasNative
            ? MARKETS[symbol]+' network transaction count measures recorded network activity. It includes automated activity and transfers unrelated to purchases.'
            : 'Bitcoin transactions serve as a broad crypto-market indicator. This series does not measure transactions in the selected asset.',
    };
    const attention: MarketLens = {
        ...ATTENTION, id: article ? symbol.toLowerCase()+'-attention' : 'btc-market-attention',
        attentionArticle: article ?? 'Bitcoin', provider: article ? 'Wikimedia Pageviews ('+article.replaceAll('_',' ')+')' : 'Wikimedia Pageviews (Bitcoin market proxy)',
        interpretation: article
            ? 'Views of the English Wikipedia article '+article.replaceAll('_',' ')+' proxy attention to that topic. Both favorable and unfavorable attention can raise views.'
            : 'Views of the English Bitcoin article serve as a broad crypto-market indicator. They do not measure attention to the selected asset.',
    };
    return [...FRED_LENSES, GEOPOLITICS, EU_SURVEY, activity, STABLES, attention];
}

function isCount(value: unknown) {
    return (typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value)))
        && Number.isSafeInteger(Number(value)) && Number(value) >= 0;
}

export function transactionPoints(raw: unknown, asset: string): Point[] {
    const response = raw as { data?: { asset?: unknown; time?: unknown; TxCnt?: unknown }[] } | null;
    if (!Array.isArray(response?.data)) throw new Error('Invalid network data response');
    const points: Point[] = [];
    for (const row of response.data) {
        if (row?.asset !== asset || typeof row.time !== 'string' || !/^\d{4}-\d{2}-\d{2}T00:00:00(?:\.0+)?Z$/.test(row.time))
            throw new Error('Network data identity or daily bucket does not match the request');
        if (row.TxCnt === null || row.TxCnt === undefined) continue;
        const at = dateUTC(row.time.slice(0,10));
        if (!Number.isFinite(at) || !isCount(row.TxCnt)) throw new Error('Invalid network transaction count or date');
        points.push({ at, value: Number(row.TxCnt) });
    }
    return points;
}

export function attentionPoints(raw: unknown, article: string): Point[] {
    const response = raw as { items?: { project?: unknown; article?: unknown; granularity?: unknown; timestamp?: unknown; agent?: unknown; access?: unknown; views?: unknown }[] } | null;
    if (!Array.isArray(response?.items)) throw new Error('Invalid pageview history');
    return response.items.map(row => {
        if (row?.project !== 'en.wikipedia' || row.article !== article || row.granularity !== 'daily' || row.agent !== 'user' || row.access !== 'all-access'
            || typeof row.timestamp !== 'string' || !/^\d{8}00$/.test(row.timestamp))
            throw new Error('Pageview identity or daily bucket does not match the request');
        const at = dateUTC(row.timestamp.replace(/^(\d{4})(\d{2})(\d{2})00$/, '$1-$2-$3'));
        if (!Number.isFinite(at) || !isCount(row.views)) throw new Error('Invalid pageview count or date');
        return { at, value: Number(row.views) };
    });
}
