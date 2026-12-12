'use client';

import {useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import {meccaTime} from '@/lib/core/predictions';
import type {DemoWallet} from './copper-wallet';

export function WalletRefresh({wallet,refresh,onSuccess}:{wallet:DemoWallet;refresh:(signal:AbortSignal)=>Promise<DemoWallet|null>;onSuccess:()=>void}){
    const request=useRef<AbortController|null>(null);
    const [busy,setBusy]=useState(false),[status,setStatus]=useState('');
    useEffect(()=>()=>{request.current?.abort();request.current=null;},[]);

    async function check(){
        if(request.current)return;
        const controller=new AbortController();
        request.current=controller;
        setBusy(true);setStatus('Checking your balance, research and any due closing prices…');
        try{
            const next=await refresh(AbortSignal.any([controller.signal,AbortSignal.timeout(15_000)]));
            if(request.current!==controller)return;
            if(!next||next.email!==wallet.email){
                setStatus('Wallet refresh did not finish. Try again to check for updates.');
                return;
            }
            onSuccess();
            const sameBalance=next.available===wallet.available&&next.held===wallet.held&&next.consumed===wallet.consumed&&
                next.trialCopper?.available===wallet.trialCopper?.available&&next.trialCopper?.held===wallet.trialCopper?.held&&
                next.trialCopper?.used===wallet.trialCopper?.used;
            const time=next.asOf?' at '+meccaTime(next.asOf):'';
            const pending=next.forecasts.some(r=>r.status==='held'&&(r.maturesAt??r.forecast.maturesAt)<=(next.asOf??Date.now()));
            setStatus('Wallet checked'+time+'. '+(sameBalance?'Balance unchanged.':'Balance updated.')+' '+next.available+' regular copper available.'+
                (pending?' A closing price is still awaiting verification. We’ll check again automatically.':''));
        }catch{
            if(request.current===controller)setStatus('Wallet refresh did not finish. Try again to check for updates.');
        }finally{
            if(request.current===controller){request.current=null;setBusy(false);}
        }
    }
    return <div>
        <Button type="button" variant="outline" disabled={busy} aria-busy={busy} onClick={check}>{busy?'Refreshing wallet…':'Refresh wallet'}</Button>
        <p role="status" aria-atomic="true" className="muted-note">{status}</p>
    </div>;
}
