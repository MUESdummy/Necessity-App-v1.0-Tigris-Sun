'use client';
import { useState } from 'react';
import { Download, FileDown, History } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FIELDS, accuracy, rangeLabel, meccaTime, type PredictionRecord } from '@/lib/core/predictions';
export function PreviousPredictions({ records, open, loadError }: {
    records: PredictionRecord[];
    open: (r: PredictionRecord) => void;
    loadError: string;
}) {
    const [through, setThrough] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
    async function download(format: 'json' | 'pdf', id?: string) { setBusy(true); setError(''); try {
        const { downloadPredictions } = await import('@/lib/client/export-pdf');
        await downloadPredictions(format, id, id ? undefined : through);
    }
    catch (e) {
        setError((e as Error).message);
    }
    finally {
        setBusy(false);
    } }
    const visible = records.filter(r => !through || r.created_at <= Date.parse(through + 'T23:59:59.999+03:00'));
    return <section><div className="page-title"><span className="eyebrow">YOUR RECORD</span><h1>Previous predictions</h1><p>A clear ledger of questions, timestamps and measured outcomes.</p></div>
 <div className="export-toolbar"><label>Asked on or before<Input type="date" aria-label="Export through date in Mecca time" value={through} onChange={e => setThrough(e.target.value)}/></label><div><Button variant="outline" disabled={busy || !visible.length} onClick={() => download('json')}><Download />Data</Button><Button disabled={busy || !visible.length} onClick={() => download('pdf')}><FileDown />{busy ? 'Preparing…' : 'Download PDF'}</Button></div></div>
 <p className="muted-note">Mecca time · UTC+03:00. The date filter applies to when each question was asked.</p>
 {(error || loadError) && <p className="error" role="alert">{error || loadError}</p>}
 {visible.length ? <div className="prediction-list">{visible.map(r => { const score = accuracy(r); return <article key={r.id} className="prediction-card"><div className="section-label"><span>{FIELDS[r.category] || r.instrument} · {r.days} days</span><span className="status-pill">{r.status.replaceAll('_', ' ')}</span></div><button className="record-question" onClick={() => open(r)}>{r.question}</button><dl><div><dt>Question asked</dt><dd>{meccaTime(r.created_at)}</dd></div><div><dt>Prediction issued</dt><dd>{meccaTime(r.issued_at)}</dd></div><div><dt>Maturity</dt><dd>{meccaTime(r.matures_at)}</dd></div><div><dt>Outcome observed</dt><dd>{meccaTime(r.observed_at)}</dd></div><div><dt>Forecast range</dt><dd>{rangeLabel(r)}</dd></div><div><dt>Measured accuracy</dt><dd className={score.below ? 'below-accuracy' : ''}>{score.label}{score.exactFraction && <small className="exact-score">Exact: {score.exactFraction}</small>}</dd></div></dl><div className="record-actions"><button onClick={() => download('json', r.id)} disabled={busy}><Download size={14}/>Data</button><button onClick={() => download('pdf', r.id)} disabled={busy}><FileDown size={14}/>Save PDF</button></div></article>; })}</div> : <div className="empty-state"><History /><h2>{through ? 'No predictions in this period.' : 'Your first prediction starts here.'}</h2><p>Saved questions appear here immediately. Accuracy is shown only after an issued prediction has a verified outcome.</p></div>}
 <p className="muted-note">A forecast range describes uncertainty before the outcome. Measured accuracy describes the result afterward. They are never interchangeable.</p></section>;
}
