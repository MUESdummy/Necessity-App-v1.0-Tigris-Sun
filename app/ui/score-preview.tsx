'use client';
import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { accuracy } from '@/lib/core/predictions';
import { PRICE_SCORE_METRIC, RETURN_THRESHOLDS } from '@/lib/core/token-policy';

export function ScorePreview() {
    const [forecast, setForecast] = useState('100'), [actual, setActual] = useState('112');
    const score = accuracy({ point_estimate: forecast, observed_value: actual, metric: PRICE_SCORE_METRIC, status: 'resolved', observed_at: 0 });
    const fraction = score.exactFraction?.slice(0, -1).split('/').map(BigInt);
    return <section className="score-preview" aria-labelledby="score-preview-title">
        <h2 id="score-preview-title">Try the ±12% rule</h2>
        <p>Use example prices to see the proposed result. No prediction is issued and no credit moves.</p>
        <div className="score-inputs">
            <label>Forecast price F<Input inputMode="decimal" aria-label="Example forecast price" value={forecast} maxLength={100} onChange={e => setForecast(e.target.value)} /></label>
            <label>Observed price A<Input inputMode="decimal" aria-label="Example observed price" value={actual} maxLength={100} onChange={e => setActual(e.target.value)} /></label>
        </div>
        <div className="score-output" aria-live="polite">{fraction ? <>
            <strong className={score.below ? 'below-accuracy' : ''}>{score.label} price closeness</strong>
            <span>Exact: {score.exactFraction}</span>
            <div className="score-tiers">{Object.entries(RETURN_THRESHOLDS).map(([metal, threshold]) => <div key={metal}><span>{metal} · {threshold}%</span><strong>{fraction[0] >= BigInt(threshold) * fraction[1] ? 'To reserve' : 'Full return'}</strong></div>)}</div>
        </> : <p>Enter two positive prices to calculate the score.</p>}</div>
        <p className="muted-note">Score = 100 × max(0, 1 − |A − F| / F). For F = 100, gold accepts 88–112 inclusive. Try 112.01 to cross its return boundary. This is a price score, not a success probability.</p>
    </section>;
}
