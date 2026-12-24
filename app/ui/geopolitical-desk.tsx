'use client';
import {LiveEvidence} from './live-evidence';
import { usePublicOutlookAccess } from './preview-access';
import {ForecastCutoff} from './forecast-cutoff';
import {ForecastErrorMessage} from './forecast-error-message';
import {ConsensusComparison, CopperScope} from './public-consensus';
import type {WithConsensus} from '@/lib/core/public-consensus';
import {readForecastResponse} from './forecast-response';
import {useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import {shippingRoutes,type ShippingRoute} from '@/lib/core/shipping';
import { PanamaEvidence } from './panama-evidence';
import {trackRecord} from '@/lib/core/track-record';
import type {ShippingReport} from '@/lib/server/shipping-context';
import {ResultExplanation} from './result-explanation';
import {PlainReading} from './plain-reading';
import {outlookQuestions,policyIssuedAt,type OutlookQuestion} from '@/lib/core/policy-outlook';
import type {GlobalStressReport} from '@/lib/server/global-stress-outlook';
import type {PolicyReport} from '@/lib/server/policy-monitor';

const connections:Record<ShippingRoute,string>={
    suez:'Ships travelling between Europe and Asia can divert around southern Africa. A sustained fall at Suez could lengthen some journeys and raise fuel costs. Compare the Cape count before inferring a diversion.',
    cape:'A rise in crossings around southern Africa can coincide with diversions from Suez. Other voyages also pass the Cape, so a higher count alone cannot tell us why a ship took this route.',
    panama:'If canal traffic slows, some cargo may shift to another route or arrive later. Water levels, booking slots and cargo demand can each affect traffic.',
    malacca:'This passage connects the Indian Ocean and the western Pacific. Unexpected changes in commercial traffic could affect delivery schedules. Freight rates also depend on spare capacity and demand.',
};
type Selection=OutlookQuestion|ShippingRoute|'';
type PublicReport={question:OutlookQuestion;kind:'indicators';data:GlobalStressReport}
    |{question:OutlookQuestion;kind:'policy';data:PolicyReport};
const dayMs=86_400_000;
const dateText=(ms:number)=>new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(ms);
const dateUTC=(s:string)=>dateText(Date.parse(s));

export function GeopoliticalDesk() {
    const {available,recordResult,status}=usePublicOutlookAccess();
    const [selection,select]=useState<Selection>('');
    const [shipping,setShipping]=useState<ShippingReport|null>(null);
    const [outlook,setOutlook]=useState<PublicReport|null>(null);
    const [selectedAt,setSelectedAt]=useState(0);
    const [error,setError]=useState<string|Error>(''),[busy,setBusy]=useState(false);
    const active=useRef<AbortController|null>(null);
    const route=selection&&Object.hasOwn(shippingRoutes,selection)?selection as ShippingRoute:'';
    const isMarketQuestion=selection==='global'||selection==='stress';
    const cutoff=(Math.floor((isMarketQuestion?selectedAt:Date.parse(policyIssuedAt))/dayMs)+16)*dayMs;
    const archived=selectedAt>=cutoff||(outlook?.kind==='policy'&&outlook.data.expired);
    const action=route?'Estimate next week’s crossings'
        :outlook?.kind==='policy'?outlook.data.monitor.status==='publisher'?'Check publisher notices':'Retry publisher check'
        :outlook?'Update economic estimates':archived?'Read the archived outlook':'Read the public outlook';
    useEffect(()=>()=>active.current?.abort(),[]);
    useEffect(()=>{
        if(!selection||route||isMarketQuestion||archived)return;
        const timer=setTimeout(()=>setSelectedAt(Date.now()),Math.max(0,cutoff-Date.now()));
        return ()=>clearTimeout(timer);
    },[selection,route,isMarketQuestion,archived,cutoff]);
    function choose(next:Selection){
        active.current?.abort();
        setBusy(false);setShipping(null);setOutlook(null);setError('');setSelectedAt(Date.now());select(next);
    }
    async function run(){
        if(!selection||busy)return;
        active.current?.abort();
        const ctrl=new AbortController();active.current=ctrl;
        setError('');setShipping(null);setOutlook(null);setSelectedAt(Date.now());setBusy(true);
        try {
            const signal=AbortSignal.any([ctrl.signal,AbortSignal.timeout(route?53_000:18_000)]);
            if(route){
                const response=await fetch('/api/geopolitics?route='+route,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal,cache:'no-store'});
                const result=await readForecastResponse<ShippingReport>(response,'Shipping records are temporarily unavailable.');
                if(result.shipping?.route!==route||!Number.isFinite(result.shipping.estimate)||!Array.isArray(result.context))throw Error('The source returned a different shipping route.');
                if(!ctrl.signal.aborted){setShipping(result);recordResult();}
            }else{
                const response=await fetch('/api/geopolitics?question='+encodeURIComponent(selection),{signal,cache:'no-store'});
                const result=await readForecastResponse<PublicReport>(response,'The outlook could not be loaded.');
                if(result.question!==selection||(isMarketQuestion?
                    result.kind!=='indicators'||!result.data.indicators?.length:
                    result.kind!=='policy'||result.data.question!==selection))throw Error('The source returned a different outlook.');
                if(!ctrl.signal.aborted)setOutlook(result);
            }
        }catch(e){if(!ctrl.signal.aborted)setError(e instanceof Error?e:'The forecast is unavailable.');}
        finally{if(!ctrl.signal.aborted)setBusy(false);}
    }
    return <section className="trial-result"><h2>Explore economic trends, policy and shipping</h2>
        <label className="field-label" htmlFor="shipping-route">Geopolitical question</label>
        <select id="shipping-route" className="market-selector" value={selection} onChange={e=>choose(e.target.value as Selection)}>
            <option value="">Choose a question</option>
            <optgroup label="Economic estimates · next 15 days">{Object.entries(outlookQuestions).filter(([id])=>id==='global'||id==='stress').map(([id,title])=><option key={id} value={id}>{title}</option>)}</optgroup>
            <optgroup label={'Policy assessments · issued '+dateUTC(policyIssuedAt)}>{Object.entries(outlookQuestions).filter(([id])=>id!=='global'&&id!=='stress').map(([id,title])=><option key={id} value={id}>{title}</option>)}</optgroup>
            <optgroup label="Next week’s commercial ship crossings">{(Object.keys(shippingRoutes) as ShippingRoute[]).map(id=><option key={id} value={id}>{shippingRoutes[id].name}</option>)}</optgroup>
            <optgroup label="Longer than 30 days"><option disabled>Will a durable settlement emerge over 90 days? · Requires a silver token</option></optgroup>
        </select>
        {selection&&<>{route?<><p>{connections[route]}</p><ForecastCutoff kind="shipping" through={shipping?.shipping.targetEnd}/></>:
            <p className="muted-note">{isMarketQuestion?'Both economic views use the same 15-day estimates for oil prices, US borrowing costs and the euro. The pressures view explains how changes could affect you.'
                :'This assessment was issued on '+dateUTC(policyIssuedAt)+'. Checking publisher notices leaves the original assessment and its 15-day window unchanged.'}
                {' '}<strong className="copper-available">{archived?'Window closed':'Window closes'} {dateText(cutoff)} at 00:00 UTC.</strong></p>}
            {(!route||available)&&<Button className="calculate-button" type="button" disabled={busy} onClick={run}>{busy?'Checking sources…':action}</Button>}
            {route?!available&&status?.used&&<>
                <p className="muted-note">You used your quick preview. Choose an economic or policy question above for free.</p>
                <CopperScope/>
            </>:<p className="muted-note">Open to everyone. This outlook uses no copper.</p>}
            {route&&<LiveEvidence kind="shipping" target={route}/>}
        </>}
        <ForecastErrorMessage error={error}/>
        {shipping&&<ShippingResult report={shipping}/>}
        {outlook?.kind==='policy'&&<PolicyReading report={outlook.data} archived={archived}/>}
        {outlook?.kind==='indicators'&&<EconomicReading report={outlook.data} stress={selection==='stress'}/>}
    </section>;
}

