import { scenarios, validateCandles, type Candle, type Scenario } from './analysis.ts';
export const TRIAL_MODEL = 'price-block-bootstrap-v1';
export const DAY = 86400000;
export const TRIAL_DAYS = 12;
export const ASSETS = { BTC: 'Bitcoin', ETH: 'Ethereum' } as const;
export type TrialAsset = keyof typeof ASSETS;
export function trialAsset(value: unknown): TrialAsset {
    if (value !== 'BTC' && value !== 'ETH') throw new Error('Choose Bitcoin or Ethereum. Other targets are not supported by this trial.');
    return value;
}
export type Hindcast = { at: number; resolvesAt: number; forecast: number; baseline: number; actual: number; lower: number; upper: number };
export type TrialForecast = {
    id: string; model: typeof TRIAL_MODEL; instrument: TrialAsset; days: 12;
    issuedAt: number; maturesAt: number; referencePrice: number; referenceAt: number;
    estimate: number; lower: number; upper: number; changePercent: number;
    source: string; historyUrl: string; candles: Candle[]; trainingDays: number;
    seed: number; paths: number; scenarios: Scenario[];
    backtest: { cases: Hindcast[]; modelErrorPercent: number; baselineErrorPercent: number; toleranceHits: number; intervalHits: number };
    evidenceHash: string;
};
/** Fixed 90-close fitting window. Historical forecasts never see their outcomes. */
export function calculateTrial(candles: Candle[], price: number, quoteAt: number, now: number, seed: number) {
    const rows = validateCandles(candles, now);
    if (rows.length < 180) throw new Error('At least 180 complete daily prices are required.');
    if (!Number.isFinite(quoteAt) || quoteAt > now + 30000 || now - quoteAt > 120000) throw new Error('A fresh reference quote is required.');
    const training = rows.slice(-90);
    const runs = scenarios(training, price, TRIAL_DAYS, 4, seed, now, 2048);
    const point = runs[0];
    const cases: Hindcast[] = [];
    // Twelve-day spacing avoids overlapping outcome windows, but does not prove independence.
    for (let i = 89; i + TRIAL_DAYS < rows.length; i += TRIAL_DAYS) {
        const history = rows.slice(i - 89, i + 1), time = rows[i].at + DAY;
        const fit = scenarios(history, rows[i].close, TRIAL_DAYS, 4, 1729 + i, time, 2048)[0];
        cases.push({ at: time, resolvesAt: rows[i + TRIAL_DAYS].at + DAY, forecast: fit.median, baseline: rows[i].close, actual: rows[i + TRIAL_DAYS].close, lower: fit.lower, upper: fit.upper });
    }
    const averageError = (key: 'forecast' | 'baseline') => 100 * cases.reduce((sum, r) => sum + Math.abs(r.actual - r[key]) / r.actual, 0) / cases.length;
    return { estimate: point.median, lower: point.lower, upper: point.upper, changePercent: 100 * (point.median / price - 1), trainingDays: training.length, seed, paths: 2048, scenarios: runs,
        backtest: { cases, modelErrorPercent: averageError('forecast'), baselineErrorPercent: averageError('baseline'), toleranceHits: cases.filter(r => Math.abs(r.actual - r.forecast) <= .12 * r.forecast).length, intervalHits: cases.filter(r => r.actual >= r.lower && r.actual <= r.upper).length } };
}
