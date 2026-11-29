'use client';
import { useEffect, useRef, useState } from 'react';
import { Brand } from '../ui/brand';
import { api } from '../ui/settings';
import { Button } from '@/components/ui/button';
import styles from '../sign-in/sign-in.module.css';

export default function DeleteAccount() {
    const token=useRef(''), lock=useRef(false);
    const [state,setState]=useState<'loading'|'ready'|'invalid'|'deleted'>('loading');
    const [email,setEmail]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
    useEffect(()=>{
        let active=true;
        function openNextLink(){
            if(new URLSearchParams(window.location.hash.slice(1)).has('confirm')){
                active=false;
                token.current='';
                setState('loading');
                window.location.reload();
            }
        }
        window.addEventListener('hashchange',openNextLink);
        const received=new URLSearchParams(window.location.hash.slice(1)).get('confirm');
        if(received){
            token.current=received;
            window.history.replaceState(null,'',window.location.pathname);
        }
        if(!token.current){setState('invalid');setError('Open the deletion link from your email.');}
        else api('/api/account/delete',{action:'inspect-link',token:token.current})
            .then(result=>{if(active){setEmail(result.email);setState('ready');}})
            .catch(cause=>{if(active){setError(cause.message);setState('invalid');}});
        return ()=>{active=false;window.removeEventListener('hashchange',openNextLink);};
    },[]);
    async function confirmDeletion(){
        if(lock.current||state!=='ready'||!token.current||window.location.hash)return;
        lock.current=true;setBusy(true);setError('');
        try {
            const result=await api('/api/account/delete',{action:'confirm-link',token:token.current,understood:true});
            if(!result.deleted)throw Error('Deletion could not be confirmed. Check Settings before trying again.');
            token.current='';setEmail('');setState('deleted');
            try {localStorage.setItem('necessity-account-deleted',crypto.randomUUID());} catch { /* Other tabs also check their sessions. */ }
        } catch(cause){
            setError(cause instanceof Error?cause.message:'Deletion could not be confirmed. Please check Settings.');
            if([400,409].includes((cause as {status?:number})?.status??0))setState('invalid');
        } finally {lock.current=false;setBusy(false);}
    }
    return <div className="app-shell trial-app">
        <header className="topbar"><Brand/></header>
        <main className={styles.main}>
            <h1>{state==='deleted'?'Your account has been deleted':state==='invalid'?'Check your deletion link':'Confirm account deletion'}</h1>
            {state==='loading'&&<p className={styles.intro} role="status">Checking your link…</p>}
            {state==='ready'&&<>
                <p className={styles.intro}>Permanently delete the account for <strong>{email}</strong>? This removes its private predictions, settings and remaining copper, and signs it out on every device.</p>
                <div className={styles.form}>
                    <Button variant="destructive" disabled={busy} onClick={confirmDeletion}>{busy?'Deleting…':'Permanently delete my account'}</Button>
                    <Button variant="outline" disabled={busy} onClick={()=>window.location.replace('/')}>Keep my account</Button>
                </div>
            </>}
            {error&&<p role="alert" className={styles.error}>{error}</p>}
            {state==='invalid'&&<Button variant="outline" asChild><a href="/?view=settings">Return to Settings</a></Button>}
            {state==='deleted'&&<>
                <p className={styles.intro}>Your wallet and private predictions have been removed. You can create an account with a different verified email on this same network.</p>
                <div className={styles.form}><Button asChild><a href="/">Return to the main page</a></Button>
                    <Button variant="outline" asChild><a href="/sign-in">Create a different account</a></Button></div>
            </>}
        </main>
    </div>;
}
