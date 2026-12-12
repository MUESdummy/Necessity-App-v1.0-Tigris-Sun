'use client';
import {LiveEvidence} from './live-evidence';
import { usePublicOutlookAccess } from './preview-access';
import {solarPeriodEnd} from '@/lib/core/forecast-period';
import {ForecastCutoff,LunarCutoff} from './forecast-cutoff';
import {ForecastErrorMessage} from './forecast-error-message';
import {ConsensusComparison, CopperScope} from './public-consensus';
import type {WithConsensus} from '@/lib/core/public-consensus';
import {readForecastResponse} from './forecast-response';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { skySources, type SkyResult } from '@/lib/core/sky';
import {trackRecord} from '@/lib/core/track-record';
import { ResultExplanation } from './result-explanation';
import { PlainReading } from './plain-reading';

const radioSource={label:'NOAA Space Weather Prediction Center · 10.7 cm radio flux',url:skySources.radio};
const moonSource={label:'NASA Goddard · Moon phase calendar, Universal Time',url:skySources.moon};
function SunspotResult({r}:{r:Extract<SkyResult,{kind:'sunspots'}>&WithConsensus}) {
    const spotSource=r.sunspotSource==='noaa'
        ?{label:'WDC-SILSO international sunspot number · republished by NOAA SWPC',url:skySources.radio}
        :{label:'WDC-SILSO, Royal Observatory of Belgium, Brussels · monthly measurements',url:skySources.sunspots};
    const direction=r.latestSpots>r.previousSpots?'rose':r.latestSpots<r.previousSpots?'fell':'held steady';
    const narrow=r.lower===r.upper;
    const range=narrow?String(r.lower):r.lower+' to '+r.upper;
    const directionText='The monthly sunspot index '+direction+' from '+Math.round(r.previousSpots)+' to '+Math.round(r.latestSpots)+' over five months through '+r.latest+'.';
    const radioAvailable=r.hasRadioComparison??(r.flux!==null);
    const radioHistory=r.radioComparableMonths;
    const comparison='Across '+r.tests+' earlier months, the model missed by about '+Math.round(r.error)+' index points on average. Repeating the last reading missed by about '+Math.round(r.flatError)+'.';
    return <div aria-live="polite"><PlainReading>
        <h3>Expect a sunspot index of roughly {range} in {r.target}.</h3>
        <p>Observers count dark spots and groups of spots on the Sun. A higher number means greater solar activity. {r.lower>r.latestSpots?'The whole forecast range is above':r.upper<r.latestSpots?'The whole forecast range is below':'The forecast range includes'} the latest reading of {r.latestSpots.toLocaleString('en',{maximumFractionDigits:2})}.</p>
        </PlainReading>
        <p>{trackRecord(r.hits,r.tests)?.description}</p>
        <ConsensusComparison value={r.publicConsensus}/><CopperScope/>
        {r.wide&&<p><strong>There is considerable uncertainty.</strong> Part of this range is more than 25% away from the middle estimate.</p>}
        <ResultExplanation explanation={{
            summary:directionText+' The issued estimate used “'+r.method+'”. '+(!radioAvailable?'The radio measurements needed to check the five-month change were unavailable.':r.agrees?'The direction of solar radio output supported the five-month move.':'Solar radio output did not confirm the five-month move.'),
            mechanics:'Each month the app compares repeating the last reading, taking a six-month average, and an experimental rule inspired by ENT. That rule follows a change only when net movement is at least 60% of the sum of the monthly moves and the radio record agrees on direction. Otherwise it blends the latest value and the six-month average. '+(r.thresholdComparison?'A fourth method keeps the radio condition and uses the same extrapolation and fallback with the 60% threshold removed. ':'')+'The method with the lowest average error over the last 132 resolved months is used. The range comes from the middle 80% of the last 132 resolved errors.',
            assumptions:'This is an empirical adaptation of persistence and disruption. The 60% gate is a model choice. The long record can be revised after publication, so these tests reconstruct earlier forecasts from the current edition.',
            counterevidence:comparison+' Always using the experimental rule missed by about '+Math.round(r.thresholdError)+' points.'+((radioHistory===0)?' No tested origin had the two radio readings needed to evaluate the 60% gate.':r.thresholdComparison?' Removing the 60% threshold gave a mean error of '+r.radioOnlyError.toFixed(2)+' points. The threshold improved '+r.thresholdComparison.wins+' monthly estimates, tied on '+r.thresholdComparison.ties+' and worsened '+r.thresholdComparison.losses+'.'+(Number.isInteger(radioHistory)?' Both radio readings were available for '+radioHistory+' of '+r.tests+' test months.':''):'')+' An abrupt reversal in activity can move the next monthly average outside the range.',
            connections:'An active Sun can change the environment around satellites and radio communication. This monthly index gives background context. A flare, communications disruption or local weather event needs separate measurements.',
            validation:comparison+' The test spans '+r.testStart+' to '+r.latest+'. Each prediction, its chosen method and both range endpoints were fixed using only previously resolved months.',
            details:[{label:'How far back the data go',terms:['history','years','data'],answer:'The source contains '+r.recordMonths+' completed monthly readings beginning in '+r.recordStart+'. This run uses the portion from '+r.historyStart+' for recent-cycle comparison, calibration and testing.',source:spotSource},
                {label:'Solar radio measurements',terms:['radio','flux'],answer:r.flux===null?'No matching monthly radio measurement was available.':'The latest monthly solar radio flux was '+r.flux.toFixed(1)+' solar flux units. This instrument measures radiation from the Sun, independently of the visual sunspot count.',source:radioSource}],
            sources:[spotSource,radioSource,{label:'Emergent Necessity Theory research repository',url:'https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT'},{label:'SILSO data licence · CC BY-NC 4.0',url:'https://www.sidc.be/SILSO/datafiles'}],
        }}/></div>;
}

