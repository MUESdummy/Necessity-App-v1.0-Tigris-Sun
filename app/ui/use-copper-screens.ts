'use client';
import {useEffect,useState} from 'react';
import {currentCopperScreens,measuredCopperState,type CopperScreens} from '@/lib/core/copper-availability';
import type {Market} from '@/lib/core/forecast-markets';

export function useCopperScreens(active:boolean,initialScreens:CopperScreens={}){
    const [published,setPublished]=useState<CopperScreens>(initialScreens);
    const [quotes,setQuotes]=useState<CopperScreens>({});
    const [asOf,setAsOf]=useState(Date.now);
    const screens=currentCopperScreens(published,quotes,asOf);
    const expiresAt=Math.min(...Object.values(screens).map(screen=>screen.validUntil));
    // Remove stale choices at the cutoff even when the next check is offline.
    useEffect(()=>{
        if(!Number.isFinite(expiresAt))return;
        const timer=window.setTimeout(()=>setAsOf(Math.max(expiresAt,Date.now())),Math.max(0,expiresAt-Date.now()));
        return()=>window.clearTimeout(timer);
    },[expiresAt]);
    useEffect(()=>{
        if(!active)return;
        const stop=new AbortController();
        let busy=false,lastRead=0;
        async function check(){
            if(document.hidden||busy||Date.now()-lastRead<60000)return;
            busy=true;lastRead=Date.now();
            try{
                const response=await fetch('/api/trial/markets?copper=1',{
                    credentials:'omit',cache:'no-store',signal:AbortSignal.any([stop.signal,AbortSignal.timeout(20000)])});
                if(!response.ok)throw Error('Screening data unavailable.');
                const data=await response.json() as {screens?:CopperScreens}|null;
                if(!stop.signal.aborted)setPublished(data?.screens??{});
            }catch{ /* Keep the previous publication only through its original expiry. */ }
            finally{busy=false;if(!stop.signal.aborted)setAsOf(Date.now());}
        }
        void check();
        const timer=window.setInterval(check,300000);
        document.addEventListener('visibilitychange',check);
        return()=>{stop.abort();window.clearInterval(timer);document.removeEventListener('visibilitychange',check);};
    },[active]);

    function recordQuote(quote:{instrument:Market;eligible:boolean;confidenceScore:number|null}){
        const checkedAt=Date.now();
        // A definitive quote for this day's reference close supersedes older suggestions.
        const validUntil=(Math.floor(checkedAt/86400000)+1)*86400000;
        const state=measuredCopperState(quote.eligible,quote.confidenceScore);
        setAsOf(checkedAt);
        setQuotes(previous=>({...previous,[quote.instrument]:{state,checkedAt,validUntil}}));
    }
    return {screens,recordQuote};
}
