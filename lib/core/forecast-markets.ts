/** Curated launch universe; live Kraken product status and history are checked on the server. */
const ETF_MARKETS = {
    SPY: 'SPDR S&P 500 ETF Trust', QQQ: 'Invesco QQQ Trust', IWM: 'iShares Russell 2000 ETF',
    GLD: 'SPDR Gold Shares', XLE: 'Energy Select Sector SPDR Fund', TLT: 'iShares 20+ Year Treasury Bond ETF',
} as const;
const US_EQUITIES = { AAPL: 'Apple', MSFT: 'Microsoft', NVDA: 'NVIDIA' } as const;
export const US_MARKETS = { ...ETF_MARKETS, ...US_EQUITIES } as const;
export type USMarket = keyof typeof US_MARKETS;
export function isUSMarket(symbol: unknown): symbol is USMarket {
    return typeof symbol === 'string' && Object.hasOwn(US_MARKETS, symbol);
}
export function marketField(symbol: Market): 'etfs'|'equities'|'crypto' {
    return Object.hasOwn(ETF_MARKETS,symbol) ? 'etfs' : isUSMarket(symbol) ? 'equities' : 'crypto';
}
export const MARKETS = {
    ...US_MARKETS,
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
export type MarketOption = { symbol: Market; name: string };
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
