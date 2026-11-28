'use client';
import { useEffect, useState } from 'react';
import { api } from '../ui/settings';
import { Brand } from '../ui/brand';
import { Button } from '@/components/ui/button';

export default function SignIn(){
    const [email,setEmail]=useState(''),[code,setCode]=useState(''),[sent,setSent]=useState(false);
    const [busy,setBusy]=useState(false),[error,setError]=useState(''),[enabled,setEnabled]=useState<boolean|null>(null);
    const [returnPath,setReturnPath]=useState('/');
    const [canSave,setCanSave]=useState(false),[savePreview,setSavePreview]=useState(false),[guestCopy,setGuestCopy]=useState<unknown>(null);
    useEffect(()=>{let active=true;
        if(new URLSearchParams(window.location.search).get('view')==='previous')setReturnPath('/?view=previous');
        api('/api/auth/email').then(d=>{if(active)setEnabled(d.configured===true);})
        .catch(()=>{if(active)setError('Sign-in availability could not be checked.');});
        api('/api/demo/preview').then(d=>{if(active)setCanSave(!!d.preview);}).catch(()=>{});return()=>{active=false;};},[]);
    async function submit(e:React.FormEvent){
        e.preventDefault();if(busy)return;setError('');setBusy(true);
        try{
            const response=await api('/api/auth/email',{action:sent?'verify':'request',email,code,savePreview});
            if(sent&&response.guestCopy)setGuestCopy(response.guestCopy);
            else if(sent)window.location.replace(returnPath);else setSent(true);
        }catch(e){setError(e instanceof Error?e.message:'Please try again.');}
        finally{setBusy(false);}
    }
    if(guestCopy)return <main className="app-shell"><Brand/><h1>You’re signed in</h1>
        <p>Your account already has a saved preview. You can download this browser’s separate forecast here.</p>
        <Button onClick={async()=>{const {downloadBlob}=await import('@/lib/client/export-pdf');downloadBlob(JSON.stringify(guestCopy,null,2),'necessity-browser-forecast.json','application/json');}}>Download this browser’s forecast</Button>
        <p><a href={returnPath}>Continue to my account</a></p></main>;
    return <main className="app-shell"><div className="page-title"><Brand/><h1>Sign up or sign in by email</h1>
        <p>{sent?'Enter the code sent to '+email+'. It works here for ten minutes.':'Verify your email to get two copper tokens for market research. Returning? Use the same email to open your existing wallet and forecasts.'}</p></div>
        {enabled===false?<p role="status">Email sign-in is temporarily unavailable. You can try one forecast from Explore and reopen it during this browser session.</p>:
        <form onSubmit={submit} className="trial-composer"><label className="field-label" htmlFor="login-email">Email address</label>
        <input id="login-email" name="email" type="email" required autoComplete="email" maxLength={254} value={email} readOnly={sent} onChange={e=>setEmail(e.target.value)}/>
        {canSave&&<label className="accept-line"><input type="checkbox" checked={savePreview} disabled={sent||busy} onChange={e=>setSavePreview(e.target.checked)}/>
        <span>Save this browser’s demo to my account. Choose this only if the forecast is yours. You can also download it from Previous predictions before leaving this session.</span></label>}
        {sent&&<><label htmlFor="login-code" className="field-label">Eight-digit code</label>
        <input id="login-code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={8} pattern="[0-9]{8}" required value={code} onChange={e=>setCode(e.target.value)}/></>}
        <Button className="calculate-button" disabled={busy||enabled===null}>{busy?'Please wait…':sent?'Verify email':'Send sign-in code'}</Button>
        {sent&&<button type="button" className="text-action" disabled={busy} onClick={()=>{setSent(false);setCode('');setError('');}}>Use another email or request a new code</button>}
        </form>}{error&&<p className="error" role="alert">{error}</p>}<p><a href="/">Back to Explore</a></p></main>;
}
