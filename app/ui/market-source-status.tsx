'use client';
import {useEffect,useState} from 'react';
import {getOptionAccuracy} from '@/lib/core/option-accuracy';
import type {Market} from '@/lib/core/forecast-markets';
import {marketStatusURL} from '@/lib/core/market-monitoring';

type PublicStatus={checkedAt:number;status:'measured'|'unavailable';reason?:string;
    measured:{studies:number;confidenceScore:number|null;hits:number;cases:number;jointHits:number;checkedAt:number}|null};
const stamp=(at:number)=>new Date(at).toISOString().replace('T',' ').slice(0,16)+' UTC';
export function MarketSourceStatus({asset}:{asset:Market}){
    const [reading,setReading]=useState<{asset:Market;status:PublicStatus|null}|null>(null);
    const latest=reading?.asset===asset?reading.status:null;
    useEffect(()=>{
        const stop=new AbortController();
        let pending=false,lastRead=0;
        async function refresh(){
            if(document.hidden||pending||Date.now()-lastRead<5*60000)return;
            pending=true;lastRead=Date.now();
            try{
                const response=await fetch('/api/trial/markets?status='+encodeURIComponent(asset),{credentials:'omit',cache:'no-store',signal:stop.signal});
                if(!response.ok)throw Error();
                const data=await response.json() as {status:PublicStatus|null};
                if(!stop.signal.aborted)setReading({asset,status:data.status});
            }catch{if(!stop.signal.aborted)setReading({asset,status:null});}
            finally{pending=false;}
        }
        void refresh();
        const timer=window.setInterval(refresh,12*3600000);
        document.addEventListener('visibilitychange',refresh);
        return()=>{stop.abort();window.clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
    },[asset]);
    if(!latest)return <>{getOptionAccuracy(asset)}</>;
    const m=latest.measured;
    return <>{latest.status==='unavailable'&&<>The check at {stamp(latest.checkedAt)} withheld a score. {latest.reason} </>}
        {m&&<>{m.studies} historical forecast starts checked. {m.confidenceScore===null?'The available history did not support a copper confidence score.':'Historical copper confidence score '+Math.floor(m.confidenceScore*10)/10+'%, based on nonoverlapping outcomes.'} Last published check {stamp(m.checkedAt)}. A fresh copper review can change eligibility as new closes arrive. </>}
        <a className="text-action" href={marketStatusURL} target="_blank" rel="noopener noreferrer">Public data check</a></>;
}
