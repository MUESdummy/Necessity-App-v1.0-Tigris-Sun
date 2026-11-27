'use client';
import {useEffect,useState,useRef} from 'react';
import {Button} from '@/components/ui/button';
import {commodityTargets,commodityIds,type Commodity,type CommodityEstimate} from '@/lib/core/commodity-model';
import {ResultExplanation} from './result-explanation';
import {trackRecord} from '@/lib/core/track-record';

type Provenance={sourceMode:'provider'|'archived-publication';archiveUrl:string|null;updated:string;retrievedAt:string};
export type CommodityReport=CommodityEstimate&Provenance&{updated:string;sourceUrl:string;downloadUrl:string;fingerprint:string;retrievedAt:string};
type Option={id:Commodity;hits:number;count:number;referenceMonth:string};
export function CommodityDesk(){
    const [id,select]=useState<Commodity|''>(''),[options,setOptions]=useState<Option[]>([]),[result,setResult]=useState<CommodityReport|null>(null);
    const [error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[attempt,reload]=useState(0);
    const [catalogSource,setCatalogSource]=useState<Provenance|null>(null);
    const running=useRef<AbortController|null>(null);
    useEffect(()=>{
        const ctrl=new AbortController();
        setLoading(true);setError('');
        fetch('/api/commodities',{signal:ctrl.signal}).then(async r=>{
            const data=await r.json() as Partial<Provenance>&{options?:Option[];error?:string};
            if(!r.ok||!data.options)throw new Error(data.error??'Could not verify benchmark histories.');
            if(!ctrl.signal.aborted){setOptions(data.options);setCatalogSource(data as Provenance);}
        }).catch(e=>{if(!ctrl.signal.aborted)setError(e.message);}).finally(()=>{if(!ctrl.signal.aborted)setLoading(false);});
        return ()=>{ctrl.abort();running.current?.abort();};
    },[attempt]);
    async function run(){
        if(!id||busy)return;
        const ctrl=new AbortController();running.current=ctrl;setBusy(true);setError('');setResult(null);
        try{
            const response=await fetch('/api/commodities?target='+id,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:ctrl.signal});
            const data=await response.json() as CommodityReport&{error?:string};
            if(!response.ok||data.id!==id)throw new Error(data.error??'The benchmark is unavailable.');
            if(!ctrl.signal.aborted)setResult(data);
        }catch(e){if(!ctrl.signal.aborted)setError(e instanceof Error?e.message:'Could not complete the forecast.');}
        finally{if(!ctrl.signal.aborted)setBusy(false);}
    }
    const picked=id?commodityTargets[id]:null;
    const selectedOption=options.find(o=>o.id===id);
    const provenance=result??catalogSource;
    return <section className="trial-result">
        <h2>Commodity benchmarks</h2><p>Explore the monthly average price of a physical commodity. Each forecast targets the next full calendar month.</p>
        <label className="field-label" htmlFor="commodity-target">Commodity</label>
        <select id="commodity-target" value={id} disabled={busy} onChange={e=>{select(e.target.value as Commodity|'');setResult(null);}}>
            <option value="">Choose a commodity</option>{commodityIds.map(k=><option value={k} key={k}>{commodityTargets[k].label}</option>)}
        </select>
        {selectedOption&&<p className="muted-note">In {selectedOption.hits} of {selectedOption.count} earlier tests, the estimated price came within 12% of the observed price. Checked through {selectedOption.referenceMonth}.</p>}
        {provenance?.sourceMode==='archived-publication'&&<p className="muted-note">Using the archived World Bank publication retrieved {provenance.retrievedAt.slice(0,10)}. The live source check was unavailable. {provenance.archiveUrl&&<a href={provenance.archiveUrl} target="_blank" rel="noopener noreferrer">Inspect the verified extract</a>}</p>}
        <p className="muted-note">{picked?picked.series+' · '+picked.unit+'. '+picked.basis:'These commodities have long monthly price histories that can be checked against related markets.'}</p>
        <Button className="calculate-button" disabled={!id||busy||loading} onClick={run}>{busy?'Checking benchmark prices…':'Forecast monthly price'}</Button>
        <div aria-live="polite">{error&&<p role="alert" className="error">{error} <button className="text-action" onClick={()=>reload(n=>n+1)}>Refresh histories</button></p>}
        {result&&picked&&<CommodityOutcome result={result}/>}</div>
    </section>;
}

export function CommodityOutcome({result}:{result:CommodityReport}) {
    const picked=commodityTargets[result.id];
    const f=(n:number)=>n.toLocaleString(undefined,{maximumFractionDigits:2});
    return <><h3>For {result.targetMonth}, expect {picked.label.toLowerCase()} to average around {f(result.estimate)} {picked.unit}.</h3>
            <p>Prices between {f(result.lower)} and {f(result.upper)} {picked.unit} would be consistent with the size of earlier misses. The last monthly average was {f(result.reference)}.</p>
            <p>{trackRecord(result.rangeHits,result.count)?.description}</p>
            <ResultExplanation explanation={{
                summary:'The model looked back ten years for 12 months when '+picked.label.toLowerCase()+' and related markets behaved most like today. Prices after those episodes suggest an average '+(result.estimate>=result.reference?'above':'below')+' the last reported price. '+(result.mape<result.baselineMape?'In earlier tests this method beat keeping the price unchanged.':'In earlier tests, keeping the price unchanged did at least as well.'),
                mechanics:'The model finds 12 similar historical states among 120 earlier months with known outcomes. It compares price momentum, volatility and an experimental ENT-informed ratio of support to disruption among linked markets. Their mean subsequent two-month log move determines the estimate.',
                assumptions:'The last available benchmark is '+result.referenceMonth+'. Excluding the partly observed month leaves a full calendar month as the target. The monthly history measures prices; supply, inventories, hedge positions and spot depth are unobserved.',
                counterevidence:'The unchanged-price comparator had '+f(result.baselineMape)+'% historical error and the structural model had '+f(result.mape)+'%. Revised data and changing contracts or policies can weaken historical comparisons.',
                connections:'The collateral series are '+result.driverScores.map(p=>commodityTargets[p.id].label+' ('+p.score.toFixed(2)+')').join(', ')+'. Each value standardizes its latest monthly return against 24 earlier observations. Correlation alone cannot establish causal transmission.',
                validation:result.hits+' of '+result.count+' disjoint historical targets fell within ±12% of the point estimate; the unchanged-price comparator achieved '+result.baselineHits+'/'+result.count+'. Targets span '+result.historicalFrom+' through '+result.historicalTo+'. Current-source vintages are used.',
                sources:[{label:'World Bank commodity markets',url:result.sourceUrl},{label:'Download the monthly benchmark workbook',url:result.downloadUrl}]
            }}/>
            <details className="research-detail"><summary>Historical forecasts and source</summary><p>Workbook {result.updated}; retrieved {result.retrievedAt}. <a href={result.downloadUrl} target="_blank" rel="noopener noreferrer">Monthly benchmark data</a></p>
            <table><thead><tr><th>Target</th><th>Estimate</th><th>Reported average</th></tr></thead><tbody>{result.cases.map(c=><tr key={c.target}><td>{c.target}</td><td>{f(c.estimate)}</td><td>{f(c.actual)}</td></tr>)}</tbody></table></details></>;
}
