'use client';
import {useEffect,useState} from 'react';
import {heldObservation,type HeldAnchor} from '@/lib/core/held-observation';
import type {MarketObservation} from '@/lib/core/market-monitoring';
import {marketPrice} from '@/lib/core/forecast-markets';
import {meccaTime} from '@/lib/core/predictions';

export function HeldMarketUpdate(props:HeldAnchor){
    const [observation,setObservation]=useState<MarketObservation|null>(null);
    const [now,setNow]=useState(0);
    useEffect(()=>{
        const controller=new AbortController();
        let pending=false;
        async function refresh(){
            if(document.hidden||pending)return;
            setNow(Date.now());
            if(Date.now()>=props.maturesAt)return;
            pending=true;
            try{
                const response=await fetch('/api/market-monitor?symbol='+encodeURIComponent(props.instrument),{credentials:'omit',signal:controller.signal});
                if(!response.ok)throw Error();
                const data=await response.json() as {observation?:MarketObservation|null};
                if(!controller.signal.aborted){setNow(Date.now());setObservation(data.observation??null);}
            }catch{if(!controller.signal.aborted)setObservation(null);}
            finally{pending=false;}
        }
        void refresh();
        const timer=window.setInterval(refresh,5*60000);
        document.addEventListener('visibilitychange',refresh);
        return()=>{controller.abort();window.clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
    },[props.instrument,props.maturesAt]);
    if(now>=props.maturesAt)return <p className="muted-note">The forecast window has closed. Your wallet will update when the original source confirms the closing price.</p>;
    const update=heldObservation(props,observation,now);
    if(!update)return <p className="muted-note">Market updates are checked twice daily. The next verified close from your forecast’s source will appear here.</p>;
    const {observation:o,change}=update;
    return <details className="research-detail"><summary>Market update · {o.barDate} · {marketPrice(props.instrument,o.referencePrice)}</summary>
        <p>{change===0?'The latest completed close matched the starting price.':<>The latest completed close was {Math.abs(change).toFixed(2)}% {change<0?'below':'above'} the starting price.</>} The original forecast and target date stay fixed.</p>
        {typeof o.ratio==='number'&&typeof o.threshold==='number'&&<p>The latest support-to-disruption ratio was {o.ratio.toFixed(2)} against a threshold of {o.threshold.toFixed(2)}.</p>}
        <p>Checked {meccaTime(o.checkedAt)}. <a href={o.sourceUrl} target="_blank" rel="noreferrer">{o.venue} source</a></p>
    </details>;
}
