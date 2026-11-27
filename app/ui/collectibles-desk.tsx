'use client';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { catalog, categories, type Category, type Collectible } from '@/lib/collectibles/catalog';
import { analyzeSales, type Valuation } from '@/lib/collectibles/valuation';
import { ResultExplanation } from './result-explanation';
import styles from './collectibles-desk.module.css';

const usd = (n:number) => n.toLocaleString('en-US',{style:'currency',currency:'USD'});
const emptySale = () => ({date:'',usd:'',source:''});
const connections:Record<Category,string> = {
    coins:'Silver or gold content, grading supply and the collector premium can move separately. The lot prices combine them; this sample cannot isolate a bullion effect.',
    cards:'Grading population changes, reprints and interest in a player or franchise can change demand. A different printing or grading company can command a different price.',
    games:'New franchise releases can change demand. Platform, region, production variant and seal grade narrow the relevant buyer pool.',
    watches:'Dealer inventory, currency moves and demand for the exact reference can affect secondary prices. These auction observations do not isolate a causal effect.',
};
function accuracy(v:Valuation) {
    return v.tests ? v.hits+' of '+v.tests+' later sale dates within ±12% of estimate' : 'Historical accuracy unmeasured';
}
export function CollectiblesDesk() {
    const [category,setCategory]=useState<Category|''>(''),[maker,setMaker]=useState(''),[id,setId]=useState('');
    const options=catalog.filter(x=>x.category===category && (!x.maker || x.maker===maker));
    const target=options.find(x=>x.id===id);
    return <section className={'trial-result '+styles.desk} aria-labelledby="collectibles-title">
        <h2 id="collectibles-title">Auction sale comparison</h2>
        <p>Compare completed auction sales for the same edition, grade or reference. All prices are in U.S. dollars.</p>
        <div className={styles.picker}><label htmlFor="collectible-category">Collection</label><select id="collectible-category" value={category} onChange={e=>{setCategory(e.target.value as Category);setMaker('');setId('');}}>
            <option value="">Choose a collection</option>{Object.entries(categories).map(([k,title])=><option key={k} value={k}>{title}</option>)}</select></div>
        {category==='watches' && <div className={styles.picker}><label htmlFor="collectible-brand">Watch brand</label><select id="collectible-brand" value={maker} onChange={e=>{setMaker(e.target.value);setId('');}}>
            <option value="">Choose a brand</option>{[...new Set(catalog.flatMap(x=>x.maker?[x.maker]:[]))].map(b=><option key={b}>{b}</option>)}</select></div>}
        {options.length>0 && <div className={styles.picker}><label htmlFor="collectible-item">{category==='watches'?'Watch model':'Item'}</label><select id="collectible-item" value={id} onChange={e=>setId(e.target.value)}>
            <option value="">Choose {category==='watches'?'a model':'an item'}</option>{options.map(o=><option key={o.id} value={o.id}>{o.title} · {accuracy(analyzeSales(o.sales,Date.now()))}</option>)}</select></div>}
        {target && <EvidenceForm key={target.id} item={target}/>}
    </section>;
}