export function PolicyReading({report,archived=report.expired}:{report:PolicyReport;archived?:boolean}){
    const {monitor}=report;
    const newer=monitor.entries?.find(x=>x.date>report.issuedAt.slice(0,10));
    return <article aria-live="polite" className="trial-result"><PlainReading>
        <h3>{archived?'Archived policy outlook':'15-day policy outlook'}</h3>
        <p>Issued {dateUTC(report.issuedAt)} for {dateUTC(report.start)}–{dateUTC(report.end)} UTC.</p>
        {archived&&<p><strong>This window has closed. The original assessment is shown for reference.</strong></p>}
        {monitor.status==='unavailable'&&<p><strong>Could not check <a href={monitor.url} target="_blank" rel="noreferrer">{monitor.name}</a>.</strong> Try again later. New information may be missing.</p>}
        {monitor.status==='dated index'&&monitor.observedAt&&<p><strong>Saved notices from {dateUTC(monitor.observedAt)}.</strong> We could not refresh {monitor.name}. More recent notices may be missing.</p>}
        {newer?<p><a href={newer.url} target="_blank" rel="noreferrer">Newer notice from {monitor.name} · {dateUTC(newer.date)}</a>. This information came after the original assessment.</p>
            :monitor.status==='publisher'&&<p>We checked {monitor.name} on {dateUTC(monitor.checkedAt)} and found no related notice dated after this assessment.</p>}
        <p><strong>{report.expectation}</strong></p>
        <p>{report.rationale}</p>
        {report.opinion&&<p>{report.opinion}</p>}
        <p><b>How the outcome will be judged</b><br/>{report.test}</p>
        <p className="muted-note">This is a judgment from dated public evidence. Its probability has not been calibrated against past decisions.</p>
    </PlainReading>
    <details className="research-detail"><summary>Evidence behind the judgment</summary>{report.evidence.map(note=><p key={note.url}>{note.detail} <a href={note.url} target="_blank" rel="noreferrer">{note.publisher} · {dateUTC(note.date)}</a></p>)}</details>
    {monitor.entries&&<details className="research-detail"><summary>{monitor.status==='dated index'?'Saved publisher notices':'Recent publisher notices'}</summary>
        <p><a href={monitor.url} target="_blank" rel="noreferrer">{monitor.name}</a></p>
        {monitor.entries.map(row=><p key={row.url}><a href={row.url} target="_blank" rel="noreferrer">{row.title} · {dateUTC(row.date)}</a></p>)}
    </details>}</article>;
}

