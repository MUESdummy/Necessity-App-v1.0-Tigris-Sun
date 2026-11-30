'use client';
import { useRef, useState } from 'react';
import { Mail, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, AlertDialogTrigger } from '@/components/ui/alert-dialog';
export async function api(path: string, value?: unknown, signal?: AbortSignal) {
    const r=await fetch(path,value===undefined?{cache:'no-store',signal}:{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});
    const data: any=await r.json().catch(()=>null);
    if(!r.ok||!data)throw Object.assign(new Error(data?.error||'The service could not complete that request. Refresh the account to check its status.'),{status:r.status,guestView:data?.guestView,code:data?.code,canOpenPrevious:data?.code==='DEMO_USED'&&data?.canOpenPrevious===true});
    return data;
}
export type Theme = 'light' | 'dark' | 'system';
export function applyTheme(theme: Theme) {
    const root=document.documentElement;
    root.dataset.theme=theme;
    root.classList.toggle('dark',theme==='dark'||(theme==='system'&&matchMedia('(prefers-color-scheme: dark)').matches));
    try { localStorage.setItem('necessity-theme',theme); } catch { /* Keep the choice for this visit. */ }
}
export function Settings({ balance, mailReady, emailAddress, theme, setTheme }: {
    balance:number;mailReady:boolean;emailAddress:string;theme:Theme;setTheme:(t:Theme)=>void;
}) {
    const [busy,setBusy]=useState(false),[error,setError]=useState('');
    const [dialog,setDialog]=useState(false),[sent,setSent]=useState(false);
    const lock=useRef(false);
    async function signOut(){
        setBusy(true);setError('');
        try {
            await api('/api/auth/email',{action:'logout'});
            try {localStorage.setItem('necessity-account-changed',crypto.randomUUID());} catch { /* Other tabs also check their sessions. */ }
            window.location.replace('/');
        }
        catch(e){setError(e instanceof Error?e.message:'Sign-out did not finish. Please try again.');setBusy(false);}
    }
    async function requestDeletion(){
        if(lock.current)return;
        lock.current=true;setBusy(true);setError('');
        try {
            const reply=await api('/api/account/delete',{action:'request',understood:true});
            if(!reply.sent)throw Error('Delivery is unconfirmed. Please try again.');
            setSent(true);
        } catch(e){setError(e instanceof Error?e.message:'The email could not be sent. Please try again.');}
        finally {lock.current=false;setBusy(false);}
    }
    return <section>
        <div className="page-title"><span className="eyebrow">MADE FOR YOU</span><h1>Settings</h1><p>A few choices. You stay in control.</p></div>
        <div className="settings-group"><h2>Appearance</h2><div className="setting-row"><div><strong>Theme</strong><p>Dark is the default. Choose System to follow your device.</p></div><Select value={theme} onValueChange={v => setTheme(v as Theme)}><SelectTrigger aria-label="Theme"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="dark">Dark</SelectItem><SelectItem value="system">System</SelectItem><SelectItem value="light">Light</SelectItem></SelectContent></Select></div></div>
        <div className="settings-group"><h2>Account and email</h2>{emailAddress?<><div className="setting-row"><div className="min-w-0"><strong><Mail size={16}/><span className="[overflow-wrap:anywhere]">Signed in as {emailAddress}</span></strong><p>{mailReady?'You can choose forecast-ready, reminder and outcome emails when you start copper research.':'Email updates are unavailable. Your copper forecasts and outcomes are saved in Previous predictions.'}</p></div></div>
            <p>To switch accounts on this device, verify the other email. People sharing your Wi-Fi have separate wallets and private predictions.</p>
            <div className="flex flex-wrap gap-2"><Button variant="outline" asChild><a href="/sign-in?view=settings">Switch account</a></Button>
            <Button variant="outline" disabled={busy} onClick={signOut}>Sign out</Button></div></>:<Button asChild variant="outline"><a href="/sign-in?view=settings">Sign up or sign in by email</a></Button>}{error&&!dialog&&<p role="alert">{error}</p>}</div>
        <div className="settings-group danger-zone"><h2>Delete account</h2>
            <p>Deletion permanently removes your private predictions, settings, regular copper and any trial copper. You can export your records first.</p>
            <p className="muted-note">A closed-account record prevents the same email from claiming the welcome copper again. Other accounts on this network keep their access.</p>
            {emailAddress?<AlertDialog open={dialog} onOpenChange={open=>{if(!busy){setDialog(open);setError('');if(open)setSent(false);}}}>
                <AlertDialogTrigger asChild><Button variant="outline"><Trash2/>Delete Necessity account</Button></AlertDialogTrigger>
                <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{sent?'Check your email':'Are you sure?'}</AlertDialogTitle>
                    <AlertDialogDescription>{sent?<>We sent a deletion link to <strong>{emailAddress}</strong>. Open it within ten minutes and choose whether to permanently delete your account. To keep your account, ignore the email.</>:<>Request a deletion link for <strong>{emailAddress}</strong>? Confirming on the linked page permanently deletes your history, your {balance} available regular copper and any trial copper.</>}</AlertDialogDescription></AlertDialogHeader>
                    {error&&<p role="alert" className="error">{error}</p>}
                    <AlertDialogFooter><AlertDialogCancel disabled={busy}>{sent?'Done':'Cancel'}</AlertDialogCancel>
                        {!sent&&<Button disabled={busy} onClick={requestDeletion}>{busy?'Sending…':'Send deletion email'}</Button>}
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>:<Button variant="outline" asChild><a href="/sign-in?view=settings">Sign in to delete your account</a></Button>}
        </div>
    </section>;
}
