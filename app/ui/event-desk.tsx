'use client';
import {LiveEvidence} from './live-evidence';
import { usePublicOutlookAccess } from './preview-access';
import {ForecastCutoff} from './forecast-cutoff';
import {ForecastErrorMessage} from './forecast-error-message';
import {ConsensusComparison, CopperScope} from './public-consensus';
import type {WithConsensus} from '@/lib/core/public-consensus';
import {readForecastResponse} from './forecast-response';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { eventTargets, type EventDomain, type EventResult, type EventTarget } from '@/lib/core/event-count';
import { eventExplanation } from '@/lib/core/result-explanation';
import { trackRecord } from '@/lib/core/track-record';
import { ResultExplanation } from './result-explanation';
import { PlainReading } from './plain-reading';

export function EventDesk({domain}:{domain:EventDomain}) {
    return <EventForm key={domain} domain={domain}/>;
}

function EventForm({domain}:{domain:EventDomain}) {
    const {available,status,recordResult}=usePublicOutlookAccess();
    const targets = (Object.keys(eventTargets) as EventTarget[]).filter(key => eventTargets[key].domain === domain);
    const [target,setTarget] = useState<EventTarget|''>('');
    const [result,setResult] = useState<EventResult|null>(null);
    const [error,setError] = useState<string|Error>('');
    const [busy,setBusy] = useState(false);
    const controller = useRef<AbortController|null>(null);
    useEffect(() => () => controller.current?.abort(), []);
    async function run() {
        if (!target) return;
        controller.current?.abort();
        const current = new AbortController();
        controller.current = current;
        setBusy(true);
        setResult(null);
        setError('');
        try {
            const response = await fetch('/api/events?target='+encodeURIComponent(target),{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:current.signal,cache:'no-store'});
            const payload = await readForecastResponse<EventResult>(response,'The source is unavailable. Please try again.');
            if (payload.target !== target || !Number.isFinite(payload.estimate)) throw new Error('Invalid forecast response.');
            if(!current.signal.aborted){setResult(payload);recordResult();}
        } catch (e) {
            if (!current.signal.aborted) setError(e instanceof Error ? e : 'Could not reach the source. Please retry.');
        } finally {
            if (!current.signal.aborted) setBusy(false);
        }
    }
    return <section className="trial-result" aria-labelledby="event-title">
        <h2 id="event-title">{domain === 'politics' ? 'Proposed US rules' : 'Earthquake activity'}</h2>
        <p className="body-copy">{domain === 'politics'
            ? 'How many notices about proposed rules might an agency publish next week? The public register includes first proposals and updates, such as extra time to comment. A rule can take months or years to pass.'
            : 'How many earthquakes might this area record next week? These areas have comparable public records going back years. This count cannot identify the day or place of an individual earthquake.'}</p>
        <label className="field-label" htmlFor="event-target">{domain==='politics'?'Choose an agency':'Choose an area'}</label>
        <select id="event-target" value={target} disabled={busy} onChange={e => {setTarget(e.target.value as EventTarget);setResult(null);setError('');}}>
            <option value="">Choose an option</option>
            {targets.map(key => <option key={key} value={key}>{eventTargets[key].title}</option>)}
        </select>
        {available&&<Button className="calculate-button" onClick={run} disabled={busy||!target}>{busy ? 'Checking the catalog…' : 'Estimate the next seven days'}</Button>}
        {target&&status?.used&&!result&&<div className="preview-completion">
            <strong>Quick preview used</strong>
            <p>This weekly forecast uses the shared quick preview. You can still refresh the latest observations.{status.canOpenPrevious&&<> <a href="/?view=previous">Open your saved forecast</a>.</>}</p>
            <CopperScope/>
        </div>}
        <ForecastCutoff kind="events" through={result?.targetEnd}/>
        <div aria-live="polite" aria-busy={busy}>
            <ForecastErrorMessage error={error}/>
            {result && <EventOutcome result={result}/>}
        </div>
        <LiveEvidence kind="events" target={target}/>
    </section>;
}
export function EventOutcome({result}:{result:EventResult&WithConsensus}) {
    const definition=eventTargets[result.target];
    const amount=Math.round(result.estimate);
    const unit=amount===1?(definition.domain==='politics'?'notice about proposed rules':'earthquake'):definition.unit;
    return <>
        <PlainReading>
            <h3>{definition.title}</h3>
            <p>Expect about <strong>{amount} {unit}</strong> from {result.targetStart} to {result.targetEnd}. {result.lower===result.upper?'A count of '+result.lower:'A count from '+result.lower+' to '+result.upper} would fit the variation in earlier weeks. The last recorded week had {result.lastWeek}.</p>
            <p>{definition.domain==='politics'?'This counts notices an agency may publish. A proposal can still change before it becomes law.':'The estimate covers the whole area and week. It cannot identify the time or location of an individual earthquake.'}</p>
        </PlainReading>
        <p>{trackRecord(result.hits,result.cases)?.description}</p>
        <ConsensusComparison value={result.publicConsensus}/><CopperScope/>
        <ResultExplanation explanation={eventExplanation(result)}/>
    </>;
}
