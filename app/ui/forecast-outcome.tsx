'use client';
import { useEffect, useState } from 'react';
import { closeLabel } from './market-interests';
import { Button } from '@/components/ui/button';
import type { EntForecast } from '@/lib/core/ent-forecast';
import { type ClosingPrice, outcomeScores, outcomeVenue } from '@/lib/core/forecast-outcome';
import { listingCurrency, marketPrice } from '@/lib/core/forecast-markets';

export function ForecastOutcome({ forecast }: { forecast: EntForecast }) {
    return <OutcomeCheck key={forecast.id} forecast={forecast}/>;
}

function OutcomeCheck({ forecast }: { forecast: EntForecast }) {
    const venue = outcomeVenue(forecast);
    const { instrument, maturesAt, days } = forecast;
    const [ready, setReady] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState<ClosingPrice | null>(null);

    useEffect(() => {
        const remaining = maturesAt - Date.now();
        if (remaining <= 0) { setReady(true); return; }
        const timer = window.setTimeout(() => setReady(true), remaining + 100);
        return () => window.clearTimeout(timer);
    }, [maturesAt]);
    useEffect(() => {
        if (!ready || !venue) return;
        const controller = new AbortController();
        const query = new URLSearchParams({instrument, venue, closesAt:String(maturesAt), days:String(days??12)});
        async function check() {
            try {
                const response = await fetch('/api/trial/closing-price?' + query, {signal:controller.signal, cache:'no-store'});
                if (!response.ok) throw new Error('Price request unavailable');
                const data: ClosingPrice = await response.json();
                if (data.status === 'observed' && (data.instrument !== instrument || data.venue !== venue || data.closesAt !== maturesAt ||
                    !Number.isFinite(data.close) || data.close <= 0)) throw new Error('Mismatched outcome');
                if (!controller.signal.aborted) setResult(data);
            } catch {
                if (!controller.signal.aborted) setResult({status:'unavailable',message:'The exchange check is temporarily unavailable.'});
            }
        }
        void check();
        return () => controller.abort();
    }, [ready, venue, instrument, maturesAt, days, attempt]);

    const observed = result?.status === 'observed' ? result : null;
    const scores = observed ? outcomeScores(forecast, observed.close) : null;
    return <section className="backtest-summary" aria-label="Observed forecast outcome">
        <h3>Observed outcome</h3>
        {!venue ? <p>The original daily price source could not be identified. This forecast remains unscored.</p> :
         !ready ? <p>Pending the {instrument}/{listingCurrency(instrument)} daily close on {venue} at {closeLabel(instrument,maturesAt)}.</p> :
         observed && scores ? <>
            <p>{venue} closed at <strong>{marketPrice(instrument,observed.close)}</strong> for the original target. <a href={observed.sourceUrl} target="_blank" rel="noopener noreferrer">Exchange candle</a></p>
            <p>Forecast range: <strong>{scores.inRange ? 'hit' : 'miss'}</strong>. Within ±12% of the original point estimate: <strong>{scores.inTolerance ? 'yes' : 'no'}</strong>.</p>
            <p>Absolute error as a percentage of the observed close: ENT <strong>{scores.entError.toFixed(2)}%</strong>, same inputs without ENT <strong>{scores.standardError.toFixed(2)}%</strong>, and unchanged price <strong>{scores.noChangeError.toFixed(2)}%</strong>.</p>
         </> : result && result.status !== 'observed' ? <>
            <p role="status">{result.message}</p>
            <Button variant="outline" onClick={() => { setResult(null); setAttempt(previous => previous + 1); }}>Check again</Button>
         </> : <p role="status">Checking the original exchange’s completed daily candle…</p>}
    </section>;
}
