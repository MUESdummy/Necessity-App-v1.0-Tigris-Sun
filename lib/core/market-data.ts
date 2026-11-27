import { validateCandles, type Candle } from './analysis.ts';
export function dailyPrices(rows: unknown, now: number): Candle[] {
    if (!Array.isArray(rows) || rows.some(r => !Array.isArray(r) || r.length < 5)) throw new Error('Invalid daily history response.');
    const end = Math.floor(now / 86400000) * 86400000;
    // Both providers label daily buckets by their opening Unix time. Column 4 is close.
    const parsed = rows.map(r => ({ at: Number(r[0]) * 1000, close: Number(r[4]) }));
    if (parsed.some(r => !Number.isFinite(r.at) || !Number.isFinite(r.close) || r.close <= 0)) throw new Error('Invalid daily history values.');
    return validateCandles(parsed
        .filter(r => r.at < end).sort((a,b) => a.at-b.at).slice(-288), now);
}
export function krakenRows(data: any, pair: 'XXBTZUSD' | 'XETHZUSD'): unknown[][] {
    if (!Array.isArray(data?.error) || data.error.length || !Array.isArray(data?.result?.[pair])) throw new Error('Invalid Kraken market response.');
    return data.result[pair];
}
