'use client';
import { useEffect,useState,type ReactNode } from 'react';
import { api } from './settings';
import type {PreviewStatus} from './preview-access';
import { EntResult } from './ent-result';
import { EconomicResult } from './economic-desk';
import { SkyOutcome } from './sky-desk';
import { WeatherOutlook } from './weather-desk';
import { ShippingResult } from './geopolitical-desk';
import { EventOutcome } from './event-desk';
import { isEnt, isForecast, type Forecast } from '@/lib/core/forecast-result';
import { TrialResult } from './trial-result';
import type { EventResult } from '@/lib/core/event-count';
import type { SkyResult } from '@/lib/core/sky';
import type { WeatherResult } from '@/lib/core/weather';
import type { MetWeatherResult } from '@/lib/core/met-weather';
import type { EconomicReport } from '@/lib/server/economic-source';
import type { ShippingReport } from '@/lib/server/shipping-context';
import { CommodityOutcome, type CommodityReport } from './commodity-desk';

type SavedPreview={issuedAt:number;selection:string;result:unknown};
function SavedResult({preview:p,onMethod,walletContext}:{preview:SavedPreview;walletContext?:ReactNode;onMethod:(forecast:Forecast)=>void}){
    // The server stores the response unchanged. These are the same domain
    // renderers used when a forecast was issued.
    switch(p.selection.split('?')[0]){
        case '/api/trial/explore': {
            const forecast=(p.result as {forecast?:unknown}|null)?.forecast;
            if(!isForecast(forecast))return <p>This earlier receipt is available in the original data below.</p>;
            const showMethod=()=>onMethod(forecast);
            return isEnt(forecast)?<EntResult forecast={forecast} walletContext={walletContext} onMethod={showMethod}/>:<TrialResult forecast={forecast} walletContext={walletContext} onMethod={showMethod}/>;
        }
        case '/api/economic-outlook':return <EconomicResult report={p.result as EconomicReport}/>;
        case '/api/sky':return <SkyOutcome result={p.result as SkyResult}/>;
        case '/api/weather':return <WeatherOutlook result={p.result as WeatherResult|MetWeatherResult}/>;
        case '/api/geopolitics':return <ShippingResult report={p.result as ShippingReport}/>;
        case '/api/events':return <EventOutcome result={p.result as EventResult}/>;
        case '/api/commodities':return <CommodityOutcome result={p.result as CommodityReport}/>;
        default:return <p>Your research result is available in the saved record below.</p>;
    }
}
type HistoryProps={member:boolean;walletContext?:ReactNode;onMethod:(forecast:Forecast)=>void};
export function DemoPreviewHistory({status,statusFailed,...props}:HistoryProps&{status:PreviewStatus|null;statusFailed:boolean}){
    if(status?.used===false)return props.member?null:<p>Your free forecast will appear here after you run it.</p>;
    if(!status&&!statusFailed)return <p role="status">Checking saved forecasts…</p>;
    // Refresh only when receipt access changes; identity changes remount the workspace.
    return <SavedHistory key={status?.canOpenPrevious?'readable':'unavailable'} {...props}/>;
}
function SavedHistory({onMethod,member,walletContext}:HistoryProps){
    const [preview,setPreview]=useState<SavedPreview|null>(null),[error,setError]=useState(''),[ready,setReady]=useState(false);
    const [unavailableReason,setUnavailableReason]=useState('');
    useEffect(()=>{let active=true;
        api('/api/demo/preview').then(value=>{if(active){setPreview(value.preview);setUnavailableReason(value.unavailableReason??'');}})
            .catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setReady(true);});return()=>{active=false;};
    },[]);
    async function download(){
        if(!preview)return;
        const {downloadBlob}=await import('@/lib/client/export-pdf');
        downloadBlob(JSON.stringify(preview,null,2),'necessity-saved-forecast.json','application/json');
    }
    if(error)return <p role="alert">{error}</p>;
    if(!ready)return <p role="status">Checking saved forecasts…</p>;
    if(!preview)return member&&!unavailableReason?null:<p>{unavailableReason||'Your free forecast will appear here after you run it.'}</p>;
    return <section className="trial-result"><h2>Your saved forecast</h2>
        <SavedResult preview={preview} onMethod={onMethod} walletContext={walletContext}/>
        <p>Issued {new Date(preview.issuedAt).toLocaleString()}.</p>
        <button type="button" className="text-action" onClick={download}>Download the original forecast data</button>
    </section>;
}
