'use client';
import {LiveEvidence} from './live-evidence';
import { usePublicOutlookAccess } from './preview-access';
import {ForecastCutoff} from './forecast-cutoff';
import {ForecastErrorMessage} from './forecast-error-message';
import {ConsensusComparison, CopperScope} from './public-consensus';
import type {WithConsensus} from '@/lib/core/public-consensus';
import {readForecastResponse} from './forecast-response';
import {useEffect,useRef,useState} from 'react';
import {MetWeatherOutlook} from './met-weather-outlook';
import type {MetWeatherResult} from '@/lib/core/met-weather';
import {Button} from '@/components/ui/button';
import {weatherLocations,weatherLocation,weatherAgreement,type WeatherResult} from '@/lib/core/weather';
import {PlainReading} from './plain-reading';

const degrees=(value:number)=>new Intl.NumberFormat('en',{maximumFractionDigits:1}).format(value)+'°C';
const prettyDate=(date:string)=>new Intl.DateTimeFormat('en',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(date+'T00:00:00Z'));
const difference=(a:number,b:number)=>Math.abs(a-b);

type WeatherReading=WeatherResult|MetWeatherResult;

export function WeatherOutlook({result:r}:{result:WeatherReading&WithConsensus}) {
    if ('kind' in r) return <MetWeatherOutlook result={r}/>;
    const {european,american}=r.runs;
    const sharedRun=r.sharedRun??weatherAgreement(r.days).sharedRun;
    const spell=sharedRun>=3?'Both models expect at least three of the same days in a row to be unusually warm.':
        european>=3 && american>=3?'Both models expect unusually warm stretches, but they disagree on which three days in a row will be warm.':
        european<3 && american<3?'Neither model currently shows a three-day warm spell.':
        'The models disagree about whether a three-day warm spell will develop.';
    const lows=r.days.map(d=>Math.min(d.european,d.american)),highs=r.days.map(d=>Math.max(d.european,d.american));
    const warmThresholds=r.days.map(d=>d.threshold);
    const spread=Math.max(...r.days.map(d=>difference(d.european,d.american)));
    return <div className="research-detail" aria-live="polite">
        <PlainReading><h3>{r.location.name} · {prettyDate(r.days[0].date)}–{prettyDate(r.days[6].date)}</h3>
        <p><strong>{spell}</strong> Across the week, forecast afternoon highs range from {degrees(Math.min(...lows))} to {degrees(Math.max(...highs))}.</p>
        {r.precipitation?<p>Over those seven days, the European model expects {r.precipitation.european.toFixed(1)} mm of rain or melted snow and the US model expects {r.precipitation.american.toFixed(1)} mm. A weekly total does not show whether a single downpour will cause flooding.</p>:<p>Comparable rainfall totals are unavailable for this forecast.</p>}
        </PlainReading>
        {r.forecastMode==='verified copy'&&<p className="muted-note">This outlook uses the provider’s forecast retrieved on {new Date(r.checkedAt).toLocaleString('en-GB',{timeZone:'UTC'})} UTC. It covers all seven dates shown. {r.forecastPublicationUrl&&<a href={r.forecastPublicationUrl} target="_blank" rel="noopener noreferrer">Daily public weather data</a>}</p>}
        <h4>Why this outlook?</h4>
        <p>A day counts as unusually warm here when its high exceeds about nine out of ten local highs for this time of year. This week that line falls between {degrees(Math.min(...warmThresholds))} and {degrees(Math.max(...warmThresholds))}. The longest stretch above it is {european} {european===1?'day':'days'} in the European model and {american} in the US model.</p>
        <p>{r.disagreementDays>=2?'Treat the heat signal as uncertain. ':''}The models disagree about crossing the line on {r.disagreementDays} of seven days{r.disagreementDays>=2?', more than a quarter of the outlook':''}. Their largest difference on a single day is {degrees(spread)}. Both can miss in the same direction. The app has yet to measure the chance that this outlook will come true.</p>
        <ConsensusComparison value={r.publicConsensus}/><CopperScope/>
        <details><summary>What could this mean locally?</summary><p>If these temperatures persist, cooling demand could rise in warm weather, or heating demand could fall in a cool season. To estimate a change in electricity prices or output, you would also need local demand, power supply and how much of the region shares the same conditions.</p></details>
        <details><summary>How was this calculated?</summary>
            <p>The app checks the ECMWF and NOAA GFS forecasts for the land grid near {r.location.latitude}°, {r.location.longitude}°. For each day, it sorts ERA5-Land daily highs from 1991–2020 in a 15-day window around the same calendar date. A run of three or more consecutive days above the local 90th percentile is this app’s warm-spell signal. This applies ENT’s idea of a threshold that has to persist. The weather models supply the temperatures.</p>
            <p>Dates use {r.location.timezone}. These seasonal comparisons describe a grid cell. Elevation, coastal winds and local conditions can give nearby areas a different result. An unusually warm winter day can still be cool. Public heat warnings use local criteria that can include humidity and night-time temperatures.</p>
            <div style={{overflowX:'auto'}}><table><caption>Predicted daytime high and local warm-day threshold</caption><thead><tr><th>Date</th><th>European model</th><th>US model</th><th>Warm-day threshold</th></tr></thead>
                <tbody>{r.days.map(day=><tr key={day.date}><th scope="row">{prettyDate(day.date)}</th><td>{degrees(day.european)}</td><td>{degrees(day.american)}</td><td>{degrees(day.threshold)}</td></tr>)}</tbody>
            </table></div>
            <p>Forecast and reanalysis data from Open-Meteo, ECMWF/Copernicus and NOAA. Checked {r.checkedAt.slice(0,10)} UTC.</p>
            <p><a href={r.forecastUrl} target="_blank" rel="noopener noreferrer">Source model readings</a> · <a href={r.archiveUrl} target="_blank" rel="noopener noreferrer">Local climate history</a> · <a href="https://open-meteo.com/en/docs/historical-weather-api" target="_blank" rel="noopener noreferrer">About the historical data</a></p>
        </details>
    </div>;
}