type Indicator=GlobalStressReport['indicators'][number];
const exposures:Record<Indicator['id'],string>={
    DCOILBRENTEU:'More expensive oil can raise freight and fuel costs for importers.',
    DGS10:'Higher Treasury yields can raise the cost of refinancing dollar debt.',
    DEXUSEU:'A weaker euro makes dollar-priced imports more expensive for euro-area buyers.',
};
function value(row:Indicator,n:number){
    if(row.id==='DGS10')return n.toFixed(2)+'%';
    return '$'+n.toLocaleString('en',{minimumFractionDigits:row.id==='DEXUSEU'?4:2,maximumFractionDigits:row.id==='DEXUSEU'?4:2})+(row.id==='DEXUSEU'?' per euro':' per barrel');
}
function EconomicReading({report,stress}:{report:GlobalStressReport;stress:boolean}){
    const moved=report.indicators.filter(row=>Math.abs(row.estimate-row.latest)>1e-8);
    return <article aria-live="polite" className="trial-result"><h3>{stress?'Economic pressures to watch':'Global economic outlook'}</h3>
        <p>Issued {dateUTC(report.issuedAt)} for the last available reading in {dateUTC(report.start)}–{dateUTC(report.end)} UTC.</p>
        <p><strong>{moved.length?'A shift in '+moved.map(row=>row.name).join(', ')+' passed the historical comparison.':'The evidence favors carrying the latest levels forward.'}</strong> {stress?'The ranges below show where costs could move even without a clear change in direction.':'The ranges describe how far readings have moved in comparable forecast windows.'}</p>
        {report.indicators.map(row=><section key={row.id}><h4>{row.name}</h4>
            <p><strong>{value(row,row.estimate)}</strong> · Expected range {value(row,row.lower)} to {value(row,row.upper)}.</p>
            {stress&&<p>{exposures[row.id]} {row.id==='DEXUSEU'?'Below '+value(row,row.lower):'Above '+value(row,row.upper)} would fall outside this range on the adverse side.</p>}
            <p className="muted-note">Last observation {value(row,row.latest)} on {dateUTC(row.observedDate)}. <a target="_blank" rel="noreferrer" href={row.url}>{row.source}</a>{row.publication==='dated archive'&&' · Archived source checked '+dateUTC(row.sourceCheckedAt)+'.'}</p>
            <details className="research-detail"><summary>Why this estimate and range?</summary>
                <p>{row.method}</p>
                <p>From {dateUTC(row.firstTest)} to {dateUTC(row.lastTest)}, {((100*row.hits)/row.cases).toFixed(1)}% of {row.cases} nonoverlapping 15-day outcomes fell inside their ranges. The average miss was {row.mae.toFixed(row.id==='DEXUSEU'?4:2)} {row.id==='DGS10'?'percentage points':row.unit}, versus {row.baselineMae.toFixed(row.id==='DEXUSEU'?4:2)} carrying the last value forward.</p>
                <p>Historical ranges use errors known at each forecast date. The three indicators share dates and economic conditions. Historical coverage can change as conditions change.</p>
            </details></section>)}
        {report.unavailable.length>0&&<p>Current data were insufficient for {report.unavailable.join(', ')}.</p>}
    </article>;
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
        {r.route==='panama'&&<PanamaEvidence/>}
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
