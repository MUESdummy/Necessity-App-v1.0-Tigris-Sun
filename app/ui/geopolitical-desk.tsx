'use client';
import {useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import {gprRegions,GPR_METHOD,type GprRegion,type GprResult} from '@/lib/core/geopolitics';
import scores from '@/lib/core/gpr-scores.json';
import {ResultExplanation} from './result-explanation';
import type {RegionalContext} from '@/lib/server/gpr-context';

type Report=GprResult&{context:RegionalContext[];publication:string;retrievedOn:string};
const format=(v:number)=>v.toLocaleString('en-US',{maximumFractionDigits:3});
export function GeopoliticalDesk(){
    const [region,select]=useState<GprRegion|''>(''), [result,setResult]=useState<Report|null>(null);
    const [busy,setBusy]=useState(false),[error,setError]=useState('');
    const active=useRef<AbortController|null>(null);
    useEffect(()=>()=>active.current?.abort(),[]);
    async function run(){
        if(!region)return;
        const task=new AbortController();
        active.current?.abort();active.current=task;
        setResult(null);setBusy(true);setError('');
        try{
            const res=await fetch('/api/geopolitics?region='+region,{signal:AbortSignal.any([task.signal,AbortSignal.timeout(40000)]),cache:'no-store'});
            if(!res.ok){
                const failure=await res.json() as {error?:string};
                throw new Error(failure.error||'Could not verify the report.');
            }
            const data=await res.json() as Report;
            if(data.region!==region||!Number.isFinite(data.estimate)||!Array.isArray(data.context))throw new Error('The response did not match this region.');
            if(!task.signal.aborted)setResult(data);
        }catch(e){if(!task.signal.aborted)setError(e instanceof Error?e.message:'The source is unavailable. Try again.');}
        finally{if(!task.signal.aborted)setBusy(false);}
    }
    return <section className="trial-result"><h2>Geopolitical news coverage</h2>
        <p className="body-copy">Estimate how prominently geopolitical risk will feature in newspapers next month. Pick a place to see its historical range accuracy.</p>
        <label className="field-label" htmlFor="gpr-region">Region or country</label>
        <select className="market-selector" id="gpr-region" value={region} disabled={busy} onChange={e=>{select(e.target.value as GprRegion|'');setResult(null);setError('');}}>
            <option value="">Choose a place</option>
            {(Object.entries(gprRegions) as [GprRegion,string][]).map(([key,name])=>{
                const s=scores[key];
                return <option key={key} value={key}>{name} · {Math.round(100*s.hits/s.n)}% in range ({s.hits}/{s.n} months through {s.end})</option>;
            })}
        </select>
        {region&&<p className="muted-note" aria-live="polite">In earlier tests through {scores[region].end}, the forecast range included {scores[region].hits} of {scores[region].n} monthly outcomes for {gprRegions[region]}.</p>}
        <p className="muted-note">Country targets use the share of articles mentioning the country or its cities. The worldwide target uses the publisher’s normalized index. Free research.</p>
        <Button className="calculate-button" type="button" disabled={!region||busy} onClick={run}>{busy?'Checking the monthly publication…':'Estimate next month’s coverage'}</Button>
        {error&&<p role="alert" className="error">{error}</p>}
        {result&&<GeopoliticalResult data={result}/>}
    </section>;
}
function GeopoliticalResult({data:r}:{data:Report}){
    const baseBetter=r.flatMae<r.mae;
    const comparison=r.mae<r.localMae?'lower':'equal or higher';
    const validation='Over '+r.cases+' past target months ('+r.firstTest+' through '+r.lastTest+'), mean absolute error was '+format(r.mae)+' '+r.errorUnit+'. Carrying the last value forward missed by '+format(r.flatMae)+' on average. The range covered '+r.coverage+' of '+r.cases+' outcomes.';
    return <div aria-live="polite"><h3>{r.name} · {r.target}</h3><div className="forecast-price">{format(r.estimate)} {r.unit}</div>
        <p>Last published value in {r.latest} was {format(r.reference)}. Historical-error range for {r.target} is {format(r.lower)} to {format(r.upper)} {r.unit}.</p>
        <p>{validation}</p><p className="muted-note">{r.publication==='verified archive'?'The live source was unavailable. Using the verified publisher file downloaded on ':'Publisher file checked on '}{r.retrievedOn}.</p>
        <ResultExplanation explanation={{
            summary:'The model found twelve earlier months with similar local coverage and worldwide reporting of threats and acts. It applied their middle change to the latest published level. '+(baseBetter?'In this test, keeping the last value was more accurate on average.':'The point estimate matched or improved on keeping the last value in this test.'),
            mechanics:'Each month is compared with its own trailing twelve-month level using log(1 + value). Distances use median absolute deviations from the preceding candidate months. The twelve nearest matches among 120 eligible past origins are equally weighted by taking their median log change. Each historical origin uses only outcomes observable by that origin. The forecast is '+r.horizon+' months beyond the last published reading, targeting the next full calendar month. The range uses signed residual quantiles from 36 earlier resolved forecasts.',
            assumptions:'ENT motivates asking whether a pattern persists across contexts and survives removing a link. This statistical analogy assumes similar coverage regimes can recur. Historical tests use the current revised publication. Original release dates and contemporaneous article counts can differ.',
            counterevidence:'Using local coverage alone gives '+format(r.localEstimate)+' '+r.unit+' now. The full model had '+comparison+' error than that reduced model ('+format(r.mae)+' versus '+format(r.localMae)+' '+r.errorUnit+'). Editorial choices, unexpected events and revisions can break the pattern.',
            connections:'Reporting about threats can precede policy responses. A disruption can affect shipping and trade and then domestic prices. The dated economic observations below describe exposure. The model has estimated neither that transmission nor the probability of conflict.',
            validation,details:[
                {label:'What the country reading means',terms:['press','newspaper','conflict','country','bias'],answer:r.region==='GLOBAL'?'The worldwide index tracks the prominence of geopolitical-risk articles. The reference period 1985–2019 averages 100. A value of 150 indicates news coverage above that reference average.':'The value is the percentage of the source newspapers’ articles matching both the geopolitical-risk search and the place name or a major city. It is sensitive to what the newspapers cover.',source:{label:'Publisher’s definition',url:GPR_METHOD}},
                {label:'Threat and act inputs',terms:['threats','acts','inputs','drivers'],answer:'The last published threat index was '+format(r.threats)+' and the acts index was '+format(r.acts)+'. Removing both changes the estimate from '+format(r.estimate)+' to '+format(r.localEstimate)+' '+r.unit+'. The averaged historical error changes from '+format(r.mae)+' to '+format(r.localMae)+' '+r.errorUnit+'.'},
                ...r.context.map(x=>({label:x.title,terms:x.title.startsWith('Trade')?['trade','imports','exports','shipping']:['inflation','prices','economic'],answer:(x.value===null?'No recent value was verified.':format(x.value)+'% in '+x.year+'.')+' '+x.meaning,source:{label:'World Bank observations',url:x.url}})),
            ],sources:[{label:'Caldara & Iacoviello · definitions, data and revisions',url:GPR_METHOD},{label:'Monthly observations used for the run',url:r.source},{label:'ENT · seven structural constraints',url:'/ent-bundle/seven-constraints.txt'},...r.context.map(x=>({label:x.title,url:x.url}))],
        }}/>
        <details className="research-detail"><summary>Economic context and historical matches</summary>
            {r.context.map(x=><p key={x.title}><a href={x.url} target="_blank" rel="noopener noreferrer">{x.title}</a> · {x.value===null?'No verified recent observation':format(x.value)+'% in '+x.year}. {x.meaning}</p>)}
            <p>Worldwide threat index {format(r.threats)} and acts index {format(r.acts)} in {r.latest}. Matched historical months, closest first, were {r.analogs.join(', ')}.</p>
        </details>
    </div>;
}
