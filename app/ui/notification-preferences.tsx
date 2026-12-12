'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { noticePreferences } from '@/lib/server/notice-preferences';

type Settings=Awaited<ReturnType<typeof noticePreferences>>;
const options={
    ready:'When my forecast is ready',
    refund:'When copper returns to my wallet',
    result:'When a verified result uses copper',
    daily:'Daily progress while my copper is reserved',
    weekly:'Weekly reminder about my copper and its closing date',
    legacy:'Original emails for earlier receipts',
} as const;
type Change={kind:keyof typeof options;enabled:boolean}|{kind:'progressTime';time:string|null;zone:string|null};

export function NotificationPreferences({mailReady}:{mailReady:boolean}){
    const [settings,setSettings]=useState<Settings|null>(null);
    const savingRef=useRef(false);
    const [saving,setSaving]=useState(false),[info,setInfo]=useState('');
    const [loadAttempt,setLoadAttempt]=useState(0),prefix=useId();
    const [time,setTime]=useState(''),[zone,setZone]=useState('');
    useEffect(()=>{
        const controller=new AbortController();
        fetch('/api/demo/preferences',{cache:'no-store',signal:controller.signal})
        .then(async r=>{if(!r.ok)throw Error();return r.json() as Promise<Settings>;})
        .then(s=>{if(!controller.signal.aborted){
            setSettings(s);setTime(s.progressTime||'');setZone(s.progressZone||Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC');setInfo('');
        }})
        .catch(()=>{if(!controller.signal.aborted)setInfo('Could not load your email choices.');});
        return ()=>controller.abort();
    },[loadAttempt]);
    async function change(choice:Change){
        if(savingRef.current||!settings)return;
        savingRef.current=true;setSaving(true);setInfo('Saving email choice…');
        const previous=settings;
        if('enabled' in choice)setSettings({...settings,[choice.kind]:choice.enabled});
        try{
            const response=await fetch('/api/demo/preferences',{method:'POST',headers:{'Content-Type':'application/json'},
                body:JSON.stringify(choice)});
            if(!response.ok){
                const issue=await response.json() as {error?:string};
                throw Error(issue.error||'Could not save this choice.');
            }
            const updated=await response.json() as Settings;
            setSettings(updated);setInfo('Email choice saved.');
            if(choice.kind==='progressTime'){
                setTime(updated.progressTime||'');setZone(updated.progressZone||Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC');
            }
        }catch(error){setSettings(previous);setInfo(error instanceof Error?error.message:'Could not save this choice.');}
        finally{savingRef.current=false;setSaving(false);}
    }
    return <fieldset className="delivery-options"><legend>Email updates</legend>
        {settings?<><p className="muted-note">You can receive one forecast email at most every 24 hours, across all your forecasts. Check your wallet for updates at any time. Sign-in emails are separate from this limit. Delivery can take a few minutes.</p>
        {(Object.keys(options) as (keyof typeof options)[]).filter(k=>k!=='legacy'||settings.hasLegacy).map(k=>
            <label className="accept-line" key={k}><input type="checkbox" checked={settings[k]} disabled={saving||(!mailReady&&!settings[k])}
                onChange={event=>void change({kind:k,enabled:event.target.checked})}/><span>{options[k]}</span></label>)}
        {(settings.daily||settings.weekly)&&<div className="grid min-w-0 gap-2">
            <label className="field-label" htmlFor={prefix+'-time'}>Preferred progress email time (optional)</label>
            <input className="market-selector" type="time" id={prefix+'-time'} value={time} disabled={saving} onChange={e=>setTime(e.target.value)}/>
            <label className="field-label" htmlFor={prefix+'-zone'}>Time zone</label>
            <input className="market-selector" type="text" id={prefix+'-zone'} value={zone} placeholder="Asia/Riyadh" maxLength={70}
                disabled={saving} onChange={e=>setZone(e.target.value)} autoCapitalize="none" spellCheck={false}/>
            <p className="muted-note">Daily updates cover research and the wait for a verified close. Choose a local time to request dispatch at that minute. A missed time or the 24-hour limit can skip an update. Delivery to your inbox depends on your email provider.</p>
            <Button type="button" variant="outline" disabled={saving||!time||!zone.trim()||(time===settings.progressTime&&zone.trim()===settings.progressZone)}
                onClick={()=>void change({kind:'progressTime',time,zone:zone.trim()})}>Save preferred time</Button>
            {settings.progressTime&&<Button type="button" variant="outline" disabled={saving}
                onClick={()=>void change({kind:'progressTime',time:null,zone:null})}>Use default timing</Button>}
        </div>}
        {!mailReady&&<p className="muted-note">Email delivery is unavailable. You can still turn updates off.</p>}</>:
        !info?<p>Loading email choices…</p>:<button type="button" onClick={()=>setLoadAttempt(n=>n+1)}>Try again</button>}
        <p role="status" aria-live="polite">{info}</p>
    </fieldset>;
}
