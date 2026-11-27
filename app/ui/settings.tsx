'use client';
import { useEffect, useState } from 'react';
import { Mail, Trash2, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel } from '@/components/ui/alert-dialog';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';
export async function api(path: string, value?: unknown) {
    const r=await fetch(path,value===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});
    const data: any=await r.json().catch(()=>null);
    if(!r.ok||!data)throw Object.assign(new Error(data?.error||'The service could not complete that request. Refresh the account to check its status.'),{status:r.status});
    return data;
}
export type Theme = 'light' | 'dark' | 'system';
export function applyTheme(theme: Theme) { try{localStorage.setItem('necessity-theme', theme);}catch{/* Appearance can still follow this session. */} document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)); }
export function Settings({ onboarded, balance, mailReady, emailAddress, onDeleted, theme, setTheme }: {
    onboarded:boolean;balance:number;mailReady:boolean;emailAddress:string;onDeleted:()=>void;theme:Theme;setTheme:(t:Theme)=>void;
}) {
    const [deleteReady,setDeleteReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
    const [challenge,setChallenge]=useState(''),[typedEmail,setTypedEmail]=useState(''),[phrase,setPhrase]=useState('');
    const [dialog,setDialog]=useState(false),[understood,setUnderstood]=useState(false),[sent,setSent]=useState(false),[code,setCode]=useState('');
    useEffect(()=>{if(!onboarded)return;let active=true;api('/api/settings').then(d=>{if(active)setDeleteReady(d.deletionConnected);}).catch(()=>{});return()=>{active=false;};},[onboarded]);
    async function deletion() { setBusy(true); setError(''); try {
        const d = await api('/api/account/delete', { action: sent || challenge ? 'confirm' : 'request', understood, code, challenge, email:typedEmail, phrase });
        if (d.deleted) {
            setDialog(false);
            try { localStorage.removeItem('necessity-theme'); } catch { /* Device storage may be disabled. */ }
            onDeleted();
        }
        else if (d.mode==='session') setChallenge(d.challenge);
        else if (d.sent)
            setSent(true);
    }
    catch (e) {
        setError((e as Error).message);
    }
    finally {
        setBusy(false);
    } }
    return <section><div className="page-title"><span className="eyebrow">MADE FOR YOU</span><h1>Settings</h1><p>A few choices. You stay in control.</p></div>
 <div className="settings-group"><h2>Appearance</h2><div className="setting-row"><div><strong>Theme</strong><p>Follow your device or choose your own.</p></div><Select value={theme} onValueChange={v => setTheme(v as Theme)}><SelectTrigger aria-label="Theme"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="system">System default</SelectItem><SelectItem value="light">Light</SelectItem><SelectItem value="dark">Dark</SelectItem></SelectContent></Select></div></div>
 <div className="settings-group"><h2>Account and email</h2>{emailAddress?<><div className="setting-row"><div><strong><Mail size={16}/>Verified sign-in email</strong><p>{emailAddress}</p><p>{mailReady?'You can choose reminder and result emails when confirming an eligible forecast.':'Email delivery is unavailable. Choose wallet delivery when saving a forecast.'}</p></div></div><Button variant="outline" asChild><a href="/signout-with-chatgpt?return_to=%2F" target="_top">Sign out</a></Button></>:<Button asChild variant="outline"><a href="/signin-with-chatgpt?return_to=%2F" target="_top">Sign in with ChatGPT</a></Button>}</div>
 <div className="settings-group"><h2>Sign-in security</h2><p>ChatGPT verifies your identity. Manage your sign-in method and multi-factor authentication there.</p><Button asChild variant="outline"><a href="https://help.openai.com/en/articles/7967234-managing-multi-factor-authentication-mfa" target="_blank" rel="noopener noreferrer">Manage sign-in security <ExternalLink /></a></Button></div>
 <div className="settings-group danger-zone"><h2>Delete account</h2><p>Your private prediction history, settings and unused trial credits will be deleted. Export your records first.</p><p className="muted-note">A closed-wallet record prevents this sign-in from claiming a second grant. Your ChatGPT account stays active.</p><Button variant="outline" disabled={!onboarded} onClick={() => { setDialog(true); setError(''); setSent(false); setCode(''); setUnderstood(false); setPhrase(''); setTypedEmail(''); setChallenge(''); }}><Trash2 />Delete Necessity account</Button></div>
 <AlertDialog open={dialog} onOpenChange={setDialog}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete your Necessity account?</AlertDialogTitle><AlertDialogDescription>This removes your private prediction history and settings. Your wallet holds {balance} trial copper; all balances will be lost. This action cannot be undone.</AlertDialogDescription></AlertDialogHeader><label className="accept-line"><input type="checkbox" checked={understood} onChange={e=>setUnderstood(e.target.checked)} disabled={busy}/><span>I understand my wallet and every remaining credit will be destroyed.</span></label>
 {!sent&&!challenge&&<p className="muted-note">{deleteReady?'Continue to receive a one-time code at your verified email.':'Continue to confirm deletion in this signed-in session.'}</p>}
 {challenge&&<><p>For this wallet only, type your verified email and the word DELETE. This confirmation expires in five minutes.</p>
 <label>Verified sign-in email<input type="email" value={typedEmail} onChange={e=>setTypedEmail(e.target.value)} autoComplete="off" /></label>
 <label>Type DELETE<input value={phrase} onChange={e=>setPhrase(e.target.value)} autoComplete="off" spellCheck={false} /></label></>}{sent && <><p className="muted-note">Enter the code sent to {emailAddress}. It expires in 10 minutes.</p><InputOTP maxLength={6} pattern="[0-9]*" value={code} onChange={setCode} aria-label="Email deletion confirmation code"><InputOTPGroup>{Array.from({ length: 6 }, (_, i) => <InputOTPSlot key={i} index={i}/>)}</InputOTPGroup></InputOTP></>}{error && <p className="error" role="alert">{error}</p>}<AlertDialogFooter><AlertDialogCancel disabled={busy}>Keep my account</AlertDialogCancel><Button variant="destructive" disabled={busy || !understood || (sent && code.length !== 6) || (!!challenge && (phrase!=='DELETE'||typedEmail.trim().toLowerCase()!==emailAddress.trim().toLowerCase()))} onClick={deletion}>{busy ? 'Please wait…' : (sent || challenge) ? 'Permanently delete' : 'Continue to confirmation'}</Button></AlertDialogFooter></AlertDialogContent></AlertDialog>
 </section>;
}
