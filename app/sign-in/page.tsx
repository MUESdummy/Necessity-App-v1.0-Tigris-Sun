'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { api } from '../ui/settings';
import { Brand } from '../ui/brand';
import { Button } from '@/components/ui/button';
import styles from './sign-in.module.css';

type LinkDetails = { email:string; currentEmail?:string };
const inspectLink=(token:string):Promise<LinkDetails>=>api('/api/auth/email',{action:'inspect-link',token});

export default function SignIn() {
    const [email,setEmail]=useState(''), [currentEmail,setCurrentEmail]=useState('');
    const [step,setStep]=useState<'email'|'sent'|'link'|'inspecting'>('email');
    const [busy,setBusy]=useState(false), [error,setError]=useState('');
    const [resendAfter,setResendAfter]=useState(0), [resent,setResent]=useState(false);
    const [pending,setPending]=useState(false);
    const [availability,setAvailability]=useState<'checking'|'ready'|'unavailable'|'unknown'>('checking');
    const [destination,setDestination]=useState<'previous'|'settings'>('previous');
    const returnPath='/?view='+destination;
    const [canSave,setCanSave]=useState(false), [savePreview,setSavePreview]=useState(false);
    const [guestCopy,setGuestCopy]=useState<unknown>(null);
    const linkToken=useRef(''), lock=useRef(false);
    useEffect(()=>{
        let active=true;
        const openNewLink=()=>{if(new URLSearchParams(window.location.hash.slice(1)).has('confirm'))window.location.reload();};
        window.addEventListener('hashchange',openNewLink);
        if(new URLSearchParams(window.location.search).get('view')==='settings')setDestination('settings');
        const received=new URLSearchParams(window.location.hash.slice(1)).get('confirm');
        if(received){
            linkToken.current=received;
            window.history.replaceState(null,'',window.location.pathname+window.location.search);
        }
        // Keep the token in memory. Opening the message only previews the intended account.
        const token=linkToken.current;
        if(token){
            setStep('inspecting');
            inspectLink(token).then(details=>{
                if(active){setEmail(details.email);setCurrentEmail(details.currentEmail||'');setStep('link');}
            }).catch(cause=>{if(active){setError(cause.message);setStep('email');linkToken.current='';}});
        }
        api('/api/auth/email').then(d=>{
            if(active){setAvailability(d.configured?'ready':'unavailable');setPending(!!d.pending);}
        }).catch(()=>{if(active)setAvailability('unknown');});
        api('/api/demo/preview').then(d=>{if(active)setCanSave(!!d.preview);}).catch(()=>{});
        return ()=>{active=false;window.removeEventListener('hashchange',openNewLink);};
    },[]);
    useEffect(()=>{
        if(!resendAfter)return;
        const timer=window.setTimeout(()=>setResendAfter(0),Math.max(0,resendAfter-Date.now()));
        return ()=>window.clearTimeout(timer);
    },[resendAfter]);

    async function authenticate(){
        if(lock.current||step==='inspecting')return;
        lock.current=true;setBusy(true);setError('');
        try {
            if(step!=='link'){
                setResent(false);
                const result=await api('/api/auth/email',{action:'request',email,savePreview,view:destination});
                if(result.sent!==true)throw Error('Please try requesting the sign-in link again.');
                setEmail(email.trim().toLowerCase());setResent(step==='sent');
                setResendAfter(Date.now()+60000);setStep('sent');
                return;
            }
            const result=await api('/api/auth/email',{action:'confirm-link',token:linkToken.current,switchFrom:currentEmail||undefined});
            if(result.signedIn!==true)throw Error('Please try confirming your email again.');
            try{localStorage.setItem('necessity-account-changed',crypto.randomUUID());}catch{ /* Other tabs recheck their sessions. */ }
            linkToken.current='';setEmail(result.email);
            if(result.guestCopy)setGuestCopy(result.guestCopy);
            else window.location.replace(returnPath);
        } catch(cause) {
            setError(cause instanceof Error?cause.message:'Please try again.');
            if(step==='sent'&&cause instanceof Error&&'status' in cause&&cause.status===429)setResendAfter(Date.now()+60000);
            if(step==='link'&&cause instanceof Error&&'status' in cause&&cause.status===409){
                // The browser session may have changed in another tab since inspection.
                try{const details=await inspectLink(linkToken.current);setCurrentEmail(details.currentEmail||'');}
                catch(recheck){setError(recheck instanceof Error?recheck.message:'Please request a fresh link.');}
            }
        } finally {lock.current=false;setBusy(false);}
    }
    function startAgain(){
        linkToken.current='';setStep('email');setEmail('');setCurrentEmail('');setError('');
        setPending(false);setResent(false);setResendAfter(0);setSavePreview(false);
    }

    return <div className="app-shell trial-app">
        <header className="topbar"><Brand/><div className="top-right"><a className={styles.back} href="/"><ArrowLeft size={16}/>Explore</a></div></header>
        <main className={styles.main}>
            <h1>{guestCopy?'You’re signed in':step==='link'?(currentEmail?'Switch accounts?':'Open your wallet'):step==='sent'?'Check your email':step==='inspecting'?'Checking your link…':'Sign up or sign in'}</h1>
            <p className={styles.intro}>{guestCopy?<>Signed in as <strong>{email}</strong>. Your account already has a saved preview. Download this browser’s forecast to keep a separate copy.</>:
                step==='link'?(currentEmail?<>This browser is signed in as <strong>{currentEmail}</strong>. This link opens <strong>{email}</strong>. Switching signs out the current account on this browser. Both wallets keep their forecasts and copper.</>:<>Sign in to this browser as <strong>{email}</strong>.</>):
                step==='sent'?<>Open <strong>Your Necessity sign-in link</strong> in the inbox for <strong>{email}</strong>. Follow the link and confirm the address. The link expires in ten minutes.</>:
                step==='inspecting'?'Looking up the account for this sign-in link.':
                'Verify your email to open your wallet with two regular copper tokens and one free demo trial copper. Returning? Use the same email to reopen your wallet. People sharing Wi-Fi can use their own emails.'}</p>
            {guestCopy?<div className={styles.form}>
                <Button variant="outline" onClick={async()=>{const {downloadBlob}=await import('@/lib/client/export-pdf');downloadBlob(JSON.stringify(guestCopy,null,2),'necessity-browser-forecast.json','application/json');}}>Download browser forecast</Button>
                <Button asChild><a href={returnPath}>Continue to my account <ArrowRight size={17}/></a></Button>
            </div>:step!=='inspecting'&&<form onSubmit={event=>{event.preventDefault();void authenticate();}} className={styles.form}>
                {step==='email'&&<>
                    {pending&&<p className={styles.status} role="status">A sign-in link is waiting in your inbox. You can also request a new one below.</p>}
                    <div className={styles.field}><label htmlFor="login-email">Email address</label>
                        <input id="login-email" name="email" type="email" required autoComplete="email" maxLength={254}
                            autoCapitalize="none" spellCheck={false} value={email} readOnly={busy} onChange={e=>setEmail(e.target.value)}/></div>
                    {canSave&&<label className={styles.check}><input type="checkbox" checked={savePreview} disabled={busy}
                        onChange={e=>setSavePreview(e.target.checked)}/><span>Save this browser’s free forecast to my account. Open the sign-in link in this browser to save it. Choose this only if the forecast is yours.</span></label>}
                    {availability==='unavailable'&&<p className={styles.status} role="status">Email links are temporarily unavailable. You can still <a href="/">explore a free forecast</a>.</p>}
                </>}
                {step==='sent'&&<div className={styles.deliveryHelp}>
                    <details><summary>Can’t find the email?</summary>
                        <p>Check Junk or Spam. If you used Apple’s Hide My Email, check the inbox that address forwards to.</p>
                    </details>
                    <p role="status">{resent?'We sent a new sign-in email. Use the latest link.':resendAfter?'You can request another email after one minute.':''}</p>
                </div>}
                {error&&<p className={styles.error} role="alert">{error}</p>}
                {step==='link'&&currentEmail&&<Button variant="outline" asChild><a href={returnPath} aria-disabled={busy} onClick={event=>{if(busy)event.preventDefault();}}>Keep current account</a></Button>}
                <Button className={styles.submit} type="submit" disabled={busy||(step==='sent'&&resendAfter>0)||(step==='email'&&(availability==='checking'||availability==='unavailable'))}>
                    {busy?'Please wait…':step==='link'?(currentEmail?'Switch account':'Confirm and open my wallet'):step==='sent'?'Resend sign-in link':'Send sign-in link'} <ArrowRight size={17}/></Button>
                {step!=='email'&&<button className={styles.change} type="button" disabled={busy} onClick={startAgain}>{step==='link'?'Request another sign-in link':'Use a different email'}</button>}
            </form>}
        </main>
    </div>;
}
