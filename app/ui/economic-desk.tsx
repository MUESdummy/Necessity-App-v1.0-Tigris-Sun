'use client';
import {LiveEvidence} from './live-evidence';
import { usePublicOutlookAccess } from './preview-access';
import {ConsensusComparison, CopperScope} from './public-consensus';
import {readForecastResponse} from './forecast-response';
import {useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import menu from '@/lib/core/economic-menu.json';
import {ENT_BUNDLE} from '@/lib/core/ent-bundle';
import {economicIndicators} from '@/lib/core/economic-outlook';
import {trackRecord} from '@/lib/core/track-record';
import type {EconomicReport} from '@/lib/server/economic-source';
import {ForecastCutoff} from './forecast-cutoff';
import {ForecastErrorMessage} from './forecast-error-message';
import {PlainReading} from './plain-reading';
import {annualChannels,economicModelNames} from '@/lib/core/economic-evidence';
import {ResultExplanation} from './result-explanation';

const num=(n:number)=>n.toLocaleString('en',{maximumFractionDigits:1});
const precision=(n:number)=>n.toLocaleString('en',{maximumFractionDigits:2,minimumFractionDigits:2});
const entPaper=ENT_BUNDLE.repository+'/blob/'+ENT_BUNDLE.revision+'/ENT%20Practical%20Application.%20.pdf';
const comparatorNames={unchanged:'Repeat last inflation rate',local:'Domestic inflation history',core:'Core economic signals',signals:'All measured signals',structural:'All signals plus ENT'};
export function EconomicResult({report}:{report:EconomicReport}){
    const r=report.outlook, current=r.version===2;
    const low=Math.floor(r.lower*10)/10,high=Math.ceil(r.upper*10)/10;
    const record=trackRecord(r.hits,r.cases);
    const direction=Math.abs(r.estimate)<.05?'roughly unchanged':r.estimate>0?'higher':'lower';
    const directionRange=r.lower<0&&r.upper>0?'The range allows for prices to fall or rise.':null;
    const label=(id:string,country:string)=>id===economicIndicators.production?'Real GDP growth':id===economicIndicators.currency?'Official exchange rate':country==='WLD'?'Worldwide inflation':'Domestic inflation';
    const sources=report.sources.filter(s=>s.id!==economicIndicators.currency||r.usesCurrency).map(s=>({
        label:label(s.id,s.country)+' · '+s.country+' · '+s.years+' annual readings',url:s.url}));
    const extra=report.externalSources??[];
    const summary='The selected rule was to '+economicModelNames[r.selected]+'. '+(current?'Over the '+r.selectionCount+' most recent resolved comparisons, it missed by '+precision(r.selectionErrors[r.selected])+' percentage points on average. Ties favor the simpler rule.':'Earlier comparison errors determined that choice.');
    const validation='The range included '+r.hits+' of '+r.cases+' earlier outcomes from '+r.firstTest+' through '+r.lastTest+'. Each check used the same '+r.horizon+'-year distance from the last annual observation. The replay uses revised data. The publications available at the time could have differed.';
    const counter='A '+r.targetYear+' result outside the unrounded interval would miss. Changes to rents, subsidies or import costs can move a national basket. An individual household’s mix of purchases can differ substantially.';
    const connections=report.code==='SAU'?'The riyal’s dollar peg limits variation in this exchange-rate series. Dollar funding conditions can still change and imported goods can move against currencies other than the dollar. World oil and wheat prices can diverge from retail prices when domestic subsidies or administered prices change.':'Dollar funding conditions, exchange rates and import prices can affect local costs. Households pay local retail prices, which also reflect taxes, contracts and subsidies.';
    const mechanics=current?'The program compares local inflation momentum, output growth and global inflation momentum. Eligible additions are currency changes, US rates, oil, wheat and newspaper coverage of geopolitical risk. The newspaper measure affects similarity without assuming that more headlines raise inflation. Each change is scaled against the previous five readings. It compares the five nearest earlier years and their subsequent inflation changes. Each model choice and range uses only previously resolved outcomes.':'The original receipt compared domestic and worldwide annual conditions and eligible exchange-rate changes. A high-pressure boundary came from the upper quarter of earlier ratios.';
    const ent=current?'The ratio of upward-pressure support to opposing pressure and disagreement was '+precision(r.last.ratio)+'. The local cutoff was '+precision(r.threshold)+' and the memory score was '+precision(r.last.memory)+'. A two-year half-life carries some pressure forward. The cutoff uses the 95th percentile of 64 simulated historical block maxima, with a floor just above one.':'The saved support-to-disruption ratio was '+precision(r.last.ratio)+' and the upper-quartile cutoff was '+precision(r.threshold)+'.';
    const timing=(typeof report.processingMs==='number'&&report.processingMs>0?'This run took '+(report.processingMs<1000?report.processingMs+' milliseconds':(report.processingMs/1000).toFixed(1)+' seconds')+' on the server. ':'')+'It can finish quickly because it runs on dated numerical series, with '+r.pointCases+' earlier point forecasts available to replay. The computer reuses checked publications when eligible. Elapsed time adds no observations.';
    return <section aria-live="polite" className="trial-result"><h3>{report.name} · {r.targetYear} cost of living</h3>
        <PlainReading><p>Compared with {r.targetYear-1}, the central estimate puts average prices <strong>{direction==='roughly unchanged'?direction:num(Math.abs(r.estimate))+'% '+direction}</strong> in {r.targetYear}. A basket costing {report.code==='SAU'?'100 riyals':'100 in local currency'} on average in {r.targetYear-1} would cost about <strong>{num(100+r.estimate)}</strong> at that estimate.</p>
            <p>The historical-error range puts the same basket at <strong>{num(100+low)} to {num(100+high)}</strong>. {directionRange} Your own expenses depend on what you buy.</p></PlainReading>
        <p>{summary}</p>
        <p>Domestic inflation was {num(r.last.prices)}% in {r.referenceYear}. World inflation was {num(r.last.worldwide)}% and domestic real GDP {r.last.production<0?'fell':'rose'} {num(Math.abs(r.last.production))}%.</p>
        {report.saudiContext&&<p>In {report.saudiContext.month}, Saudi consumer prices were {num(report.saudiContext.annualChange)}% higher than a year earlier. Housing, water, electricity, gas and other fuels rose {num(report.saudiContext.housing)}%. This monthly observation gives household context. The model targets the full-year average. <a href={report.saudiContext.url} target="_blank" rel="noopener noreferrer">{report.saudiContext.publisher} · checked {report.saudiContext.checked}</a></p>}
        <p><strong>How reliable was the range?</strong> {record?.description} {r.halfGap>0.25?'Coverage differed by more than 25 percentage points between the earlier and later halves of the test.':''}</p>
        <p>Across {r.cases} spaced tests, the rule that picked the forecast each time missed by <strong>{precision(r.selectedError)}</strong> percentage points on average. Repeating the last inflation rate missed by <strong>{precision(r.baselineError)}</strong>. {Math.abs(r.selectedError-r.baselineError)<.005?'The difference is smaller than 0.01 points.':r.selectedError>r.baselineError?'Repeating the last rate had the smaller average miss.':'The selection rule had the smaller average miss in these tests.'}</p>
        <ConsensusComparison value={report.publicConsensus}/><CopperScope/>
        {current&&<details className="research-detail"><summary>Did the extra signals or the ENT calculation help?</summary>
            {r.paired?<><p>{r.paired.count} historical {r.paired.count===1?'target had':'targets had'} the same set of inputs as this forecast, from {r.paired.first} through {r.paired.last}. Each row uses those same outcomes. A smaller average miss is better.</p>
                <table><thead><tr><th scope="col">Method</th><th scope="col">Average miss, percentage points</th><th scope="col">Current estimate</th></tr></thead>
                    <tbody>{(['unchanged','local','core','signals','structural'] as const).map(k=><tr key={k}><th scope="row">{comparatorNames[k]}</th><td>{precision(r.paired!.errors[k])}</td><td>{precision(r.calls[k])}%</td></tr>)}</tbody></table>
                <p>The core comparison uses domestic inflation, real GDP, worldwide inflation and eligible exchange-rate changes. The two full-signal rows use identical observations and comparison years. The ENT row adds the threshold and persistence calculation. Few matched years and shared global shocks limit what these differences establish.</p></>:<p>No earlier scored window had the same set of inputs as this forecast.</p>}
        </details>}
        <ResultExplanation explanation={{summary:'The structural calculation found earlier conditions in '+r.matches.join(', ')+'. Its estimate was '+precision(r.calls.structural)+'%, against '+precision(r.calls.local)+'% from domestic inflation history and '+precision(r.calls.unchanged)+'% by repeating the last rate.',
            mechanics,assumptions:'The economic proxies, signs, time scale and similarity weights are modeling choices. Annual WDI figures can be revised. CPI and currency share IMF reporting, and the World Bank distributes several series. A common distributor or a second publication of the same data offers no independent confirmation.',
            counterevidence:counter,connections,validation,
            details:[{label:'Track record',terms:['accuracy','baseline','test'],answer:validation+' The selection rule missed by '+precision(r.selectedError)+' points and carry-forward missed by '+precision(r.baselineError)+' points.'},
                {label:'How fast is the calculation?',terms:['fast','quick','time','seconds','research'],answer:timing},
                {label:'Which inputs matter?',terms:['oil','money','exchange','fuel','cost','shipping','war','link'],answer:connections},
                {label:'ENT threshold and persistence',terms:['ent','threshold','ratio','mathematics','persistence'],answer:ent,source:{label:'Practical Applicability of ENT, definitions 1–3 and section 5',url:entPaper}}],
            sources:[...sources,...extra.map(x=>({label:annualChannels[x.channel].name+' · '+x.provider,url:x.url})),{label:'Practical Applicability of ENT',url:entPaper}]} }>
            <p>{ent}</p><p>{timing}</p>
        </ResultExplanation>
        {current&&<details className="research-detail"><summary>Evidence dates and what entered the calculation</summary>
            <p>Annual WDI observations end in {r.referenceYear}. The corresponding publisher release was dated {report.released} and checked on {report.checked}. External price and rate series use January through the same cutoff month in each historical issue year.</p>
            <ul>{extra.map(x=><li key={x.channel}><a href={x.url} target="_blank" rel="noopener noreferrer">{annualChannels[x.channel].name}</a> · {x.provider} · {x.through} reading {num(x.latest)} {x.unit}. Checked {x.retrievedAt.slice(0,10)}. {x.from&&<>History from {x.from}. </>} {r.inputs.includes(x.channel)?'Included in the full-signal candidates.':'Insufficient matching history for the fit.'}</li>)}</ul>
            {extra.length===0&&<p>No recent external monthly series qualified. The replay used the available annual economic readings.</p>}
            <p>{r.candidateYears} earlier years qualified for the current structural comparison. {r.usesCurrency?'The annual currency series qualified.':'The annual currency series had insufficient matching history.'}</p>
        </details>}
        <details className="research-detail"><summary>See each historical test</summary><ul>{r.replay.map(c=><li key={c.target}>{c.target} · estimated {num(c.estimate)}%, observed {num(c.actual)}% · {c.inside?'inside the range':'outside the range'}</li>)}</ul></details>
        <p className="muted-note">{r.availableYears} annual inflation readings from {r.firstYear} to {r.referenceYear}. {report.mode==='archive'?'The saved WDI publication was checked on ':'WDI data checked on '}{report.checked}. Individual releases carry their own dates.</p>
    </section>;
}

export function EconomicDesk(){
    const {available,recordResult}=usePublicOutlookAccess();
    const [code,setCode]=useState(''),[report,setReport]=useState<EconomicReport|null>(null);
    const [busy,setBusy]=useState(false),[error,setError]=useState<string|Error>('');
    const active=useRef<AbortController|null>(null);
    useEffect(()=>()=>active.current?.abort(),[]);
    async function run(){
        if(!code||busy)return;
        const controller=new AbortController();
        active.current=controller;setError('');setBusy(true);setReport(null);
        try{
            const response=await fetch('/api/economic-outlook',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},
                body:JSON.stringify({country:code}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(43_000)])});
            const result=await readForecastResponse<EconomicReport>(response,'The outlook could not be calculated. Please try again.');
            if(result.code!==code||!Number.isFinite(result.outlook?.lower)||!Array.isArray(result.outlook.replay)||
                !Array.isArray(result.sources))throw new Error('The response did not match your economy.');
            if(!controller.signal.aborted){setReport(result);recordResult();}
        }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e:'The outlook could not be loaded.');}
        finally{if(!controller.signal.aborted)setBusy(false);}
    }
    const choice=menu.options.find(x=>x.code===code);
    return <section className="trial-result"><h2>What could happen to the cost of living?</h2>
        <p>See how the price of a typical household basket could change in the next full calendar year. The list includes {menu.options.length} economies with recent price and production records and enough history to test earlier forecasts.</p>
        <label htmlFor="economic-country" className="field-label">Country or economy</label>
        <select id="economic-country" className="market-selector" value={code} disabled={busy} onChange={e=>{setCode(e.target.value);setReport(null);setError('');}}>
            <option value="">Choose an economy</option>{menu.options.map(x=><option value={x.code} key={x.code}>{x.name} · {x.hits}/{x.cases} in range</option>)}
        </select>
        <ForecastCutoff kind="economic" through={report?report.outlook.targetYear+"-12-31":undefined}/>
        <LiveEvidence kind="economic" target={code}/>
        {choice&&<p className="muted-note">The range included {choice.hits} of {choice.cases} earlier outcomes through {choice.lastTest}. This score uses the edition checked through {menu.externalChecked.slice(0,10)}. New runs check publication dates.</p>}
        {available&&<Button type="button" className="calculate-button" disabled={!code||busy} onClick={run}>{busy?'Comparing past price changes and economic conditions…':'Run the cost-of-living outlook'}</Button>}
        <ForecastErrorMessage error={error}/>{report&&<EconomicResult report={report}/>}
    </section>;
}