export function SkyDesk() {
    const {available,recordResult}=usePublicOutlookAccess();
    const [target,select]=useState(''),[result,setResult]=useState<SkyResult|null>(null);
    const [busy,setBusy]=useState(false),[error,setError]=useState<string|Error>('');
    const controller=useRef<AbortController|null>(null);
    useEffect(()=>()=>controller.current?.abort(),[]);
    async function run(){
        if(!target||busy)return;
        const current=new AbortController();
        controller.current=current;
        setResult(null);setError('');setBusy(true);
        try{
            const response=await fetch('/api/sky?target='+encodeURIComponent(target),{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:current.signal,cache:'no-store'});
            const payload=await readForecastResponse<SkyResult>(response,'The observatory record could not be read. Please try again.');
            if(payload.kind!==target)throw new Error('The observatory returned a different event. Please try again.');
            if(!current.signal.aborted){setResult(payload);recordResult();}
        }catch(e){if(!current.signal.aborted)setError(e instanceof Error?e:'The observatory is unavailable.');}
        finally{if(!current.signal.aborted)setBusy(false);}
    }
    return <section className="trial-result"><h2>Solar activity and lunar phases</h2>
        <label className="field-label" htmlFor="sky-target">What would you like to know?</label>
        <select id="sky-target" disabled={busy} value={target} onChange={e=>{select(e.target.value);setResult(null);setError('');}}>
            <option value="">Choose a question</option><option value="sunspots">What is the forecast sunspot number for next month?</option>
            <option value="moon">When are the next four Moon phases?</option>
        </select>
        {target==='moon'?<LunarCutoff lastPhaseAt={result?.kind==='moon'?result.phases.at(-1)?.at:undefined}/>:target==='sunspots'&&<ForecastCutoff kind="sunspots" through={result?.kind==='sunspots'?solarPeriodEnd(result.target):undefined}/>}
        <LiveEvidence kind="sky" target={target}/>
        {target&&<p>{target==='moon'?'This shows four dates from NASA’s orbital calendar. The same phase happens everywhere at the same instant.':'Compare decades of sunspot measurements with solar radio observations to estimate next month’s activity.'}</p>}
        {available&&<Button className="calculate-button" disabled={!target||busy} onClick={run}>{busy?'Checking observatory records…':target==='moon'?'Check the lunar calendar':'Check the outlook'}</Button>}
        <ForecastErrorMessage error={error}/>
        {result&&<SkyOutcome result={result}/>}
    </section>;
}
export function SkyOutcome({result}:{result:SkyResult&WithConsensus}){
    return <>{result?.kind==='sunspots'&&<SunspotResult r={result}/>}
        {result?.kind==='moon'&&<div aria-live="polite"><PlainReading calendar>
            <h3>The next four Moon phases</h3>
            <p>Each phase happens at the same moment worldwide. These times use Universal Time (UT), so the date on your local calendar may differ.</p>
            <ul>{result.phases.map(p=><li key={p.at}><strong>{p.phase}</strong> · {new Date(p.at).toLocaleString('en-GB',{year:'numeric',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'UTC',hour12:false})} UT</li>)}</ul>
            </PlainReading>
            <ConsensusComparison value={result.publicConsensus}/><CopperScope/>
            <ResultExplanation explanation={{summary:'As the Moon orbits Earth, we see a changing fraction of its sunlit half. These dates mark the four main positions in that cycle.',
                mechanics:'NASA’s calendar uses the Sun, Earth and Moon’s orbital motions to calculate each phase. The app returns the next four entries after the current time, to the nearest published minute.',
                assumptions:'Times use Universal Time. Local time zones can place a phase on another calendar date.',counterevidence:'Seeing the Moon from your location depends on local moonrise, daylight and cloud cover.',
                connections:'The alignments near new and full Moon contribute to larger tidal ranges. Local tides also depend on coastlines and weather.',validation:'These are published astronomical times. A statistical forecast score does not apply.',sources:[moonSource]}}/>
        </div>}
    </>;
}
