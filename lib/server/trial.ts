import { db } from './db';
import { cacheRead, fetchJSON } from './feeds';
import { sha256, type Candle } from '../core/analysis';
import { calculateTrial, DAY, TRIAL_DAYS, TRIAL_MODEL, type TrialAsset, type TrialForecast } from '../core/trial';
import { HttpError } from './http';
import { dailyPrices, krakenRows } from '../core/market-data';
export const TRIAL_COOKIE = 'necessity-trial';
const LIFETIME = 90 * DAY;
export type TrialRow = { token_hash: string; payload: string | null; lease_until: number; user_id: string | null; expires_at: number };
export async function session(request: Request, create: boolean) {
    const value = request.headers.get('cookie')?.split(';').map(s => s.trim()).find(s => s.startsWith(TRIAL_COOKIE + '='))?.slice(TRIAL_COOKIE.length + 1);
    let token = value && /^[a-f0-9]{64}$/.test(value) ? value : null;
    let hash = token ? await sha256(token) : '';
    let row = hash ? await db().prepare('SELECT token_hash,payload,lease_until,user_id,expires_at FROM guest_trials WHERE token_hash=? AND expires_at>?').bind(hash, Date.now()).first<TrialRow>() : null;
    let cookie: string | null = null;
    if (!row && create) {
        token = Array.from(crypto.getRandomValues(new Uint8Array(32)), v => v.toString(16).padStart(2, '0')).join('');
        hash = await sha256(token);
        const now = Date.now();
        await db().prepare('INSERT INTO guest_trials(token_hash,created_at,expires_at) VALUES (?,?,?)').bind(hash, now, now + LIFETIME).run();
        row = { token_hash: hash, payload: null, lease_until: 0, user_id: null, expires_at: now + LIFETIME };
        cookie = `${TRIAL_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${LIFETIME / 1000}${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`;
    }
    if (!row) throw new HttpError(409, 'Your trial session has expired. Reload the page to start again.');
    return { row, cookie };
}
export async function computeForecast(instrument: TrialAsset): Promise<TrialForecast> {
    const end = Math.floor(Date.now() / DAY) * DAY;
    const pair = instrument === 'BTC' ? 'XXBTZUSD' : 'XETHZUSD';
    const sources = [
        { name: 'coinbase' as const, historyUrl: `https://api.exchange.coinbase.com/products/${instrument}-USD/candles?granularity=86400`, quoteUrl: `https://api.exchange.coinbase.com/products/${instrument}-USD/ticker` },
        { name: 'kraken' as const, historyUrl: `https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=1440`, quoteUrl: `https://api.kraken.com/0/public/Trades?pair=${pair}&count=1` },
    ];
    let selected: { history: Candle[]; price: number; quoteAt: number; source: string; historyUrl: string } | null = null;
    for (const source of sources) {
        try {
            const [history, quote] = await Promise.all([
                cacheRead('trial-history-v3:' + source.name + ':' + instrument + ':' + end, 3600000, async () => {
                    const data = await fetchJSON(source.historyUrl);
                    return dailyPrices(source.name === 'coinbase' ? data : krakenRows(data, pair), Date.now());
                }),
                fetchJSON(source.quoteUrl),
            ]);
            if (!history) throw new Error('Daily history is unavailable');
            const trade = source.name === 'kraken' ? krakenRows(quote, pair).at(-1) : null;
            const price = Number(trade ? trade[0] : quote.price);
            const quoteAt = trade ? Number(trade[2]) * 1000 : Date.parse(quote.time || '');
            if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(quoteAt) || Date.now() - quoteAt > 120000 || quoteAt > Date.now() + 30000) throw new Error('A fresh quote is unavailable');
            if ((history as Candle[]).length < 180) throw new Error('Insufficient daily history');
            // Validate even cached histories. Never join one venue's history to another venue's quote.
            dailyPrices((history as Candle[]).map(r => [r.at / 1000,0,0,0,r.close]), Date.now());
            selected = { history: history as Candle[], price, quoteAt, source: source.quoteUrl, historyUrl: source.historyUrl };
            break;
        } catch (e) {
            console.warn('Trial data unavailable', source.name, e instanceof Error ? e.message.slice(0,160) : 'Unknown source error');
        }
    }
    if (!selected) throw new HttpError(503, 'The market data needed for a forecast is unavailable. No result was invented and your copper is still available. Please try again shortly.');
    const {history, price, quoteAt, source, historyUrl} = selected;
    const now = Date.now(), seed = Number.parseInt((await sha256({ model: TRIAL_MODEL, instrument, history })).slice(0, 8), 16);
    let calculated;
    try { calculated = calculateTrial(history, price, quoteAt, now, seed); }
    catch (e) { throw new HttpError(503, (e as Error).message + ' No copper was used.'); }
    const result: Omit<TrialForecast, 'evidenceHash'> = { id: crypto.randomUUID(), model: TRIAL_MODEL, instrument, days: TRIAL_DAYS, issuedAt: now, maturesAt: now + TRIAL_DAYS * DAY, referencePrice: price, referenceAt: quoteAt, source, historyUrl, candles: history as Candle[], ...calculated };
    return { ...result, evidenceHash: await sha256(result) };
}
