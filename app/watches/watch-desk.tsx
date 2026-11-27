'use client';
import {useState,type FormEvent} from 'react';
import {CONDITIONS,CONTENTS,MAX_SALES,type WatchValuation,type watchContext} from '@/lib/core/watch-valuation';

type Row={id:number;date:string;price:string;source:string};
type Report={valuation:WatchValuation;context:ReturnType<typeof watchContext>};
const empty=(id:number):Row=>({id,date:'',price:'',source:''});
const usd=(x:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(x);
const iso=(n:number)=>new Date(n).toISOString().slice(0,10);
export function WatchDesk(){
    const [rows,setRows]=useState<Row[]>(()=>Array.from({length:5},(_,i)=>empty(i))),[serial,setSerial]=useState(5),[report,setReport]=useState<Report|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[confirmed,setConfirmed]=useState(false);
    function changed(){setReport(null);setError('');setConfirmed(false);}
    function update(id:number,k:'date'|'price'|'source',value:string){changed();setRows(r=>r.map(x=>x.id===id?{...x,[k]:value}:x));}
    async function submit(e:FormEvent<HTMLFormElement>){
        e.preventDefault();if(busy||!confirmed)return;const form=new FormData(e.currentTarget);
        setBusy(true);setError('');setReport(null);
        try{const response=await fetch('/api/watches/value',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({brand:form.get('brand'),reference:form.get('reference'),variant:form.get('variant'),condition:form.get('condition'),contents:form.get('contents'),confirmed,sales:rows.map(r=>({date:r.date,usd:Number(r.price),source:r.source,currency:'USD',basis:'sold-premium-ex-tax'}))})});
        const data=await response.json();if(!response.ok)throw Error(data && typeof data==='object' && 'error' in data && typeof data.error==='string'?data.error:'The valuation could not be completed.');if(!data || typeof data!=='object' || !('valuation' in data) || !('context' in data))throw Error('Incomplete valuation response.');setReport(data as Report);}
        catch(err){setError(err instanceof SyntaxError?'No response from the valuation service; please try again.':err instanceof Error?err.message:'Could not complete this valuation.');}finally{setBusy(false);}
    }
    return <><form onSubmit={submit}><fieldset disabled={busy} className="watch-form">
      <section className="watch-box"><h2>Identify the watch</h2><p>Include the reference suffix and any dial or production variant that can change the price.</p><div className="watch-grid">
        <label>Maker<input required maxLength={100} name="brand" onChange={changed}/></label><label>Full reference<input required maxLength={100} name="reference" onChange={changed}/></label>
        <label className="watch-wide">Dial, material and production variant<input required maxLength={100} name="variant" onChange={changed}/></label>
        <label>Condition<select name="condition" required defaultValue="" onChange={changed}><option value="" disabled>Select condition</option>{CONDITIONS.map(c=><option key={c}>{c}</option>)}</select></label>
        <label>Included with the watch<select name="contents" required defaultValue="" onChange={changed}><option value="" disabled>Select contents</option>{CONTENTS.map(c=><option key={c}>{c}</option>)}</select></label>
      </div></section>
      <section className="watch-box"><h2>Completed sales</h2><p>Use 5–20 lots sold in USD by Phillips, Christie’s, Sotheby’s or Bonhams in the last 180 days. Include at least two houses, three sale dates spanning two weeks, and one sale in the last 60 days. Use USD results including buyer’s premium, before tax and shipping.</p>
      {rows.map((r,i)=><div key={r.id} className="watch-sale"><div className="watch-num">Sale {i+1}{rows.length>5&&<button type="button" onClick={()=>{setRows(rows.filter(s=>s.id!==r.id));changed();}}>Remove</button>}</div>
      <div className="watch-grid"><label>Date sold<input type="date" value={r.date} required onChange={e=>update(r.id,'date',e.target.value)}/></label>
      <label>Realized price (USD)<input type="number" inputMode="decimal" value={r.price} min=".01" max="100000000" step=".01" required onChange={e=>update(r.id,'price',e.target.value)}/></label>
      <label className="watch-wide">Official lot URL<input type="url" maxLength={360} value={r.source} required onChange={e=>update(r.id,'source',e.target.value)}/></label></div></div>)}
      {rows.length<MAX_SALES&&<button className="watch-add" type="button" onClick={()=>{setRows([...rows,empty(serial)]);setSerial(serial+1);changed();}}>Add another sale</button>}
      </section><label className="watch-check"><input type="checkbox" required checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> <span>I checked every original lot. These are different completed sales matching the specified watch, condition and contents, with no exceptional provenance, asks, estimates or converted currencies.</span></label>
      <button className="watch-primary" disabled={busy||!confirmed}>{busy?'Checking sales and market conditions…':'Calculate valuation'}</button></fieldset></form>
      {error&&<p role="alert" className="error">{error}</p>}
      {report&&<section className="watch-result" aria-live="polite"><p className="eyebrow">SAMPLE VALUATION · {iso(report.valuation.asOf)} UTC</p><h2>{report.valuation.brand} {report.valuation.reference}</h2><p>{report.valuation.variant} · {report.valuation.condition} · {report.valuation.contents}</p><strong className="watch-estimate">{usd(report.valuation.median)}</strong><p>Median of {report.valuation.count} sales from {report.valuation.houses} houses. Middle half of sale prices: {usd(report.valuation.p25)} to {usd(report.valuation.p75)}.</p><h3>Economic context</h3>
      {report.context.matched&&<p>The closest historical conditions cover {report.context.matched.count} sales; their median is <b>{usd(report.context.matched.median)}</b>.</p>}
      <p>{report.context.reason}</p><details><summary>Dated sources and sales</summary><p>{report.context.series.length} of {report.context.expected} context series available. Observation dates differ from the date of calculation.</p><ul>{report.context.series.map(s=><li key={s.id}><a rel="noreferrer" target="_blank" href={s.url}>{s.name} ({s.id})</a> · {s.provider} · {iso(s.observed)} · {s.value.toLocaleString('en-US',{maximumFractionDigits:4})}</li>)}</ul>
      <ul>{report.valuation.sales.map(s=><li key={s.source}><a href={s.source} target="_blank" rel="noreferrer">{s.house}: {s.date}</a> · {usd(s.usd)}{report.context.matched?.sources.includes(s.source)?' · context match':''}</li>)}</ul></details></section>}</>;
}
