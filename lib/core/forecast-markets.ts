/** Curated launch universe; live Kraken product status and history are checked on the server. */
const ETF_MARKETS = {
    SPY: 'SPDR S&P 500 ETF Trust', QQQ: 'Invesco QQQ Trust', IWM: 'iShares Russell 2000 ETF',
    XLP: 'State Street Consumer Staples Select Sector SPDR ETF', XLV: 'State Street Health Care Select Sector SPDR ETF',
    IEF: 'iShares 7-10 Year Treasury Bond ETF', GLD: 'SPDR Gold Shares', XLE: 'Energy Select Sector SPDR Fund', TLT: 'iShares 20+ Year Treasury Bond ETF',
} as const;
const US_EQUITIES = { AAPL: 'Apple', MSFT: 'Microsoft', NVDA: 'NVIDIA', JPM: 'JPMorgan Chase & Co.' } as const;
const INTERNATIONAL_ETFS = {
    'CSPX.L':'iShares Core S&P 500 UCITS ETF', 'EIMI.L':'iShares Core MSCI Emerging Markets IMI UCITS ETF',
    '2800.HK':'Tracker Fund of Hong Kong', '2828.HK':'Hang Seng China Enterprises Index ETF',
    '1306.T':'NEXT FUNDS TOPIX ETF', 'XIU.TO':'iShares S&P/TSX 60 Index ETF',
    'IOZ.AX':'iShares Core S&P/ASX 200 ETF',
} as const;
export const ETF_LISTINGS = {...ETF_MARKETS,...INTERNATIONAL_ETFS};
export const US_MARKETS = { ...ETF_MARKETS, ...US_EQUITIES } as const;
export const LISTED_MARKETS = {...US_MARKETS,...INTERNATIONAL_ETFS};
export type ListedMarket = keyof typeof LISTED_MARKETS;
const venues = {
    US:{venue:'United States',calendar:'US',zone:'America/New_York',currency:'USD'},
    L:{venue:'London',calendar:'XLON',zone:'Europe/London',currency:'USD'},
    HK:{venue:'Hong Kong',calendar:'XHKG',zone:'Asia/Hong_Kong',currency:'HKD'},
    T:{venue:'Tokyo',calendar:'XTKS',zone:'Asia/Tokyo',currency:'JPY'},
    TO:{venue:'Toronto',calendar:'XTSE',zone:'America/Toronto',currency:'CAD'},
    AX:{venue:'Sydney',calendar:'XASX',zone:'Australia/Sydney',currency:'AUD'},
} as const;
export function isListedMarket(symbol:unknown):symbol is ListedMarket {
    return typeof symbol==='string'&&Object.hasOwn(LISTED_MARKETS,symbol);
}
export function listing(symbol:ListedMarket){
    return venues[(symbol.split('.')[1]??'US') as keyof typeof venues];
}
export const listingCurrency=(symbol:Market)=>isListedMarket(symbol)?listing(symbol).currency:'USD';
export function marketPrice(symbol:Market,value:number){
    const currency=listingCurrency(symbol);
    return new Intl.NumberFormat('en-US',{style:'currency',currency,currencyDisplay:currency==='USD'?'symbol':'code',
        ...(value>=1?{maximumFractionDigits:2}:{maximumSignificantDigits:5})}).format(value);
}
export type USMarket = keyof typeof US_MARKETS;
export function isUSMarket(symbol: unknown): symbol is USMarket {
    return typeof symbol === 'string' && Object.hasOwn(US_MARKETS, symbol);
}
export function marketField(symbol: Market): 'etfs'|'equities'|'crypto' {
    return Object.hasOwn(ETF_LISTINGS,symbol) ? 'etfs' : isUSMarket(symbol) ? 'equities' : 'crypto';
}
export const MARKETS = {
    ...LISTED_MARKETS,
    BTC: 'Bitcoin', ETH: 'Ethereum', SOL: 'Solana', XRP: 'XRP', DOGE: 'Dogecoin', ADA: 'Cardano',
    AVAX: 'Avalanche', LINK: 'Chainlink', BCH: 'Bitcoin Cash', LTC: 'Litecoin', DOT: 'Polkadot',
    UNI: 'Uniswap', XLM: 'Stellar', ATOM: 'Cosmos', ETC: 'Ethereum Classic', HBAR: 'Hedera',
    ICP: 'Internet Computer', NEAR: 'NEAR Protocol', AAVE: 'Aave', ALGO: 'Algorand', FIL: 'Filecoin',
    XTZ: 'Tezos', SUI: 'Sui', OP: 'Optimism', ARB: 'Arbitrum', GRT: 'The Graph', MANA: 'Decentraland',
    SAND: 'The Sandbox', AXS: 'Axie Infinity', CRV: 'Curve DAO', SNX: 'Synthetix', COMP: 'Compound',
    BAT: 'Basic Attention Token', ZRX: '0x Protocol', ENS: 'Ethereum Name Service', QNT: 'Quant',
    LDO: 'Lido DAO', STX: 'Stacks', CHZ: 'Chiliz', IMX: 'Immutable', LRC: 'Loopring', SHIB: 'Shiba Inu',
    APE: 'ApeCoin', BLUR: 'Blur', YFI: 'yearn.finance', DASH: 'Dash', ZEC: 'Zcash', EOS: 'EOS',
    GMT: 'STEPN', MASK: 'Mask Network',  AUDIO: 'Audius', IOTX: 'IoTeX', BNT: 'Bancor',
    BAL: 'Balancer', COTI: 'COTI', NMR: 'Numeraire', API3: 'API3', ANKR: 'Ankr', UMA: 'UMA',
    SKL: 'SKALE', ZEN: 'Horizen', ROSE: 'Oasis', CELO: 'Celo', CVX: 'Convex Finance',
} as const;
export type Market = keyof typeof MARKETS;
export type MarketOption = { symbol: Market; name: string; listingVenue?:string; currency?:string; medianDailyTurnoverUsd?:number; turnoverThrough?:string; fxAsOf?:string };
export function isMarket(value: unknown): value is Market {
    return typeof value === 'string' && Object.hasOwn(MARKETS, value);
}
export const MARKET_VENUE = 'Kraken';
export const EXCHANGE = 'https://api.kraken.com/0/public';

/** Markets whose hosted guest trial completed using real providers on 17 November 2026.
 * Technical eligibility only; results were retained even when the model lost to its benchmarks.
 */
export const VERIFIED_MARKETS: ReadonlySet<Market> = new Set<Market>([
    'BTC', 'ETH', 'SOL', 'DOGE', 'ADA', 'AVAX', 'LINK', 'BCH', 'LTC',
    'DOT', 'UNI', 'XLM', 'ATOM', 'ETC', 'ICP', 'NEAR', 'AAVE', 'ALGO',
    'FIL', 'XTZ', 'SUI', 'OP', 'ARB', 'GRT', 'MANA', 'SAND', 'AXS',
    'CRV', 'SNX', 'COMP', 'BAT', 'ZRX', 'ENS', 'QNT', 'LDO', 'STX',
    'CHZ', 'IMX', 'LRC', 'SHIB', 'APE', 'BLUR', 'YFI', 'DASH', 'ZEC',
    'GMT', 'MASK', 'AUDIO', 'BAL', 'COTI', 'NMR', 'API3', 'ANKR', 'UMA',
    'CVX',
]);