export function WeatherDesk() {
    const {available,recordResult}=usePublicOutlookAccess();
    const [target,setTarget]=useState(''),[lat,setLat]=useState(''),[lon,setLon]=useState('');
    const [result,setResult]=useState<WeatherReading|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<string|Error>('');
    const controller=useRef<AbortController|null>(null);
    useEffect(()=>()=>controller.current?.abort(),[]);
    const place=weatherLocation(target,lat,lon);
    const clear=()=>{setResult(null);setError('');};
    async function run() {
        if(!weatherLocation(target,lat,lon)||busy)return;
        controller.current?.abort();
        const current=new AbortController();controller.current=current;clear();setBusy(true);
        try{
            const params=new URLSearchParams({target});
            if(target==='custom'){params.set('lat',lat);params.set('lon',lon);}
            const res=await fetch('/api/weather?'+params,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:current.signal,cache:'no-store'});
            const data=await readForecastResponse<WeatherReading>(res,'The weather sources are unavailable. Please try again.');
            if(!Array.isArray(data.days)||data.days.length!==7||!data.location||('kind' in data?data.kind!=='met':!data.runs))throw new Error('The seven-day outlook is incomplete.');
            if(!current.signal.aborted){setResult(data);recordResult();}
        }catch(e){if(!current.signal.aborted)setError(e instanceof Error?e:'Could not fetch temperatures.');}
        finally{if(!current.signal.aborted)setBusy(false);}
    }
    return <section className="trial-result"><h2>Weather and heat</h2>
        <p className="body-copy">Will the next seven days bring an unusually warm stretch for the place you choose? Compare two weather forecasts with 30 years of local temperatures.</p>
        <label className="field-label" htmlFor="weather-place">Place</label>
        <select className="market-selector" id="weather-place" disabled={busy} value={target} onChange={e=>{setTarget(e.target.value);clear();}}>
            <option value="">Choose a place</option>
            {Object.entries(weatherLocations).map(([key,loc])=><option key={key} value={key}>{loc.name}</option>)}
            <option value="custom">Another land location · enter coordinates</option>
        </select>
        {target==='custom'&&<fieldset disabled={busy}><legend>Land coordinates</legend>
            <label htmlFor="weather-lat">Latitude (−90 to 90)</label><input id="weather-lat" type="number" min="-90" max="90" step="any" value={lat} onChange={e=>{setLat(e.target.value);clear();}}/>
            <label htmlFor="weather-lon">Longitude (−180 to 180)</label><input id="weather-lon" type="number" min="-180" max="180" step="any" value={lon} onChange={e=>{setLon(e.target.value);clear();}}/>
            <p>Use up to five decimal places. Coordinate searches use UTC days.</p>
        </fieldset>}
        {place&&<ForecastCutoff kind="weather" timeZone={result&&'kind' in result?'UTC':place.timezone} through={result?.days.at(-1)?.date}/>}
        {place&&<LiveEvidence kind="weather" target={target} lat={lat} lon={lon}/>}
        <p className="muted-note">If only one forecast is available, you’ll see its temperatures and rainfall. A local warm-spell assessment needs both models and local history.</p>
        {available&&<Button className="calculate-button" onClick={run} disabled={busy||!weatherLocation(target,lat,lon)}>{busy?'Checking both models and the climate record…':'Check the next seven days'}</Button>}
        <ForecastErrorMessage error={error}/>
        {result&&<WeatherOutlook result={result}/>}
    </section>;
}
