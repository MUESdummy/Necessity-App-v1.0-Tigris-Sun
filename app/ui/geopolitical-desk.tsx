'use client';
import {LiveEvidence} from './live-evidence';
import { usePreviewAccess } from './preview-access';
import {ForecastCutoff} from './forecast-cutoff';
import {ForecastErrorMessage} from './forecast-error-message';
import {ConsensusComparison, CopperScope} from './public-consensus';
import type {WithConsensus} from '@/lib/core/public-consensus';
import {readForecastResponse} from './forecast-response';
import {useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import {shippingRoutes,type ShippingRoute} from '@/lib/core/shipping';
import {trackRecord} from '@/lib/core/track-record';
import type {ShippingReport} from '@/lib/server/shipping-context';
import {ResultExplanation} from './result-explanation';
import {PlainReading} from './plain-reading';

const connections:Record<ShippingRoute,string>={
    suez:'Ships travelling between Europe and Asia can divert around southern Africa. A sustained fall at Suez could lengthen some journeys and raise fuel costs. Compare the Cape count before inferring a diversion.',
    cape:'A rise in crossings around southern Africa can coincide with diversions from Suez. Other voyages also pass the Cape, so a higher count alone cannot tell us why a ship took this route.',
    panama:'If canal traffic slows, some cargo may shift to another route or arrive later. Water levels, booking slots and cargo demand can each affect traffic.',
    malacca:'This passage connects the Indian Ocean and the western Pacific. Unexpected changes in commercial traffic could affect delivery schedules. Freight rates also depend on spare capacity and demand.',
};
export function GeopoliticalDesk() {
    const {available,recordUsed}=usePreviewAccess();
    const [route,select]=useState<ShippingRoute|''>('');
    const [report,setReport]=useState<ShippingReport|null>(null),[error,setError]=useState<string|Error>(''),[busy,setBusy]=useState(false);
    const active=useRef<AbortController|null>(null);
    useEffect(()=>()=>active.current?.abort(),[]);
    async function run(){
        if(!route)return;
        active.current?.abort();
        const ctrl=new AbortController();active.current=ctrl;
        setError('');setReport(null);setBusy(true);
        try {
            const response=await fetch('/api/geopolitics?route='+route,{method:'POST',headers:{'Content-Type':'application/json'},
                body:'{}',signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(53_000)]),cache:'no-store'});
            const payload=await readForecastResponse<ShippingReport>(response,'Shipping records are temporarily unavailable. Please try again.');
            if(payload.shipping?.route!==route || !Number.isFinite(payload.shipping.estimate)||!Array.isArray(payload.context))throw new Error('This forecast did not match the route.');
            if(!ctrl.signal.aborted){setReport(payload);recordUsed(true);}
        }catch(e){if(!ctrl.signal.aborted)setError(e instanceof Error?e:'The forecast is unavailable.');}
        finally{if(!ctrl.signal.aborted)setBusy(false);}
    }
    return <section className="trial-result"><h2>How busy will this shipping route be?</h2>
        <p>Choose a route to estimate next week’s commercial ship crossings. Each route has years of public daily records from IMF and Oxford’s PortWatch project.</p>
        <label className="field-label" htmlFor="shipping-route">Shipping route</label>
        <select id="shipping-route" className="market-selector" value={route} disabled={busy} onChange={e=>{select(e.target.value as ShippingRoute|'');setReport(null);setError('');}}>
            <option value="">Choose a route</option>
            {(Object.keys(shippingRoutes) as ShippingRoute[]).map(id=><option key={id} value={id}>{shippingRoutes[id].name}</option>)}
        </select>
        <ForecastCutoff kind="shipping" through={report?.shipping.targetEnd}/>
        <LiveEvidence kind="shipping" target={route}/>
        {available&&<Button className="calculate-button" type="button" disabled={!route||busy} onClick={run}>{busy?'Checking shipping records…':'Estimate next week’s crossings'}</Button>}
        <ForecastErrorMessage error={error}/>
        {report&&<ShippingResult report={report}/>}
    </section>;
}
export function ShippingResult({report}:{report:ShippingReport&WithConsensus}) {
    const r=report.shipping;
    const record=trackRecord(r.hits,r.cases);
    const forecast='Expect about '+Math.round(r.estimate)+' commercial crossings at '+r.name+' from '+r.targetStart+' to '+r.targetEnd+'.';
    const why='The last four observed weeks averaged about '+Math.round(r.recent)+' crossings per week. The 13-week average was about '+Math.round(r.baseline)+'. '+(r.thresholdUsed?'The shift in recent traffic was large and persistent enough to use the four-week rate.':r.selectedMethod==='recent'?'The four-week rate had the lowest recent average error.':'The forecast uses the 13-week rate.');
    const validation='The predicted range included the recorded traffic in '+r.hits+' of '+r.cases+' earlier weeks. The forecasts missed the count by about '+Math.round(r.mae)+' crossings on average. Repeating the benchmark average missed by '+Math.round(r.baselineMae)+'.';
    const records={label:'PortWatch · daily ship counts',url:r.sourceUrl};
    return <div aria-live="polite"><PlainReading>
        <h3>{forecast}</h3>
        <p>Past traffic suggests a range of {r.lower}–{r.upper} crossings. The last recorded week had {r.lastWeek}. Each crossing counts one passage by a commercial ship.</p>
        </PlainReading>
        {r.sourceMode==='dated-publication'&&<p className="muted-note">PortWatch could not be reached for this run. These counts run through {r.observedEnd}, from the publisher file checked on {r.sourceCheckedAt.slice(0,10)}.</p>}
        <p>{record?.description}</p>
        <ConsensusComparison value={report.publicConsensus}/><CopperScope/>
        <ResultExplanation explanation={{
            summary:why,
            mechanics:'We used daily commercial crossing counts from '+r.observedStart+' through '+r.observedEnd+'. The ENT-inspired rule looks for three of four recent weeks on the same side of the previous 48 weeks’ usual level. The change must exceed three quarters of past weekly deviations. '+(r.thresholdComparison?'We compare three rules on the last 26 resolved forecasts. One uses the 13-week mean, another always uses the four-week mean, and the third uses the four-week mean only after the threshold is crossed. The lowest error wins, with ties going to the simpler rule.':'We only use the adjusted rate when it has beaten the 13-week average across 26 earlier forecasts.')+' The range comes from 52 previously resolved errors. Each test waits as many days for a published count as today’s run.',
            assumptions:'PortWatch estimates crossings from ship-position broadcasts. Missing signals, revised records and altered sailing patterns can affect comparability. A crossing is a passage, not a unique cargo, its value, or its destination.',
            counterevidence:'Last-minute weather, water restrictions, changes in insurance costs or unexpected route closures could move traffic outside the range. The historical error of the threshold model was about '+Math.round(r.candidateMae)+' crossings a week.'+(r.thresholdComparison?' Always using the four-week rate missed by '+r.recentMae.toFixed(2)+'. Testing the threshold against that rate on the same weeks produced '+r.thresholdComparison.wins+' wins, '+r.thresholdComparison.ties+' ties and '+r.thresholdComparison.losses+' losses.':''),
            connections:connections[r.route],
            validation, sources:[records,{label:'PortWatch project and methodology',url:'https://portwatch.imf.org/pages/data-and-methodology'},
                ...report.context.filter(c=>c.value!==null).map(c=>({label:c.title,url:c.url}))],
            details:[{label:'Trade routes and the economy',terms:['trade','supply','shipping','risk','war','costs'],answer:connections[r.route],source:records},
                {label:'When these observations end',terms:['delay','time','lag','latest'],answer:'The latest complete count is dated '+r.observedEnd+'. The latest data preceded the issue date by '+r.publicationLagDays+' days.'}],
        }}/>
        {r.pairedRoute&&r.alternateSource&&<details className="research-detail"><summary>Does traffic on the alternate passage help?</summary>
            <p>The four-week average at {r.alternateSource.name} was {r.pairedRoute.recent.toFixed(1)} crossings, compared with {r.pairedRoute.baseline.toFixed(1)} over 13 weeks. The two routes {r.pairedRoute.opposite?'moved in opposite directions':'showed no opposing changes'} relative to their own 13-week averages.</p>
            <p>One experimental rule accepts this route’s traffic shift only when the alternate passage moves in the opposite direction. It gives {Math.round(r.pairedRoute.estimate)} crossings for the target week. Against the same rule using this route alone, it was closer in {r.pairedRoute.comparison.wins} historical weeks, tied in {r.pairedRoute.comparison.ties} and farther in {r.pairedRoute.comparison.losses}. The issued estimate uses this route’s own history. Both count series come from PortWatch. Identifying an actual diversion would require matching individual voyages.</p>
            <p><a href={r.alternateSource.url} target="_blank" rel="noreferrer">{r.alternateSource.name} crossing records</a> · {r.alternateSource.sourceMode==='dated-publication'?'Archived publication':'Publisher response'} checked {r.alternateSource.checkedAt.slice(0,10)}.</p>
        </details>}
        <details className="research-detail"><summary>Economic and newspaper context</summary>
            <p>These checks help interpret the route. They carry no weight in the numerical ship-count estimate.</p>
            {report.context.map(c=><p key={c.title}><a href={c.url} target="_blank" rel="noopener noreferrer">{report.economy} · {c.title}</a>. {c.value===null?'No recent value was verified.':c.value.toLocaleString('en',{maximumFractionDigits:1})+'% in '+c.year+'.'} {c.archivedRelease&&'From the World Bank release dated '+c.archivedRelease+'. '} {c.meaning}</p>)}
            <p>{report.press?report.press.description:'The newspaper index was unavailable for this run.'} <a href="https://www.matteoiacoviello.com/gpr.htm" target="_blank" rel="noopener noreferrer">How the newspaper sample is chosen</a></p>
        </details>
    </div>;
}
