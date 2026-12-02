'use client';
import type {ReactNode} from 'react';
import { closeLabel } from './market-interests';
import { ForecastOutcome } from './forecast-outcome';
import { Button } from '@/components/ui/button';
import { MARKETS, marketPrice } from '@/lib/core/forecast-markets';
import { trackRecord } from '@/lib/core/track-record';
import { outcomeVenue } from '@/lib/core/forecast-outcome';
import { PriceMarketContext, PriceOutlook } from './price-outlook';
import { meccaTime, usdPrice } from '@/lib/core/predictions';
import type { EntForecast } from '@/lib/core/ent-forecast';
import { marketExplanation } from '@/lib/core/result-explanation';
import { ResultExplanation } from './result-explanation';

export function EntResult({forecast:f,onMethod,withWalletReceipt=false,walletContext,children}:{forecast:EntForecast;onMethod:()=>void;withWalletReceipt?:boolean;walletContext?:ReactNode;children?:ReactNode}) {
    const {ent,diagnostics}=f.backtest;
    const price=(value:number)=>marketPrice(f.instrument,value);
    const comparison=price(f.estimate)===price(f.referencePrice)?'about the same as':f.estimate>f.referencePrice?'above':'below';
    const record=trackRecord(ent.rangeHits,ent.count);
    async function download(){const {downloadBlob}=await import('@/lib/client/export-pdf');downloadBlob(JSON.stringify(f,null,2),`necessity-ent-${f.instrument.toLowerCase()}-${f.id}.json`,'application/json');}
    return <section className="trial-result" aria-labelledby="ent-forecast-title">
        <h2 id="ent-forecast-title">{MARKETS[f.instrument]} forecast</h2>
        <PriceOutlook period={'Closing price · '+closeLabel(f.instrument,f.maturesAt)}
            marketContext={<PriceMarketContext symbol={f.instrument} days={f.days??12} source={f.historyProvider??outcomeVenue(f)} reference={closeLabel(f.instrument,f.referenceAt)} referenceLabel="Reference close" model="Experimental ENT forecast">{walletContext}</PriceMarketContext>}
            range={price(f.lower)+' to '+price(f.upper)}
            reading={<>The model expects {MARKETS[f.instrument]} to close around <strong>{price(f.estimate)}</strong>, {comparison} its last recorded close of {price(f.referencePrice)}.</>}
            publicConsensus={f.publicConsensus} coverage={record&&{hits:ent.rangeHits,count:ent.count,low:record.percentLow,high:record.percentHigh}}/>
        {children}
        <ResultExplanation explanation={marketExplanation(f)}/>
        <div className="backtest-summary">
            <h3>How did earlier forecasts perform?</h3>
            <p>In {ent.toleranceHits} of {ent.count} earlier tests, the closing price was within 12% of the central estimate.</p>
            {diagnostics&&<p>The model got the direction right in {diagnostics.directionHits} of {diagnostics.cases} cases. Compared with carrying the last close forward, its estimate was closer in {diagnostics.versusNoChange.closer}, tied in {diagnostics.versusNoChange.tied} and farther away in {diagnostics.versusNoChange.farther}.</p>}
            <p>{f.confidence.status==='no-added-skill'?'At least one benchmark matched or beat the model on average price error or interval loss.':'The model had lower price error and interval loss than both benchmarks on this sample.'} Method &amp; evidence shows the individual cases.</p>
        </div>
        <p className="trial-disclosure">The estimate uses {f.priceDays.toLocaleString('en')} completed prices and {f.sources.length} economic or market indicators. Several indicators can reflect the same event.</p>
        {f.liquidity&&<p className="trial-disclosure">Median daily traded value on {f.liquidity.provider}: {usdPrice(f.liquidity.medianDailyNotionalUSD)} over {f.liquidity.sessions} completed sessions. Minimum required: {usdPrice(f.liquidity.minimumUSD)}.</p>}
        {f.research&&<details className="research-detail"><summary>Company, policy and news research</summary>
            <p>Sources checked at {meccaTime(f.research.checkedAt)}. These records give context. Their headlines do not enter the price equation.</p>
            <ul className="source-check-list">{f.research.checks.map(check=><li key={check.source}><a href={check.requestUrl} target="_blank" rel="noopener noreferrer">{check.source}</a> · {check.status==='unavailable'?'source unavailable':check.status==='empty'?'no matching records':check.count+' records'}</li>)}</ul>
            {f.research.records.length>0&&<ul className="source-check-list">{f.research.records.map(item=><li key={item.url}><a href={item.url} target="_blank" rel="noopener noreferrer">{item.title}</a><small>{item.source} · {item.date}</small></li>)}</ul>}
        </details>}
        {f.priceCrossCheck&&<details className="research-detail"><summary>Closing price source check</summary>
            <p>Nasdaq and Yahoo Finance reported closing prices within one cent on {f.priceCrossCheck.sessions} consecutive trading sessions, from {f.priceCrossCheck.from} through {f.priceCrossCheck.through}. Both can use the same exchange trades. This checks the price data used by the model.</p>
            {f.priceCrossCheck.publicCopy&&<p>The direct Nasdaq request was unavailable. The app checked <a href={f.priceCrossCheck.publicCopy.url} target="_blank" rel="noreferrer">a public copy of Nasdaq’s response</a> captured <time dateTime={f.priceCrossCheck.publicCopy.capturedAt}>{meccaTime(Date.parse(f.priceCrossCheck.publicCopy.capturedAt))}</time> against the primary price history.</p>}
            <a href={f.priceCrossCheck.url} target="_blank" rel="noreferrer">Nasdaq closing price history</a>
        </details>}
        {!withWalletReceipt&&<ForecastOutcome key={f.id} forecast={f}/>}
        <div className="result-actions"><Button variant="outline" onClick={download}>Download result</Button><button className="text-action" onClick={onMethod}>Method & evidence</button></div>
    </section>;
}
