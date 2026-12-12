'use client';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { Market } from '@/lib/core/forecast-markets';
import type { publicMarketReview } from '@/lib/server/market-review';
import { api } from './settings';
import { horizonLabel } from './market-interests';
import { ErrorComparison, ThresholdDetails } from './threshold-review';

type HistoricalCheck = Awaited<ReturnType<typeof publicMarketReview>>;
const utcDate = (time:number)=>new Date(time).toISOString().slice(0,10);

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
        {error&&<p role="alert" className="error">{asset} comparison unavailable. {error}</p>}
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
    </section>;
}