function EvidenceForm({item}:{item:Collectible}) {
    const [rows,setRows]=useState<ReturnType<typeof emptySale>[]>([]);
    const [attested,setAttested]=useState(false);
    const [report,setReport]=useState<Valuation|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
    const pending=useRef<AbortController|null>(null);
    useEffect(()=>()=>pending.current?.abort(),[]);
    function reset(){setReport(null);setError('');setAttested(false);}
    async function calculate(){
        pending.current?.abort();
        const controller=new AbortController(); pending.current=controller;
        setBusy(true);setError('');setReport(null);
        try {
            const response=await fetch('/api/collectibles',{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,
                body:JSON.stringify({id:item.id,sales:rows.map(r=>({...r,usd:Number(r.usd),priceBasis:item.priceBasis})),attested})});
            if(!response.ok){const d=await response.json() as {error?:string};throw new Error(d.error || 'Could not check these sales.');}
            const result=await response.json() as Valuation;
            if(!Array.isArray(result.sales))throw new Error('The comparison was incomplete. Please retry.');
            if(!controller.signal.aborted)setReport(result);
        } catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Could not complete the comparison.');}
        finally {if(!controller.signal.aborted)setBusy(false);}
    }
    return <>
        <p><strong>{item.title}</strong><br/>{item.specification}</p>
        <p>{item.sales.length ? item.sales.length+' archived sale records available.' : 'No matching sales in the archive.'} Current estimates require three sale dates in the last year and one in the past 90 days.</p>
        <form onSubmit={e=>{e.preventDefault();void calculate();}}>
            <fieldset disabled={busy} className={styles.evidence}>
            {rows.map((r,i)=><div className={styles.row} key={i}><h3>Sale {i+1}</h3>
                {(['date','usd','source'] as const).map(k=><label key={k}>
                    {{date:'Sale date',usd:'Price (USD)',source:'Original sold lot URL'}[k]}
                    <input type={{date:'date',usd:'number',source:'url'}[k]} required maxLength={k==='source'?500:undefined} max={k==='usd'?100000000:undefined}
                        min={k==='usd'?0.01:undefined} step={k==='usd'?0.01:undefined} value={r[k]} onChange={e=>{reset();setRows(prev=>prev.map((v,j)=>j===i?{...v,[k]:e.target.value}:v));}}/></label>)}
                <button className="text-action" type="button" onClick={()=>{reset();setRows(rows.filter((_,j)=>i!==j));}}>Remove sale</button></div>)}
            {rows.length<20&&<Button type="button" variant="outline" onClick={()=>{reset();setRows([...rows,emptySale()]);}}>Add a completed sale</Button>}
            {rows.length>0 && <><p>Use the individual result at Heritage, Phillips, Christie’s, Sotheby’s, Bonhams, Stack’s Bowers, Bezel or eBay. {item.priceBasis==='winning-bid'?'Use the final winning bid in USD, excluding buyer’s premium, shipping and tax.':'Use original USD prices including any buyer’s premium, before tax and shipping.'}</p>
                <label className={styles.check}><input type="checkbox" required checked={attested} onChange={e=>{setAttested(e.target.checked);setReport(null);}}/>I checked the transaction, specification and sale price against the original lot.</label></>}
            <Button type="submit" disabled={busy||(!rows.length&&!item.sales.length)}>{busy?'Checking evidence…':'Analyze sales'}</Button>
            </fieldset>
        </form>
        {error && <p role="alert" className="error">{error}</p>}
        {report && <div aria-live="polite" className={styles.result}>
            <h3>{report.estimate===null?'Historical sales only':usd(report.estimate)+' next sale-date estimate'}</h3>
            <p>{report.estimate===null?'The available records do not satisfy the recency and sample requirements for a current estimate.':'Target: the median price on the next observed matching sale date. Its calendar date is unknown.'}</p>
            {report.nextChange!==null&&report.latestPrice!==null&&<p><strong>{report.nextChange>0?'Increase':report.nextChange<0?'Decrease':'Unchanged'} · {Math.abs(report.nextChange).toFixed(1)}%</strong> relative to {usd(report.latestPrice)} on {report.latest}. This compares the forecast with the latest sale-date median.</p>}
            <p>Historical accuracy · {accuracy(report)}.{report.tests>0?' Movement direction matched on '+report.directionHits+' of '+report.tests+' eligible dates.':''}{report.medianError!==null?' Median absolute percentage error '+report.medianError.toFixed(1)+'%.':''}</p>
            {report.mae!==null&&report.flatMae!==null&&<p>Mean error per held-out sale date: {usd(report.mae)} for this estimate, {usd(report.flatMae)} for repeating the preceding price. {report.tests<10?'Too few eligible dates to establish predictive skill.':''}</p>}
            {report.skipped>0&&<p>{report.skipped} later sale dates lacked enough recent prior evidence for a test.</p>}
            {report.observedChange!==null&&<p>The sale-date median changed {report.observedChange>=0?'+':''}{report.observedChange.toFixed(1)}% from {report.firstDate} to {report.latest}. The interval between auctions varies.</p>}
            <details className="research-detail"><summary>{report.sales.length} dated sales and sources</summary><p>Evidence revision {report.archiveRevision}. Calculation issued {report.issuedAt}.</p><ul>
                {report.sales.map(s=><li key={s.lot}><a href={s.source} target="_blank" rel="noreferrer">{s.date} · {usd(s.usd)}</a> · {s.origin==='archive'?'Archive lot '+s.lot:'User-checked lot'}{s.priceBasis==='winning-bid'?' · winning bid before fees':''}{s.resultSource&&<> · <a href={s.resultSource} target="_blank" rel="noreferrer">Recorded amount</a></>}{s.sourceNote&&<span> · {s.sourceNote}</span>}</li>)}
            </ul></details>
            <ResultExplanation explanation={{
                summary: report.estimate===null ? 'The last recorded sale was '+report.latest+'. The evidence supports a historical comparison only.' : 'The estimate uses completed USD sale prices for '+item.title+'.',
                mechanics:'Combine sales from the same date using the median, then take the median of up to the last five qualifying dates. The projected change compares that estimate with the latest date median. The historical change compares the first and last observations.',
                assumptions:'Each lot must match this specification: '+item.specification+ (item.priceBasis==='winning-bid'?' This reference uses winning bids before fees.':' Public auction prices include the buyer’s premium where applicable.')+' User-submitted transactions are self-attested.',
                counterevidence:'The archive is a selected sample. Unsold lots, private deals and differences in provenance or condition can materially change the market value.',
                validation:accuracy(report)+'. Each historical forecast was issued at the close of a matching sale date, using up to five earlier or same-day date medians within a year and at least three qualifying dates. It was scored on the next observed sale however long the wait. Today’s forecast can fall between sales and requires a date within 90 days. Small historical samples and irregular auction intervals limit how well these scores describe a new forecast.',
                connections:connections[item.category],
                sources:report.sales.map(s=>({label:s.date+' · '+usd(s.usd)+' · '+(s.origin==='archive'?s.lot:'user evidence'),url:s.source})),
            }}/>
        </div>}
    </>;
}
