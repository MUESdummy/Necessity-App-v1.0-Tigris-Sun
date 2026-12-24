'use client';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { Market } from '@/lib/core/forecast-markets';
import type { publicMarketReview } from '@/lib/server/market-review';
import { api } from './settings';
import { horizonLabel } from './market-interests';
import { ErrorComparison, ThresholdDetails } from './threshold-review';
import december from '@/public/validation/threshold-comparisons-2026-12-12.json';
import sensitivity from '@/public/validation/window-sensitivity-2026-12-19.json';

type HistoricalCheck = Awaited<ReturnType<typeof publicMarketReview>>;
const utcDate = (time:number)=>new Date(time).toISOString().slice(0,10);

function ArchivedChecks({asset}:{asset:Market}) {
    const row=december.rows.find(r=>r.symbol===asset&&r.status===200);
    const score=row?.mapePercent&&row.cases&&row.jointHits!=null
        ? {...row.mapePercent,count:row.cases,jointHits:row.jointHits} : null;
    const tests=sensitivity.markets;
    const omission=Object.hasOwn(tests,asset)?tests[asset as keyof typeof tests]:null;
    if(!score&&!omission)return null;
    return <details className="research-detail">
        <summary>Archived comparisons for {asset} · December 2026</summary>
        <p>These dated checks use historical prices. They cannot qualify a forecast for copper.</p>
        {score&&row&&<>
            <p><strong>12 December · Price errors</strong><br/>{row.provider} · {row.firstOriginUTC} to {row.lastResolutionUTC} UTC</p>
            <ErrorComparison sample={score}/>
            <p><a href="/validation/threshold-comparisons-2026-12-12.json">12 December results</a></p>
        </>}
        {omission&&<>
            <p><strong>2 December · Sensitivity to dates</strong><br/>
                {score&&'This earlier sample uses different dates. '}We left out two periods at a time. Of {omission.pairs} possible pairs, ENT had lower average percentage error in {omission.winsOverMatched} comparisons against the same inputs without ENT and {omission.winsOverUnchanged} against an unchanged price.</p>
            <p>The comparisons reuse outcomes. They measure how much the result depends on particular dates. <a href="/validation/window-sensitivity-2026-12-19.json">19 December review of the 2 December sample</a></p>
        </>}
    </details>;
}

export function MarketCheck({asset,forecastRunning}:{asset:Market;forecastRunning:boolean}) {
    const [result,setResult]=useState<HistoricalCheck|null>(null);
    const [error,setError]=useState('');
    const [busy,setBusy]=useState(false);
    const active=useRef<AbortController|null>(null);
    useEffect(()=>()=>{active.current?.abort();active.current=null;},[asset]);

    async function check(){
        if(active.current||forecastRunning)return;
        const controller=new AbortController();
        active.current=controller;
        setBusy(true);
        setError('');
        setResult(null);
        const timer=setTimeout(()=>controller.abort(),50_000);
        try{
            const data:HistoricalCheck=await api('/api/trial/history-check',{instrument:asset},controller.signal);
            if(data.instrument!==asset||!data.review?.all||!data.backtest?.ent)throw new Error('The comparison could not be verified. Please retry.');
            if(active.current===controller)setResult(data);
        }catch(e){
            if(active.current===controller)setError(controller.signal.aborted?'This check took too long. Try again or choose another market.':e instanceof Error?e.message:'Please try again.');
        }finally{
            clearTimeout(timer);
            if(active.current===controller){active.current=null;setBusy(false);}
        }
    }

    return <section className="market-check" aria-label="Past performance">
        <h3>Past performance</h3>
        <p className="muted-note">Compare {asset} with two simpler forecasts over {horizonLabel(asset)}. No copper needed. This check leaves your preview untouched.</p>
        <Button type="button" variant="outline" disabled={busy||forecastRunning} onClick={check}>
            {busy?'Checking past results…':error?'Retry comparison':'Compare historical forecasts'}
        </Button>
        {busy&&<p role="status">Checking prices and dated indicators. This can take up to 50 seconds.</p>}
        {error&&<p role="alert" className="error">Current {asset} comparison unavailable. {error}</p>}
        {result?.instrument===asset&&<div role="status">
            <ErrorComparison sample={result.review.all}/>
            <p className="muted-note">{result.historyProvider} · {utcDate(result.holdoutFrom)} to {utcDate(result.referenceAt)} UTC. Checks can be reused for 10 minutes. Historical data may include revisions. A new check can use another exchange if this one lacks a complete history.</p>
            <ThresholdDetails review={result.review}/>
            <details className="research-detail">
                <summary>Which sources counted?</summary>
                <p>Related signals share a group. Dates show the latest observations used at the reference close. Repeated coverage adds no extra independent result.</p>
                <ul className="source-check-list">
                    {result.indicators.map(s=><li key={s.domain}><a href={s.sourceUrl} target="_blank" rel="noopener noreferrer">{s.domain}</a> · {s.provider} · {utcDate(s.latest)} · {s.group.replaceAll('-',' ')}</li>)}
                    {result.excluded.map(s=><li key={s.domain}>{s.domain} · excluded · {s.reason}</li>)}
                </ul>
            </details>
        </div>}
        <ArchivedChecks asset={asset}/>
    </section>;
}
