'use client';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { MARKETS, listingCurrency, type Market, type MarketOption } from '@/lib/core/forecast-markets';
import type { computeMarketCheck } from '@/lib/server/ent-trial';
import { api } from './settings';
import { HORIZON } from '@/lib/core/market-horizon';
import { horizonLabel } from './market-interests';

type HistoricalCheck = Awaited<ReturnType<typeof computeMarketCheck>>;
const models = [
    ['ent', 'ENT market model'],
    ['standard', 'Same inputs, without ENT'],
    ['noChange', 'Unchanged price'],
] as const;
const utcDate = (time: number) => new Date(time).toISOString().slice(0, 10);

export function MarketCheck({ markets, marketError, reloadMarkets, forecastRunning }: {
    markets: MarketOption[] | null;
    marketError: string;
    reloadMarkets: () => void;
    forecastRunning: boolean;
}) {
    const [asset, setAsset] = useState<Market | ''>('');
    const [result, setResult] = useState<HistoricalCheck | null>(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const inFlight = useRef(false);

    async function check() {
        if (!asset || inFlight.current || forecastRunning) return;
        inFlight.current = true;
        setBusy(true);
        setError('');
        setResult(null);
        try {
            const data: HistoricalCheck = await api('/api/trial/history-check', { instrument: asset });
            if (data.instrument !== asset) throw new Error('The returned market differs from your selection. Please retry.');
            setResult(data);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'The historical check could not be completed.');
        } finally {
            inFlight.current = false;
            setBusy(false);
        }
    }

    return <details className="research-detail">
        <summary>Check historical performance by market</summary>
        <p className="muted-note my-3">Compare three models over the same forecast period. For exchange listings this is {HORIZON} trading sessions. For crypto it is {HORIZON} calendar days. This check uses no copper and issues no new forecast.</p>
        <label className="market-label" htmlFor="history-market">Market to evaluate</label>
        <select className="market-selector" id="history-market" value={asset}
            disabled={busy || !markets?.length} onChange={event => {
                setAsset(event.target.value as Market | '');
                setResult(null);
                setError('');
            }}>
            <option value="">{markets?.length ? 'Select a market' : marketError ? 'Market list unavailable' : 'Loading markets…'}</option>
            {markets?.map(m => <option key={m.symbol} value={m.symbol}>{m.name} · {m.symbol}/{listingCurrency(m.symbol)}</option>)}
        </select>
        {marketError && <><p className="error" role="alert">{marketError}</p><Button variant="outline" onClick={reloadMarkets}>Reload markets</Button></>}
        <div className="result-actions"><Button variant="outline" onClick={check} disabled={!asset || !markets?.length || busy || forecastRunning}>
            {busy ? 'Checking historical evidence…' : 'Run historical check'}
        </Button></div>
        {error && <p role="alert" className="error">Historical check unavailable for {asset}. {error}</p>}
        {result && <section aria-live="polite" className="mt-5">
            <h3>{MARKETS[result.instrument]} · historical results</h3>
            <p className="muted-note">{result.historyProvider} · {result.domains} evidence domains · {result.backtest.ent.count} completed periods of {horizonLabel(result.instrument)} from {utcDate(result.holdoutFrom)} to {utcDate(result.referenceAt)} UTC.</p>
            <div className="method-table-wrap"><table>
                <caption>Lower price error and interval loss indicate better historical forecasts.</caption>
                <thead><tr><th scope="col">Model</th><th scope="col">Mean absolute percentage error</th><th scope="col">80% range hits</th><th scope="col">Interval loss</th></tr></thead>
                <tbody>{models.map(([key, label]) => {
                    const score = result.backtest[key];
                    return <tr key={key}><th scope="row">{label}</th><td>{score.mape.toFixed(2)}%</td><td>{score.rangeHits} / {score.count}</td><td>{score.intervalLoss.toFixed(3)}</td></tr>;
                })}</tbody>
            </table></div>
            <p className="muted-note">The models share the same evaluation dates. Historical inputs may include later revisions. Future accuracy is unknown.</p>
        </section>}
    </details>;
}
