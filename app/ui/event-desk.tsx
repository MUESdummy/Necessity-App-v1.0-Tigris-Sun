'use client';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { eventTargets, type EventDomain, type EventResult, type EventTarget } from '@/lib/core/event-count';
import { eventExplanation } from '@/lib/core/result-explanation';
import { getOptionAccuracy } from '@/lib/core/option-accuracy';
import { ResultExplanation } from './result-explanation';

export function EventDesk({domain}:{domain:EventDomain}) {
    return <EventForm key={domain} domain={domain}/>;
}

function EventForm({domain}:{domain:EventDomain}) {
    const targets = (Object.keys(eventTargets) as EventTarget[]).filter(key => eventTargets[key].domain === domain);
    const [target,setTarget] = useState<EventTarget|''>('');
    const [result,setResult] = useState<EventResult|null>(null);
    const [error,setError] = useState('');
    const [busy,setBusy] = useState(false);
    const controller = useRef<AbortController|null>(null);
    useEffect(() => () => controller.current?.abort(), []);
    const definition = result && eventTargets[result.target];
    async function run() {
        if (!target) return;
        controller.current?.abort();
        const current = new AbortController();
        controller.current = current;
        setBusy(true);
        setResult(null);
        setError('');
        try {
            const response = await fetch('/api/events?target='+encodeURIComponent(target),{signal:current.signal,cache:'no-store'});
            if (!response.ok) {
                const payload = await response.json() as {error?:string};
                throw new Error(payload.error || 'The source is unavailable.');
            }
            const payload = await response.json() as EventResult;
            if (payload.target !== target || !Number.isFinite(payload.estimate)) throw new Error('Invalid forecast response.');
            if (!current.signal.aborted) setResult(payload);
        } catch (e) {
            if (!current.signal.aborted) setError(e instanceof Error ? e.message : 'Could not reach the source. Please retry.');
        } finally {
            if (!current.signal.aborted) setBusy(false);
        }
    }
    return <section className="trial-result" aria-labelledby="event-title">
        <h2 id="event-title">{domain === 'politics' ? 'Regulatory activity' : 'Earthquake activity'}</h2>
        <p className="body-copy">{domain === 'politics'
            ? 'Estimate how many proposed-rule documents a U.S. agency will publish over the next seven full dates. Passage of legislation and election outcomes are outside this model.'
            : 'Estimate how many earthquakes above a specified magnitude will appear in the catalog over the next seven full days. The model cannot identify an individual earthquake’s time or location.'}</p>
        <label className="field-label" htmlFor="event-target">Event series</label>
        <select id="event-target" value={target} disabled={busy} onChange={e => {setTarget(e.target.value as EventTarget);setResult(null);setError('');}}>
            <option value="">Choose an event series</option>
            {targets.map(key => <option key={key} value={key}>{eventTargets[key].title} · {getOptionAccuracy(key)}</option>)}
        </select>
        {target&&<p className="muted-note">{getOptionAccuracy(target)}</p>}
        <p className="muted-note">Free research estimate · No copper required</p>
        <Button className="calculate-button" onClick={run} disabled={busy||!target}>{busy ? 'Checking the catalog…' : 'Estimate the next seven days'}</Button>
        <div aria-live="polite" aria-busy={busy}>
            {error && <p role="alert" className="error">{error}</p>}
            {result && definition && <>
                <h3>{result.estimate.toFixed(1)} {definition.unit} expected</h3>
                <p>{result.targetStart} through {result.targetEnd}, inclusive. The estimated average can be fractional.</p>
                <p>Historical-error range: {result.lower}–{result.upper}. The last complete seven days contained {result.lastWeek}.</p>
                <ResultExplanation explanation={eventExplanation(result)}/>
            </>}
        </div>
    </section>;
}
