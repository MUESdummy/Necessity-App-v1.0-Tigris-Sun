'use client';
import type {ReactNode} from 'react';
import { Button } from '@/components/ui/button';
import { ASSETS, type TrialForecast } from '@/lib/core/trial';
import { meccaTime } from '@/lib/core/predictions';
import {closeLabel} from './market-interests';
import { PriceOutlook } from './price-outlook';
import { trackRecord } from '@/lib/core/track-record';
const usd=(v:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(v);
export function TrialResult({forecast:f,onMethod,children}:{forecast:TrialForecast;onMethod:()=>void;children?:ReactNode}){
 async function download(){const {downloadBlob}=await import('@/lib/client/export-pdf');downloadBlob(JSON.stringify(f,null,2),'necessity-'+f.instrument.toLowerCase()+'-'+f.id+'.json','application/json');}
 const n=f.backtest.cases.length, worse=f.backtest.modelErrorPercent>=f.backtest.baselineErrorPercent;
 const tested=trackRecord(f.backtest.intervalHits,n);
 const comparison=usd(f.estimate)===usd(f.referencePrice)?'about the same as':f.estimate>f.referencePrice?'above':'below';
 return <section className="trial-result" aria-labelledby="forecast-title">
  <h2 id="forecast-title">{ASSETS[f.instrument]} forecast</h2>
  <PriceOutlook period={'Closing price · '+closeLabel(f.instrument,f.maturesAt)} range={usd(f.lower)+' to '+usd(f.upper)}
    reading={<>The model put {ASSETS[f.instrument]}’s closing price around <strong>{usd(f.estimate)}</strong>, {comparison} the starting price of {usd(f.referencePrice)}.</>}
    comparison={<>The model built this range to contain 95% of its simulated outcomes. {tested?'The historical check uses actual later closing prices.':'This saved result contains no range hit count.'}</>}
    coverage={tested&&{low:tested.percentLow,high:tested.percentHigh,hits:f.backtest.intervalHits,count:n}}/>
  {children}
  <div className="trial-result-heading"><span className="status-pill">Experimental statistical forecast</span><span>12 days · USD</span></div>
  <div className="forecast-meta"><div><span>Calculated</span><strong>{meccaTime(f.issuedAt)}</strong></div></div>
  <div className="backtest-summary"><h3>Historical check</h3><p>Within ±12% in <strong>{f.backtest.toleranceHits} of {n}</strong> tested periods.</p><p>Average price error: <strong>{f.backtest.modelErrorPercent.toFixed(2)}%</strong>, versus <strong>{f.backtest.baselineErrorPercent.toFixed(2)}%</strong> for predicting no change.</p><p>{worse?'This model did not beat the simple baseline in this check.':'This model had lower average error in this check; the sample is too small to establish an advantage.'}</p></div>
  <p className="trial-disclosure">Calculated from market prices. ENT reasoning is not integrated into this result.</p>
  <div className="result-actions"><Button variant="outline" onClick={download}>Download result</Button><button className="text-action" onClick={onMethod}>Method & calculations</button></div>
 </section>;
}
