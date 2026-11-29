import {ConsensusComparison, CopperScope} from './public-consensus';
import type {WithConsensus} from '@/lib/core/public-consensus';
import type {MetWeatherResult} from '@/lib/core/met-weather';
import {PlainReading} from './plain-reading';

const degrees=(v:number)=>v.toLocaleString('en',{maximumFractionDigits:1})+'°C';
const mm=(v:number)=>v.toLocaleString('en',{maximumFractionDigits:1})+' mm';
export function MetWeatherOutlook({result:r}:{result:MetWeatherResult&WithConsensus}) {
    const minHigh=Math.min(...r.days.map(d=>d.high)),maxHigh=Math.max(...r.days.map(d=>d.high));
    const total=r.days.reduce((sum,d)=>sum+d.precipitation,0);
    return <section className="research-detail" aria-live="polite">
        <PlainReading><h3>{r.location.name} · daily highs of {degrees(minHigh)} to {degrees(maxHigh)}</h3>
        <p>For {r.days[0].date} through {r.days[6].date} UTC, the Norwegian Meteorological Institute expects about {mm(total)} of precipitation in total.</p>
        <p>One forecast was available. The range shows how the expected high varies during the week. There was too little information to say whether the week would be unusually warm for this location.</p>
        </PlainReading>
        <ConsensusComparison value={r.publicConsensus}/><CopperScope/>
        <details><summary>How was this calculated?</summary><p>MET Norway’s published model gives six-hour temperature extremes and precipitation. For each full UTC day, we took the highest and lowest temperature and added four six-hour precipitation totals. UTC days can start before or after local midnight.</p>
            <table><caption>Daily forecast from MET Norway</caption><thead><tr><th>Date (UTC)</th><th>Low</th><th>High</th><th>Precipitation</th></tr></thead><tbody>{r.days.map(d=><tr key={d.date}><th scope="row">{d.date}</th><td>{degrees(d.low)}</td><td>{degrees(d.high)}</td><td>{mm(d.precipitation)}</td></tr>)}</tbody></table>
            <p>Published {r.issuedAt}. <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer">MET Norway forecast data</a> · <a href="https://api.met.no/doc/locationforecast/datamodel" target="_blank" rel="noopener noreferrer">Weather models used by region</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a></p>
        </details>
    </section>;
}
