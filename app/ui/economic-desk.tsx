'use client';
import {ConsensusComparison, CopperScope} from './public-consensus';
import {readForecastResponse} from './forecast-response';
import {useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import menu from '@/lib/core/economic-menu.json';
import {ENT_BUNDLE} from '@/lib/core/ent-bundle';
import {economicIndicators} from '@/lib/core/economic-outlook';
import {trackRecord} from '@/lib/core/track-record';
import type {EconomicReport} from '@/lib/server/economic-source';
import {ResultExplanation} from './result-explanation';

const num=(n:number)=>n.toLocaleString('en',{maximumFractionDigits:1});
const modelName={structural:'similar years across several parts of the economy',local:'similar years in the country’s own price history',unchanged:'the most recent annual inflation rate'};
export function EconomicResult({report}:{report:EconomicReport}){
    const r=report.outlook;
    const low=Math.floor(r.lower*10)/10,high=Math.ceil(r.upper*10)/10;
    const record=trackRecord(r.hits,r.cases);
    const changed=r.estimate-r.last.prices;
    const direction=Math.abs(changed)<0.5?'at about the last recorded pace':changed>0?'faster than in the last recorded year':'more slowly than in the last recorded year';
    const view=r.estimate<0?'a decline in average consumer prices':'consumer prices to rise '+direction;
    const label=(id:string,country:string)=>id===economicIndicators.production?'Economic growth':id===economicIndicators.currency?'Exchange rate':country==='WLD'?'Worldwide inflation':'Local inflation';
    const sources=report.sources.filter(s=>s.id!==economicIndicators.currency||r.usesCurrency).map(s=>({
        label:label(s.id,s.country)+' · '+s.country+' · '+s.years+' annual readings',url:s.url}));
    const summary='Using '+modelName[r.selected]+' gave the smallest average miss in the earlier comparisons available when this outlook was calculated. ';
    const validation='The predicted range included '+r.hits+' of '+r.cases+' earlier outcomes, from '+r.firstTest+' through '+r.lastTest+'. The forecasts were tested at the same '+r.horizon+'-year distance from the last published reading. Replaying revised records can look better than forecasting at the time.';
    const counter='If the official '+r.targetYear+' consumer price change comes in below '+num(low)+'% or above '+num(high)+'%, the range missed. A rate decision, a subsidy change, currency reform or a sustained disruption to fuel and food deliveries can change the outcome.';
    const connections='A shipping disruption can raise the cost of imported fuel or food. The exchange rate can soften or amplify that increase. Retail competition, price controls and subsidies can delay what households pay. These are possible routes. This forecast does not measure a specific disruption or its likelihood.';
    return <section aria-live="polite" className="trial-result"><h3>{report.name} · {r.targetYear} cost of living</h3>
        <p>Expect {view} in {r.targetYear}. A basket that costs 100 in local currency on average in {r.targetYear-1} could cost about <strong>{num(100+low)} to {num(100+high)}</strong> on average in {r.targetYear}. Individual households buy different things.</p>
        <p>{summary} In {r.referenceYear}, consumer prices changed by {num(r.last.prices)}% locally and {num(r.last.worldwide)}% worldwide. The local economy {r.last.production<0?'shrank':'grew'} by {num(Math.abs(r.last.production))}% after adjusting for prices.</p>
        <p><strong>How much trust to place in the range.</strong> {record?.description} {r.halfGap>0.25?'The hit rate also differed by more than 25 percentage points between the earlier and later halves of the test.':''}</p>
        <ConsensusComparison value={report.publicConsensus}/><CopperScope/>
        <p>Across these tests, the method missed annual inflation by {num(r.selectedError)} percentage points on average. Keeping the last inflation rate would have missed by {num(r.baselineError)} points. {r.selectedError>r.baselineError?'The simpler forecast did better here.':r.selectedError<r.baselineError?'The model did better in this sample.':'Both methods had the same average miss.'}</p>
        <p><strong>What could change this?</strong> {counter}</p>
        <ResultExplanation explanation={{summary:summary+'The cross-economy comparison found similar starting conditions in '+r.matches.join(', ')+'. Its estimate was '+num(r.calls.structural)+'%, compared with '+num(r.calls.local)+'% from local history alone and '+num(r.calls.unchanged)+'% if inflation stayed at the last reading.',
            mechanics:'The calculation uses domestic inflation changes, economic growth and changes in world inflation'+(r.usesCurrency?', plus currency movements against the US dollar.':'. Local currency history did not qualify for the model.')+' Each reading is compared with its preceding five years. The ENT-inspired ratio balances measures pushing inflation up against those pushing down or disagreeing. Similar years are compared on both sides of the country’s historical high-pressure threshold. The point estimate uses the method that missed by least over up to twelve earlier resolved comparisons. Past forecast misses set the range.',
            assumptions:'This adapts the ENT idea of persistence under competing pressures. The inputs and local threshold are economic modeling choices. Annual records smooth changes within the year. Countries revise their accounts. CPI and exchange rates share IMF reporting, GDP comes from national accounts, and all are distributed by the World Bank. Shared sources do not count as independent confirmation.',
            counterevidence:counter,connections,validation,
            details:[{label:'Track record against a simple alternative',terms:['accuracy','baseline','test'],answer:validation+' The chosen method missed by '+num(r.selectedError)+' percentage points on average. Keeping inflation unchanged missed by '+num(r.baselineError)+' points.'},
              {label:'Which inputs matter?',terms:['link','oil','money','exchange','fuel','cost','shipping','war'],answer:connections+(r.usesCurrency?' The latest annual average exchange rate changed by about '+num(100*Math.expm1(r.last.currencyChange!/100))+'% in local-currency units per dollar.':' The currency series was excluded from the fit.')},
              {label:'ENT calculation',terms:['ent','threshold','ratio','mathematics'],answer:'Input changes are scaled against the prior five years and combined by family. The support-to-disruption ratio is '+num(r.last.ratio)+'. Its high-pressure cutoff is '+num(r.threshold)+', the upper quarter of earlier comparison states. A second run drops the extra economic signals and a third carries the last value forward. Each faces the same future outcomes.',source:{label:'ENT source repository',url:ENT_BUNDLE.repository}}],
            sources:[...sources,{label:'ENT source repository',url:ENT_BUNDLE.repository}]} }/>
        <details className="research-detail"><summary>See each historical test</summary><ul>{r.replay.map(c=><li key={c.target}>{c.target} · expected about {num(c.estimate)}%, observed {num(c.actual)}% · {c.inside?'inside the range':'outside the range'}</li>)}</ul></details>
        <p className="muted-note">{r.availableYears} annual inflation readings from {r.firstYear} to {r.referenceYear}. {report.mode==='archive'?'Using the saved publisher release checked on ':'Publisher data checked on '}{report.checked}. The World Bank release is dated {report.released}.</p>
    </section>;
}

export function EconomicDesk(){
    const [code,setCode]=useState(''),[report,setReport]=useState<EconomicReport|null>(null);
    const [busy,setBusy]=useState(false),[error,setError]=useState('');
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
            if(!controller.signal.aborted)setReport(result);
        }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'The outlook could not be loaded.');}
        finally{if(!controller.signal.aborted)setBusy(false);}
    }
    const choice=menu.options.find(x=>x.code===code);
    return <section className="trial-result"><h2>What could happen to the cost of living?</h2>
        <p>See how the price of a typical household basket could change in the next full calendar year. The list includes {menu.options.length} economies with recent price and production records and enough history to test earlier forecasts.</p>
        <label htmlFor="economic-country" className="field-label">Country or economy</label>
        <select id="economic-country" className="market-selector" value={code} disabled={busy} onChange={e=>{setCode(e.target.value);setReport(null);setError('');}}>
            <option value="">Choose an economy</option>{menu.options.map(x=><option value={x.code} key={x.code}>{x.name} · {x.hits}/{x.cases} in range</option>)}
        </select>
        {choice&&<p className="muted-note">The range included {choice.hits} of {choice.cases} earlier outcomes through {choice.lastTest}. The new run checks the latest records.</p>}
        <Button type="button" className="calculate-button" disabled={!code||busy} onClick={run}>{busy?'Comparing past price changes and economic conditions…':'Run the cost-of-living outlook'}</Button>
        {error&&<p className="error" role="alert">{error}</p>}{report&&<EconomicResult report={report}/>}
    </section>;
}
