'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { api } from '../ui/settings';
import { Brand } from '../ui/brand';
import { Button } from '@/components/ui/button';
import styles from './sign-in.module.css';

export default function SignIn() {
    const [email,setEmail]=useState(''), [code,setCode]=useState('');
    const [step,setStep]=useState<'email'|'sent'|'resume'|'link'>('email');
    const [busy,setBusy]=useState(false), [error,setError]=useState('');
    const [resendAfter,setResendAfter]=useState(0), [resent,setResent]=useState(false);
    const [availability,setAvailability]=useState<'checking'|'ready'|'unavailable'|'unknown'>('checking');
    const returnPath='/?view=previous';
    const [canSave,setCanSave]=useState(false), [savePreview,setSavePreview]=useState(false);
    const [guestCopy,setGuestCopy]=useState<unknown>(null);
    const linkToken=useRef('');
    const emailInput=useRef<HTMLInputElement>(null);
    const codeInput=useRef<HTMLInputElement>(null), lock=useRef(false);
    const verifying=step!=='email';
    useEffect(()=>{
        let active=true;
        const fragment=new URLSearchParams(window.location.hash.slice(1));
        const received=fragment.get('confirm');
        if(received){
            linkToken.current=received;
            window.history.replaceState(null,'',window.location.pathname+window.location.search);
        }
        // Keep the token in component memory only. Inspecting a link cannot create a session.
        const token=linkToken.current;
        if(token)api('/api/auth/email',{action:'inspect-link',token}).then(d=>{
            if(active){setEmail(d.email);setStep('link');}
        }).catch(cause=>{if(active){setError(cause.message);linkToken.current='';}});
        api('/api/auth/email').then(d=>{
            if(!active)return;
            setAvailability(d.configured?'ready':'unavailable');
            if(d.pending&&!token)setStep('resume');
        }).catch(()=>{if(active)setAvailability('unknown');});
        api('/api/demo/preview').then(d=>{if(active)setCanSave(!!d.preview);}).catch(()=>{});
        return ()=>{active=false;};
    },[]);
    useEffect(()=>{if(step==='sent')codeInput.current?.focus();},[step]);
    useEffect(()=>{
        if(!resendAfter)return;
        const timer=window.setTimeout(()=>setResendAfter(0),Math.max(0,resendAfter-Date.now()));
        return ()=>window.clearTimeout(timer);
    },[resendAfter]);
    async function authenticate(action:'request'|'verify'|'confirm-link') {
        if(lock.current)return;
        lock.current=true;setBusy(true);setError('');
        if(action==='request')setResent(false);
        try {
            const payload=action==='confirm-link'?{action,token:linkToken.current}:{action,email,code:action==='verify'?code:undefined,savePreview};
            const result=await api('/api/auth/email',payload);
            if(action==='request'){
                if(result.sent!==true)throw Error('Please try requesting the verification email again.');
                setResent(step!=='email');
                setResendAfter(Date.now()+60000);
                setCode('');
                setStep('sent');
                codeInput.current?.focus();
            } else {
                if(result.signedIn!==true)throw Error('Please try confirming your email again.');
                if(result.guestCopy)setGuestCopy(result.guestCopy);
                else window.location.replace(returnPath);
            }
        } catch (cause) {setError(cause instanceof Error?cause.message:'Please try again.');}
        finally {lock.current=false;setBusy(false);}
    }
    return <div className="app-shell trial-app">
        <header className="topbar"><Brand/><div className="top-right"><a className={styles.back} href="/"><ArrowLeft size={16}/>Explore</a></div></header>
        <main className={styles.main}>
            <h1>{guestCopy?'You’re signed in':step==='link'?'Open your wallet':verifying?'Check your email':'Sign up or sign in'}</h1>
            <p className={styles.intro}>{guestCopy?'Your account already has a saved preview. Download this browser’s forecast to keep a separate copy.':
                step==='link'?<>Continue to your account as <strong>{email}</strong>.</>:
                step==='sent'?<>Look for <strong>Your Necessity sign-in code</strong> in the inbox for <strong>{email}</strong>. Tap <strong>Confirm my email</strong> in that message, or enter its five-character code here. Both expire in ten minutes.</>:
                step==='resume'?'Enter the address and code you used in this browser. Use the same preview choice you made when you requested the code.':
                'New here? Verify your email to get two copper tokens. Returning? Use the same email to open your wallet and previous predictions.'}</p>
            {guestCopy?<div className={styles.form}>
                <Button variant="outline" onClick={async()=>{const {downloadBlob}=await import('@/lib/client/export-pdf');downloadBlob(JSON.stringify(guestCopy,null,2),'necessity-browser-forecast.json','application/json');}}>Download browser forecast</Button>
                <Button asChild><a href={returnPath}>Continue to my account <ArrowRight size={17}/></a></Button>
            </div>:<form onSubmit={event=>{event.preventDefault();void authenticate(step==='link'?'confirm-link':verifying?'verify':'request');}} className={styles.form}>
                {(step==='email'||step==='resume')&&<div className={styles.field}><label htmlFor="login-email">Email address</label>
                    <input ref={emailInput} id="login-email" name="email" type="email" required autoComplete="email" maxLength={254}
                        autoCapitalize="none" spellCheck={false} value={email} readOnly={busy} onChange={e=>setEmail(e.target.value)}/></div>}
                {(step==='sent'||step==='resume')&&<div className={styles.field}><label htmlFor="login-code">Verification code</label>
                    <input ref={codeInput} id="login-code" className={styles.code} name="code" type="text" autoCapitalize="characters"
                        autoComplete="one-time-code" inputMode="text" spellCheck={false} required maxLength={8}
                        pattern="[a-zA-Z0-9]{5}|[0-9]{8}" aria-describedby="code-help" value={code}
                        onChange={e=>setCode(e.target.value.toUpperCase())}/>
                    <p id="code-help">{step==='resume'?'Use the code exactly as it appears in your email.':'If the link opens in another browser, enter the code here instead.'}</p></div>}
                {canSave&&(step==='email'||step==='resume')&&<label className={styles.check}><input type="checkbox" checked={savePreview} disabled={busy}
                    onChange={e=>setSavePreview(e.target.checked)}/><span>Save this browser’s free forecast to my account. Choose this only if the forecast is yours.</span></label>}
                {availability==='unavailable'&&!verifying&&<p className={styles.status} role="status">Email codes are temporarily unavailable. You can still <a href="/">explore a free forecast</a>.</p>}
                {error&&<p className={styles.error} role="alert">{error}</p>}
                <Button className={styles.submit} type="submit" disabled={busy||(!verifying&&(availability==='checking'||availability==='unavailable'))}>
                    {busy?'Please wait…':step==='link'?'Confirm and open my wallet':verifying?'Verify email':'Send sign-in code'} <ArrowRight size={17}/></Button>
                {(step==='sent'||step==='resume')&&<div className={styles.deliveryHelp}>
                    <details><summary>Can’t find the email?</summary>
                        <p>Check Junk or Spam. If you used Apple’s Hide My Email, check the inbox that address forwards to. Apple sends its own notice when it creates the address. Look for the separate email titled <strong>Your Necessity sign-in code</strong>.</p>
                    </details>
                    <button className={styles.change} type="button" disabled={busy||resendAfter>0} onClick={()=>{
                        if(step==='resume' && !emailInput.current?.reportValidity())return;
                        void authenticate('request');
                    }}>Resend verification email</button>
                    <p role="status">{resent?'A new verification email was requested. Use the newest link or code.':resendAfter?'You can request another email after one minute.':''}</p>
                </div>}
                {verifying&&<button className={styles.change} type="button" disabled={busy} onClick={()=>{linkToken.current='';setStep('email');setEmail('');setCode('');setError('');setResent(false);setResendAfter(0);}}>{step==='link'?'Back to sign-in':'Use a different email'}</button>}
            </form>}
        </main>
    </div>;
}
