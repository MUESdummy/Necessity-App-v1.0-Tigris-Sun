'use client';
import { useEffect, useState } from 'react';
import type { noticePreferences } from '@/lib/server/notice-preferences';

type Settings=Awaited<ReturnType<typeof noticePreferences>>;
const options={
    ready:'When my forecast is ready',
    refund:'When copper returns to my wallet',
    result:'When a verified result uses copper',
    weekly:'Weekly reminder about my copper and its closing date',
    legacy:'Original emails for earlier receipts',
} as const;
type Choice=keyof typeof options;

export function NotificationPreferences({mailReady}:{mailReady:boolean}){
    const [settings,setSettings]=useState<Settings|null>(null);
    const [saving,setSaving]=useState(false),[info,setInfo]=useState('');
    const [loadAttempt,setLoadAttempt]=useState(0);
    useEffect(()=>{
        const controller=new AbortController();
        fetch('/api/demo/preferences',{cache:'no-store',signal:controller.signal})
        .then(async r=>{if(!r.ok)throw Error();return r.json() as Promise<Settings>;})
        .then(s=>{if(!controller.signal.aborted){setSettings(s);setInfo('');}})
        .catch(()=>{if(!controller.signal.aborted)setInfo('Could not load your email choices.');});
        return ()=>controller.abort();
    },[loadAttempt]);
    async function change(kind:Choice,enabled:boolean){
        setSaving(true);setInfo('');
        try{
            const response=await fetch('/api/demo/preferences',{method:'POST',headers:{'Content-Type':'application/json'},
                body:JSON.stringify({kind,enabled})});
            if(!response.ok){
                const issue=await response.json() as {error?:string};
                throw Error(issue.error||'Could not save this choice.');
            }
            setSettings(await response.json() as Settings);setInfo('Email choice saved.');
        }catch(error){setInfo(error instanceof Error?error.message:'Could not save this choice.');}
        finally{setSaving(false);}
    }
    return <fieldset className="delivery-options"><legend>Email updates</legend>
        {settings?<><p className="muted-note">You can receive one forecast email at most every 24 hours, across all your forecasts. Check your wallet for updates at any time. Sign-in emails arrive when you request them.</p>
        {(Object.keys(options) as Choice[]).filter(k=>k!=='legacy'||settings.hasLegacy).map(k=>
            <label className="accept-line" key={k}><input type="checkbox" checked={settings[k]} disabled={saving||(!mailReady&&!settings[k])}
                onChange={event=>void change(k,event.target.checked)}/><span>{options[k]}</span></label>)}
        {!mailReady&&<p className="muted-note">Email delivery is unavailable. You can still turn updates off.</p>}</>:
        !info?<p>Loading email choices…</p>:<button type="button" onClick={()=>setLoadAttempt(n=>n+1)}>Try again</button>}
        <p role="status" aria-live="polite">{info}</p>
    </fieldset>;
}
