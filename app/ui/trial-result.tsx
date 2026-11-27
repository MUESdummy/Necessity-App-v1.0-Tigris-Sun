'use client';
import { Button } from '@/components/ui/button';
import { ASSETS, type TrialForecast } from '@/lib/core/trial';
import { meccaTime } from '@/lib/core/predictions';
const usd=(v:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(v);
export function TrialResult({forecast:f,onMethod}:{forecast:TrialForecast;onMethod:()=>void}){
 async function download(){const {downloadBlob}=await import('@/lib/client/export-pdf');downloadBlob(JSON.stringify(f,null,2),'necessity-'+f.instrument.toLowerCase()+'-'+f.id+'.json','application/json');}
 const n=f.backtest.cases.length, worse=f.backtest.modelErrorPercent>=f.backtest.baselineErrorPercent;
 return <section className="trial-result" aria-labelledby="forecast-title">
  <div className="trial-result-heading"><span className="status-pill">Experimental statistical forecast</span><span>12 days · USD</span></div>
  <h2 id="forecast-title">{ASSETS[f.instrument]} forecast</h2>
  <div className="forecast-price">{usd(f.estimate)}</div>
  <p className="forecast-change">{f.changePercent>=0?'+':''}{f.changePercent.toFixed(2)}% from the reference price of {usd(f.referencePrice)}</p>
  <div className="forecast-range"><span>Simulated 95% range</span><strong>{usd(f.lower)} – {usd(f.upper)}</strong><p>This range is model-based; its real-world coverage is unvalidated.</p></div>
  <div className="forecast-meta"><div><span>Calculated</span><strong>{meccaTime(f.issuedAt)}</strong></div><div><span>Target date</span><strong>{meccaTime(f.maturesAt)}</strong></div></div>
  <div className="backtest-summary"><h3>Historical check</h3><p>Within ±12% in <strong>{f.backtest.toleranceHits} of {n}</strong> tested periods.</p><p>Average price error: <strong>{f.backtest.modelErrorPercent.toFixed(2)}%</strong>, versus <strong>{f.backtest.baselineErrorPercent.toFixed(2)}%</strong> for predicting no change.</p><p>{worse?'This model did not beat the simple baseline in this check.':'This model had lower average error in this check; the sample is too small to establish an advantage.'}</p></div>
  <p className="trial-disclosure">Calculated from market prices. ENT reasoning is not integrated into this result.</p>
  <div className="result-actions"><Button variant="outline" onClick={download}>Download result</Button><button className="text-action" onClick={onMethod}>Method & calculations</button></div>
 </section>;
}
