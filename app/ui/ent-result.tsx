'use client';
import { closeLabel, horizonLabel } from './market-interests';
import { ForecastOutcome } from './forecast-outcome';
import { Button } from '@/components/ui/button';
import { MARKETS } from '@/lib/core/forecast-markets';
import { meccaTime, usdPrice } from '@/lib/core/predictions';
import type { EntForecast } from '@/lib/core/ent-forecast';
import { marketExplanation } from '@/lib/core/result-explanation';
import { ResultExplanation } from './result-explanation';

export function EntResult({forecast:f,onMethod,withWalletReceipt=false}:{forecast:EntForecast;onMethod:()=>void;withWalletReceipt?:boolean}) {
    const {ent,diagnostics}=f.backtest;
    async function download(){const {downloadBlob}=await import('@/lib/client/export-pdf');downloadBlob(JSON.stringify(f,null,2),`necessity-ent-${f.instrument.toLowerCase()}-${f.id}.json`,'application/json');}
    return <section className="trial-result" aria-labelledby="ent-forecast-title">
        <div className="trial-result-heading"><span className="status-pill">Experimental ENT forecast</span><span>{f.instrument}/USD · {f.historyProvider??'Coinbase Exchange'} · {horizonLabel(f.instrument)}</span></div>
        <h2 id="ent-forecast-title">{MARKETS[f.instrument]} forecast</h2>
        <div className="forecast-price">{usdPrice(f.estimate)}</div>
        <p className="forecast-change">{f.changePercent>=0?'+':''}{f.changePercent.toFixed(2)}% from the reference close of {usdPrice(f.referencePrice)}</p>
        <div className="forecast-range"><span>Price range · 80% calibration target</span><strong>{usdPrice(f.lower)} – {usdPrice(f.upper)}</strong><p>Target coverage is checked against past outcomes below.</p></div>
        <div className="forecast-meta"><div><span>Reference close</span><strong>{closeLabel(f.instrument,f.referenceAt)}</strong></div><div><span>Target close</span><strong>{closeLabel(f.instrument,f.maturesAt)}</strong></div></div>
        <ResultExplanation explanation={marketExplanation(f)}/>
        <div className="backtest-summary">
            <h3>How did earlier forecasts perform?</h3>
            <p>{ent.rangeHits} of {ent.count} past closes fell inside the range. {ent.toleranceHits} were within 12% of the point estimate.</p>
            {diagnostics&&<p>The model got the direction right in {diagnostics.directionHits} of {diagnostics.cases} cases. Compared with carrying the last close forward, its estimate was closer in {diagnostics.versusNoChange.closer}, tied in {diagnostics.versusNoChange.tied} and farther away in {diagnostics.versusNoChange.farther}.</p>}
            <p>{f.confidence.status==='no-added-skill'?'At least one benchmark matched or beat the model on average price error or interval loss.':'The model had lower price error and interval loss than both benchmarks on this sample.'} Method &amp; evidence shows the individual cases.</p>
        </div>
        <p className="trial-disclosure">The estimate uses the price history and {f.sources.length} external numerical series. Related series can reflect the same underlying conditions.</p>
        {f.liquidity&&<p className="trial-disclosure">Median daily traded value on {f.liquidity.provider}: {usdPrice(f.liquidity.medianDailyNotionalUSD)} over {f.liquidity.sessions} completed sessions. Minimum required: {usdPrice(f.liquidity.minimumUSD)}.</p>}
        {f.research&&<details className="research-detail"><summary>Company, policy and news research</summary>
            <p>Sources checked at {meccaTime(f.research.checkedAt)}. These records give context. Their headlines do not enter the price equation.</p>
            <ul className="source-check-list">{f.research.checks.map(check=><li key={check.source}><a href={check.requestUrl} target="_blank" rel="noopener noreferrer">{check.source}</a> · {check.status==='unavailable'?'source unavailable':check.status==='empty'?'no matching records':check.count+' records'}</li>)}</ul>
            {f.research.records.length>0&&<ul className="source-check-list">{f.research.records.map(item=><li key={item.url}><a href={item.url} target="_blank" rel="noopener noreferrer">{item.title}</a><small>{item.source} · {item.date}</small></li>)}</ul>}
        </details>}
        {!withWalletReceipt&&<ForecastOutcome key={f.id} forecast={f}/>}
        <div className="result-actions"><Button variant="outline" onClick={download}>Download result</Button><button className="text-action" onClick={onMethod}>Method & evidence</button></div>
    </section>;
}
