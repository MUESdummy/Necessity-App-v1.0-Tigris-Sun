'use client';
import {useEffect,useState} from 'react';
import {currentCopperScreens,type CopperScreens} from '@/lib/core/copper-availability';
import type {Market} from '@/lib/core/forecast-markets';

export function useCopperScreens(active:boolean,initialScreens:CopperScreens={}){
    const [published,setPublished]=useState<CopperScreens>(initialScreens);
    const [quotes,setQuotes]=useState<CopperScreens>({});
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
            }catch{if(!stop.signal.aborted)setPublished(previous=>currentCopperScreens(previous,{},Date.now()));}
            finally{busy=false;}
        }
        void check();
        const timer=window.setInterval(check,300000);
        document.addEventListener('visibilitychange',check);
        return()=>{stop.abort();window.clearInterval(timer);document.removeEventListener('visibilitychange',check);};
    },[active]);

    function recordQuote(quote:{instrument:Market;eligible:boolean}){
        const checkedAt=Date.now();
        // A definitive quote for this day's reference close supersedes older suggestions.
        const validUntil=(Math.floor(checkedAt/86400000)+1)*86400000;
        setQuotes(previous=>({...previous,[quote.instrument]:{state:quote.eligible?'passed':'below',checkedAt,validUntil}}));
    }
    return {screens:currentCopperScreens(published,quotes,Date.now()),recordQuote};
}
