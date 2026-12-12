'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Brand, Coin } from './ui/brand';
import { Settings, api, applyTheme, type Theme } from './ui/settings';
import { PreviousPredictions } from './ui/history';
import { MarketCheck } from './ui/market-check';
import { Method } from './ui/method';
import {ForecastErrorMessage} from './ui/forecast-error-message';
import { TrialResult } from './ui/trial-result';
import { EntResult } from './ui/ent-result';
import { EventDesk } from './ui/event-desk';
import { CommodityDesk } from './ui/commodity-desk';
import {HeldMarketUpdate} from './ui/held-market-update';
import {outcomeVenue} from '@/lib/core/forecast-outcome';
import { WeatherDesk } from './ui/weather-desk';
import { SkyDesk } from './ui/sky-desk';
import { EconomicDesk } from './ui/economic-desk';
import { GuestCompletion, PreviewAccess, type PreviewStatus } from './ui/preview-access';
import { DemoPreviewHistory } from './ui/demo-preview-history';
import { GeopoliticalDesk } from './ui/geopolitical-desk';
import {MarketSourceStatus} from './ui/market-source-status';
import {useCopperScreens} from './ui/use-copper-screens';
import {copperScreenLabels,type CopperScreens} from '@/lib/core/copper-availability';
import { marketForecastUnavailable } from '@/lib/core/option-accuracy';
import { ENT_BUNDLE } from '@/lib/core/ent-bundle';
import {EvidenceScope,LiveEvidence} from './ui/live-evidence';
import {WalletRefresh} from './ui/wallet-refresh';
import {createWalletReader} from './ui/wallet-reader';
import {ForecastCutoff,MarketWindowChoice} from './ui/forecast-cutoff';
import { BranchPicker, MarketInterests, appRepository, interests, branches, closeLabel, horizonLabel, type Branch, type Interest } from './ui/market-interests';
import { WalletOverview, ClosingCountdown, CopperTerms, CopperResearchTerms, CopperJobCard, CopperEvidence, CopperReserved, QuoteReview, ReceiptStatus, receiptStatusLabel, type Delivery, type CopperFunding, type DemoQuote, type DemoWallet } from './ui/copper-wallet';
import { isEnt, isForecast, type Forecast } from '@/lib/core/forecast-result';
import { MARKETS, marketField, type Market } from '@/lib/core/forecast-markets';
import { HORIZON } from '@/lib/core/market-horizon';
import { marketCatalog } from '@/lib/core/market-catalog';
import { meccaTime, type PredictionRecord } from '@/lib/core/predictions';

type Session = 'loading'|'anonymous'|'verified'|'error';
type WorkspaceView = 'predict'|'previous'|'settings'|'method';
type Action = 'enroll'|'explore'|'confirm';

export default function Workspace({initialField='',initialBranch='',initialView='predict',initialScreens}:{initialScreens?:CopperScreens;initialField?:Interest|'';initialBranch?:Branch|'';initialView?:WorkspaceView}){
    const [wallet,setWallet]=useState<DemoWallet|null>(null),[session,setSession]=useState<Session>('loading');
    const [checkError,setCheckError]=useState(''),[hidden,setHidden]=useState(false);
    const revision=useRef(0), owner=useRef<string|undefined>(undefined), checkingIdentity=useRef(false);
    const guestView=useRef<string|undefined>(undefined);
    const [generation,setGeneration]=useState(0);
    const [progressError,setProgressError]=useState('');
    const pending=wallet?.jobs?.some(job=>job.status==='researching')??false;
    const [readWallet]=useState(()=>createWalletReader(api));
    const refresh=useCallback(async(signal?:AbortSignal,mode:'read'|'settle'='read')=>{
        if(mode==='settle'&&checkingIdentity.current)return null;
        const prior=revision.current;
        const current=++revision.current;
        checkingIdentity.current=true;
        function selectOwner(email:string,view?:string) {
            if(owner.current!==undefined&&(owner.current!==email||guestView.current!==view))setGeneration(n=>n+1);
            owner.current=email;guestView.current=view;
        }
        try {
            const data=await readWallet(prior,mode,signal);
            if(current!==revision.current||signal?.aborted)return null;
            selectOwner(data.email);setCheckError('');setProgressError('');setWallet(data);setSession('verified');return data;
        } catch(err){
            if(current!==revision.current||signal?.aborted)return null;
            const failure=err as Error&{status?:number;guestView?:string};
            if(signal&&(!failure.status||failure.status>=500||failure.status===408||failure.status===429)){
                setProgressError('We could not refresh your wallet. Try again.');return null;
            }
            selectOwner('',failure.guestView);setWallet(null);
            if(failure.status===401){setSession('anonymous');setCheckError('');}
            else {setSession('error');setCheckError(failure.message);}
            return null;
        }finally {
            if(current===revision.current){checkingIdentity.current=false;setHidden(false);}
        }
    },[readWallet]);
    const updateWallet=useCallback((next:DemoWallet)=>{
        if(document.hidden)return;
        // A reservation may finish while this tab is rechecking a changed login.
        // Read again after the commit so the active session sees its own latest balance.
        if(checkingIdentity.current||next.email!==owner.current){void refresh();return;}
        revision.current++;
        setWallet(next);setProgressError('');
    },[refresh]);
    useEffect(()=>{
        let active=true,polling=false;
        queueMicrotask(()=>{if(active)void refresh();});
        // A native interest link also works while the interactive UI downloads.
        // Drop the public navigation hint so a copied or reopened home starts clean.
        if(new URLSearchParams(window.location.search).has('field'))window.history.replaceState(window.history.state,'','/');
        // Recheck the verified account before restoring a backgrounded or cached private view.
        function conceal(){revision.current++;checkingIdentity.current=false;setHidden(true);}
        function foreground(){if(!document.hidden&&!checkingIdentity.current){setHidden(true);void refresh();}}
        function visibility(){if(document.hidden)conceal();else foreground();}
        function restore(e:PageTransitionEvent){if(e.persisted){conceal();foreground();}}
        function accountChanged(event:StorageEvent){
            if(event.key==='necessity-account-deleted'||event.key==='necessity-account-changed'){
                conceal();setGeneration(n=>n+1);foreground();
            }
        }
        document.addEventListener('visibilitychange',visibility);
        window.addEventListener('focus',foreground);
        window.addEventListener('pageshow',restore);
        window.addEventListener('pagehide',conceal);
        window.addEventListener('storage',accountChanged);
        // Detect revocation on another device even when this window stays open.
        const timer=window.setInterval(async()=>{
            if(owner.current===undefined||document.hidden||checkingIdentity.current||polling)return;
            const current=revision.current;
            polling=true;
            try {
                const identity=await api('/api/demo?identity=1');
                if(active&&current===revision.current&&identity.email!==owner.current){conceal();foreground();}
            } catch(error) {
                const failure=error as {status?:number;guestView?:string};
                if(active&&current===revision.current&&failure.status===401&&(owner.current!==''||guestView.current!==failure.guestView)){conceal();foreground();}
            } finally {polling=false;}
        },30000);
        return()=>{
            active=false;
            document.removeEventListener('visibilitychange',visibility);
            window.removeEventListener('focus',foreground);
            window.removeEventListener('pageshow',restore);
            window.removeEventListener('pagehide',conceal);
            window.removeEventListener('storage',accountChanged);
            window.clearInterval(timer);
        };
    },[refresh]);
    useEffect(()=>{
        if(!pending||session!=='verified'||hidden)return;
        let active=true,timer=0;
        const advance=async()=>{
            if(document.hidden||!active)return;
            if(checkingIdentity.current){timer=window.setTimeout(advance,2000);return;}
            const current=revision.current;
            let delay=2000;
            try {
                const next:DemoWallet=await api('/api/demo',{action:'advance'});
                if(active&&current===revision.current){
                    if(next.email!==owner.current){void refresh();return;}
                    updateWallet(next);
                }
            } catch(err) {
                if(active&&current===revision.current){
                    if((err as {status?:number}).status===401){void refresh();return;}
                    setProgressError('The latest research update is unavailable. Your request is saved. We’ll check again automatically.');
                }
                delay=30000;
            }
            if(active)timer=window.setTimeout(advance,delay);
        };
        timer=window.setTimeout(advance,300);
        return()=>{active=false;window.clearTimeout(timer);};
    },[pending,session,hidden,refresh,updateWallet]);
    const nextClose=wallet?.forecasts.filter(r=>r.status==='held').reduce((earliest,r)=>Math.min(earliest,r.maturesAt??r.forecast.maturesAt),Infinity)??Infinity;
    useEffect(()=>{
        if(!Number.isFinite(nextClose)||session!=='verified'||hidden)return;
        let active=true,timer=0;
        const poll=async()=>{
            if(!active||document.hidden)return;
            const current=revision.current;
            if(Date.now()>=nextClose&&!checkingIdentity.current){
                try {
                    const next=await readWallet(current,'settle');
                    if(active&&current===revision.current)updateWallet(next);
                } catch(err) {
                    if(active&&current===revision.current&&(err as {status?:number}).status===401){void refresh();return;}
                    if(active&&current===revision.current)setProgressError('Closing price verification is pending. Your copper stays reserved until the original source confirms the close.');
                }
            }
            if(active)timer=window.setTimeout(poll,Math.min(60000,Math.max(1000,nextClose-Date.now()>0?nextClose-Date.now():60000)));
        };
        timer=window.setTimeout(poll,Math.min(60000,Math.max(0,nextClose-Date.now())));
        return()=>{active=false;window.clearTimeout(timer);};
    },[session,hidden,nextClose,readWallet,refresh,updateWallet]);
    return <div hidden={hidden}><Desk key={generation} initialScreens={initialScreens} initialField={generation===0?initialField:''} initialBranch={generation===0?initialBranch:''} initialView={generation===0?initialView:'predict'} wallet={wallet} session={session} accountError={checkError} progressError={progressError} refresh={refresh} updateWallet={updateWallet}/></div>;
}

function Desk({initialField,initialBranch,initialView,initialScreens,wallet,session,accountError,progressError,refresh,updateWallet}:{initialScreens?:CopperScreens;initialField:Interest|'';initialBranch:Branch|'';initialView:WorkspaceView;wallet:DemoWallet|null;session:Session;accountError:string;progressError:string;refresh:(signal?:AbortSignal,mode?:'read'|'settle')=>Promise<DemoWallet|null>;updateWallet:(w:DemoWallet)=>void}){
    const [interactive,setInteractive]=useState(false);
    const [view,setView]=useState<string>(initialView),[field,setField]=useState<Interest|''>(initialField),[asset,setAsset]=useState<Market|''>('');
    const [branch,setBranch]=useState<Branch|''>(initialBranch);
    const [theme,setTheme]=useState<Theme>('dark'),[markets,setMarkets]=useState(()=>marketCatalog());
    const [rankingStatus,setRankingStatus]=useState<'loading'|'available'|'unavailable'>('loading'),[rankingAttempt,setRankingAttempt]=useState(0);
    const [records,setRecords]=useState<PredictionRecord[]>([]),[recordError,setRecordError]=useState('');
    const [reservationOpen,setReservationOpen]=useState(false),[reservationError,setReservationError]=useState('');
    const [chosenWindow,setChosenWindow]=useState<typeof HORIZON|null>(null);
    const [domainCopper,setDomainCopper]=useState(false);
    const [funding,setFunding]=useState<CopperFunding>('regular');
    const quoteRequest=useRef<AbortController|null>(null);
    const reviewReturnFocus=useRef<'copper-window'|'market-selector'|null>(null);
    useLayoutEffect(()=>{
        if(reservationOpen||!reviewReturnFocus.current)return;
        document.getElementById(reviewReturnFocus.current)?.focus();
        reviewReturnFocus.current=null;
    },[asset,reservationOpen]);
    const [quote,setQuote]=useState<DemoQuote|null>(null),[accepted,setAccepted]=useState(false);
    const [currentResultId,setCurrentResultId]=useState<string|null>(null);
    const [review,setReview]=useState<Forecast|null>(null),[busy,setBusy]=useState<Action|null>(null),[error,setError]=useState<string|Error>('');
    const [elapsed,setElapsed]=useState(0);
    const lock=useRef(false),mounted=useRef(true);
    const [preview,setPreview]=useState<PreviewStatus|null>(null),[previewCheckFailed,setPreviewCheckFailed]=useState(false);
    const [previewAttempt,retryPreview]=useState(0);
    const previewRevision=useRef(0),previewNotice=useRef<HTMLDivElement>(null);
    const recordUsed=useCallback((readable:boolean)=>{
        previewRevision.current++;
        setPreview({used:true,canOpenPrevious:readable});
        try{localStorage.setItem('necessity-preview-changed',crypto.randomUUID());}catch{/* Other tabs also recheck on focus. */}
        if(!document.hidden)requestAnimationFrame(()=>previewNotice.current?.focus());
    },[]);
    useEffect(()=>{
        if(session!=='anonymous'&&session!=='verified')return;
        let active=true,pending=false,changedDuringCheck=false;
        function check(changed=false){
            if(pending){if(changed)changedDuringCheck=true;return;}
            if(document.hidden)return;
            pending=true;
            const current=++previewRevision.current;
            api('/api/demo/preview?status=1').then((next:PreviewStatus)=>{
                if(active&&current===previewRevision.current){setPreview(next);setPreviewCheckFailed(false);}
            }).catch(()=>{if(active&&current===previewRevision.current)setPreviewCheckFailed(true);})
            .finally(()=>{
                pending=false;
                if(active&&changedDuringCheck){changedDuringCheck=false;check();}
            });
        }
        const resume=()=>check(document.hidden);
        function onStorage(event:StorageEvent){if(event.key==='necessity-preview-changed')check(true);}
        check();
        window.addEventListener('focus',resume);
        document.addEventListener('visibilitychange',resume);
        window.addEventListener('storage',onStorage);
        return()=>{
            active=false;
            window.removeEventListener('focus',resume);
            document.removeEventListener('visibilitychange',resume);
            window.removeEventListener('storage',onStorage);
        };
    },[session,previewAttempt]);
    const canRequestPreview=(session==='anonymous'||session==='verified')&&preview?.used===false;
    const guest=session==='anonymous';
    const [older,setOlder]=useState<DemoWallet|null>(null),[loadingOlder,setLoadingOlder]=useState(false),[archiveError,setArchiveError]=useState('');
    const historyRequest=useRef(0);
    const activity=older?.email===wallet?.email&&older?older:wallet;
    const activeJob=activity?.jobs?.find(job=>job.status==='researching');
    const selected=wallet?.forecasts.find(r=>r.id===review?.id)??older?.forecasts.find(r=>r.id===review?.id);
    async function loadPage(page:number){
        const current=++historyRequest.current;
        if(!page){setOlder(null);setArchiveError('');setLoadingOlder(false);return;}
        setLoadingOlder(true);setArchiveError('');
        try{
            const history:DemoWallet=await api('/api/demo?page='+page);
            if(!mounted.current||current!==historyRequest.current)return;
            if(history.email===wallet?.email)setOlder(history);
            else void refresh();
        }catch(err){if(mounted.current&&current===historyRequest.current)setArchiveError((err as Error).message);}
        finally{if(mounted.current&&current===historyRequest.current)setLoadingOlder(false);}
    }
    const [confirmation,setConfirmation]=useState<{id:string;email:string}|null>(null);
    const confirmedItem=confirmation&&confirmation.email===wallet?.email
        ?wallet.jobs.find(job=>job.id===confirmation.id)??wallet.forecasts.find(receipt=>receipt.id===confirmation.id)
        :null;
    const [readyId,setReadyId]=useState('');
    const priorJobs=useRef(new Set<string>());
    const readyReceipt=wallet?.forecasts.find(receipt=>receipt.id===readyId);
    useEffect(()=>{
        const finished=wallet?.forecasts.find(receipt=>priorJobs.current.has(receipt.id));
        if(finished)setReadyId(finished.id);
        priorJobs.current=new Set(wallet?.jobs?.filter(job=>job.status==='researching').map(job=>job.id));
    },[wallet]);
    const financialField=field==='markets'&&(branch==='etfs'||branch==='equities'||branch==='crypto')?branch:null;
    const financial=!!financialField;
    const {screens,recordQuote}=useCopperScreens((field==='markets'||domainCopper)&&view==='predict',initialScreens);
    const specialized=field==='events'||branch==='commodities';
    const choices=markets.filter(m=>financialField===m.group);
    const allMarketsScreenedOut=markets.length>0&&markets.every(market=>{
        const state=screens[market.symbol]?.state;
        return state==='below'||state==='low-turnover'||state==='short-history';
    });
    const unverified=markets.filter(m=>!screens[m.symbol]||['awaiting-check','unavailable'].includes(screens[m.symbol]!.state)).length;
    const incompleteScreen=markets.length>unverified&&unverified>0&&!markets.some(m=>screens[m.symbol]?.state==='passed');
    const qualifiedChoices=choices.filter(m=>screens[m.symbol]?.state==='passed');
    const otherChoices=choices.filter(m=>screens[m.symbol]?.state!=='passed');
    const alternativesOutsideGroup=qualifiedChoices.length===0?markets.filter(m=>m.group!==financialField&&screens[m.symbol]?.state==='passed'):[];
    function marketOptions(items:typeof choices,showGroup=false){
        return items.map(m=>{
            const screen=screens[m.symbol];
            const lastTurnover=!screen&&m.turnoverCheck
                ? ' · '+(m.turnoverCheck.meetsMinimum?'Met turnover minimum':'Below turnover minimum')+' on '+m.turnoverCheck.checkedOn : '';
            return <option key={m.symbol} value={m.symbol}>{m.name} ({m.symbol}){showGroup?' · '+branches[m.group].title:''} · {screen?copperScreenLabels[screen.state]:'Check eligibility'}{lastTurnover}</option>;
        });
    }
    const selectedMarket=choices.find(m=>m.symbol===asset);
    const turnoverCheck=selectedMarket?.turnoverCheck;
    const screen=asset?screens[asset]:undefined;
    const previouslyShortHistory=screen?screen.state==='short-history':!!asset&&marketForecastUnavailable(asset);
    function changeTheme(t:Theme){setTheme(t);applyTheme(t);}
    useEffect(()=>{
        mounted.current=true;
        function syncPreference(){
            if(!mounted.current)return;
            setInteractive(true);
            const initial=document.documentElement.dataset.theme;
            setTheme(initial==='light'||initial==='system'?initial:'dark');
        }
        queueMicrotask(syncPreference);
        return()=>{mounted.current=false;quoteRequest.current?.abort();quoteRequest.current=null;};
    },[]);
    const showEtfs=financialField==='etfs';
    useEffect(()=>{
        if(!showEtfs)return;
        let active=true;
        api('/api/trial/markets?turnover=1').then(data=>{
            if(!active)return;
            const catalog=marketCatalog(Array.isArray(data.markets)?data.markets:[]);
            setMarkets(catalog);
            setRankingStatus(catalog.some(row=>row.medianDailyTurnoverUsd!==undefined)?'available':'unavailable');
        }).catch(()=>{if(active){setMarkets(marketCatalog());setRankingStatus('unavailable');}});
        return ()=>{active=false;};
    },[showEtfs,rankingAttempt]);
    useEffect(()=>{window.scrollTo(0,0);},[view,field,branch,review?.id]);
    useEffect(()=>{
        if(view!=='previous'||session!=='verified')return;
        let active=true;
        api('/api/research').then(d=>{if(active){setRecords(d.research);setRecordError('');}}).catch(e=>{if(active)setRecordError(e.message);});
        return()=>{active=false;};
    },[view,session]);
    useEffect(()=>{
        if(busy!=='explore')return;
        const started=Date.now();
        const timer=window.setInterval(()=>setElapsed(Math.floor((Date.now()-started)/1000)),1000);
        return()=>window.clearInterval(timer);
    },[busy]);
    useEffect(()=>{
        if(!quote||busy==='confirm')return;
        // Expiry also releases a failed live market check on the selector.
        const timer=window.setTimeout(()=>{
            setQuote(null);
            if(reservationOpen)setReservationError('This check expired. Retry for a fresh closing date.');
        },Math.max(0,quote.expiresAt-Date.now()));
        return()=>window.clearTimeout(timer);
    },[quote,reservationOpen,busy]);
    function closeReservation(){
        quoteRequest.current?.abort();quoteRequest.current=null;
        setReservationOpen(false);setReservationError('');setError('');
    }
    function clear(){closeReservation();setChosenWindow(null);setQuote(null);setReview(null);setCurrentResultId(null);setError('');setAccepted(false);}
    function changeBranch(b:Branch|''){if(b==='etfs')setRankingStatus('loading');clear();setDomainCopper(false);setAsset('');setBranch(b);}
    function changeField(f:Interest|''){changeBranch('');setField(f);}
    function open(f:Forecast,destination:'predict'|'method'='predict'){
        clear();setReadyId('');
        const kind=marketField(f.instrument);
        setField('markets');
        setBranch(kind);
        setAsset(f.instrument);setReview(f);setView(destination);
    }
    function chooseCopperMarket(symbol:Market|'',focusWindow=false){
        if(symbol&&(focusWindow||financial&&marketField(symbol)!==branch))reviewReturnFocus.current='copper-window';
        clear();setAsset(symbol);
        if(symbol&&financial)setBranch(marketField(symbol));
    }
    async function beginReservation(symbol:Market,choice:CopperFunding,recheck=false){
        const available=choice==='trial'?wallet?.trialCopper?.available:wallet?.available;
        if(!wallet?.enrolled||!available||busy||quoteRequest.current)return;
        if(asset!==symbol){
            chooseCopperMarket(symbol,true);
            return;
        }
        if(chosenWindow!==HORIZON)return;
        setFunding(choice);setReservationOpen(true);setReservationError('');setError('');
        if(!recheck&&quote?.eligible&&quote.instrument===symbol&&(quote.funding??'regular')===choice&&Date.now()<quote.expiresAt)return;
        const controller=new AbortController();
        quoteRequest.current=controller;
        setQuote(null);
        const deadline=window.setTimeout(()=>{
            if(quoteRequest.current!==controller)return;
            quoteRequest.current=null;
            controller.abort();
            setReservationError('The market check timed out. Your copper is still available. You can retry now.');
        },55_000);
        try {
            const q:DemoQuote=await api('/api/demo',{action:'quote',instrument:symbol,funding:choice,days:chosenWindow},controller.signal);
            if(controller.signal.aborted||quoteRequest.current!==controller)return;
            if(q.days!==chosenWindow||q.instrument!==symbol||(q.funding??'regular')!==choice)throw new Error('This check did not match your selection. Please retry.');
            recordQuote(q);
            setQuote(q);
        } catch(err) {
            if(controller.signal.aborted||quoteRequest.current!==controller)return;
            setReservationError(err instanceof Error?err.message:'This market check is unavailable.');
            if((err as {status?:number}).status===401)void refresh();
        } finally {
            window.clearTimeout(deadline);
            if(quoteRequest.current===controller)quoteRequest.current=null;
        }
    }
    function chooseAnotherMarket(){
        reviewReturnFocus.current='market-selector';
        clear();setAsset('');
    }
    function showConfirmation(id:string,email:string){
        setReservationOpen(false);setConfirmation({id,email});setQuote(null);setOlder(null);setArchiveError('');setError('');setView('previous');
    }
    async function run(kind:Action,delivery?:Delivery){
        if(lock.current)return;
        if(kind==='enroll'&&(!wallet||!accepted)||kind==='confirm'&&(!quote?.eligible||chosenWindow!==HORIZON||quote.days!==chosenWindow||!wallet||!delivery||(quote.funding??'regular')!==funding||!(funding==='trial'?wallet.trialCopper?.available:wallet.available)||Date.now()>=quote.expiresAt)||
            kind==='explore'&&(!asset||chosenWindow!==HORIZON))return;
        lock.current=true;setElapsed(0);setBusy(kind);setError('');
        try {
            if(kind==='enroll'&&wallet){
                const data=await api('/api/demo',{action:'enroll',accepted:true,policyVersion:wallet.policyVersion});
                if(mounted.current){updateWallet(data);setAccepted(false);}
            }else if(kind==='explore'){
                const {forecast}=await api('/api/trial/explore',{instrument:asset,days:chosenWindow});
                if(!isForecast(forecast)||!isEnt(forecast)||forecast.instrument!==asset||forecast.days!==chosenWindow)throw new Error('The returned forecast does not match this market. Please retry.');
                if(mounted.current){open(forecast);setCurrentResultId(forecast.id);recordUsed(true);}
            }else if(kind==='confirm'&&quote){
                const data:DemoWallet=await api('/api/demo',{action:'confirm',id:quote.id,funding,accepted:true,delivery,policyVersion:quote.policyVersion},AbortSignal.timeout(25_000));
                if(!mounted.current)return;
                updateWallet(data);
                if(data.email!==wallet?.email)return;
                if(!data.jobs.some(job=>job.id===quote.id)&&!data.forecasts.some(receipt=>receipt.id===quote.id)){
                    throw new Error('The wallet has not confirmed this reservation yet. Check its latest status.');
                }
                showConfirmation(quote.id,data.email);
            }
        }catch(err){
            if(!mounted.current)return;
            setError(err instanceof Error?err:'The request could not be completed.');
            if(kind==='confirm'&&quote){
                if(err instanceof Error&&['TimeoutError','AbortError'].includes(err.name))setError('The reply timed out. Checking your wallet for this reservation…');
                const data=await refresh(AbortSignal.timeout(12_000));
                if(mounted.current&&data&&data.email===wallet?.email&&
                    (data.jobs.some(job=>job.id===quote.id)||data.forecasts.some(receipt=>receipt.id===quote.id))){
                    showConfirmation(quote.id,data.email);
                }else if(mounted.current&&err instanceof Error&&['TimeoutError','AbortError'].includes(err.name)){
                    setError('We could not verify this reservation. Retry the same reservation or check Previous predictions.');
                }
            }else if((err as {status?:number}).status===401)void refresh();
        }finally{lock.current=false;if(mounted.current)setBusy(null);}
    }
    async function openRecord(r:PredictionRecord){setRecordError('');try{const d=await api('/api/analysis?id='+encodeURIComponent(r.id));if(isForecast(d.analysis))open(d.analysis);else setRecordError('This earlier research request is available to export.');}catch(e){setRecordError((e as Error).message);}}
    const signInDestination=view==='previous'?'/sign-in?view=previous':'/sign-in';
    const signIn=<Button asChild variant="outline"><a href={signInDestination}>Sign up or sign in with email</a></Button>;
    const lastCheck=quote?.instrument===asset?quote:null;
    const copperUnavailable=lastCheck?!lastCheck.eligible:screen?['below','low-turnover','short-history'].includes(screen.state):turnoverCheck?.meetsMinimum===false||previouslyShortHistory;
    const currentMarketResult=!!review&&!selected&&financial&&review.instrument===asset&&review.id===currentResultId;
    const trial=wallet?.trialCopper;
    const trialAvailable=!!trial?.available;
    const walletBalance=wallet?.enrolled&&<p className="result-wallet-balance"><strong>Your copper wallet</strong><span className="copper-available">{wallet.available} regular available · {wallet.held} reserved · {wallet.consumed} used</span>{!!trial?.granted&&<span>Trial copper · {trialAvailable?'available':trial.held?'reserved':'used'}</span>}</p>;
    const resultWallet=walletBalance&&<div className="result-wallet">
        {walletBalance}
        {currentMarketResult&&<p>{!wallet.available&&!trialAvailable?'No copper is available for another prediction.':copperUnavailable?'The last check did not qualify this market for copper.':lastCheck?'This market passed the copper eligibility check. One copper is reserved only when you confirm.':'You can check this market’s eligibility for free. One copper is reserved only when you confirm.'}</p>}
    </div>;
    const windowChoice=asset&&<MarketWindowChoice key={'window:'+asset} asset={asset} disabled={!!busy} selected={chosenWindow===HORIZON}
        onSelect={selected=>{closeReservation();setQuote(null);setChosenWindow(selected?HORIZON:null);}}/>;
    const marketCutoff=asset&&<ForecastCutoff kind="market" symbol={asset} quote={quote?.instrument===asset?quote:undefined}/>;
    const memberCopperAction=wallet?.enrolled&&<div className="copper-primary">
        {trialAvailable&&<div className="copper-funding-option"><Button type="button" className="copper-check-button" aria-haspopup="dialog" aria-describedby="copper-action-hint" disabled={!asset||!chosenWindow||!!busy} onClick={()=>asset&&void beginReservation(asset,'trial')}><Coin/>Check demo trial copper</Button><span className="copper-available">{trial?.available} trial available</span></div>}
        <div className="copper-funding-option"><Button type="button" className="copper-check-button" variant={trialAvailable?'outline':'default'} aria-haspopup="dialog" aria-describedby="copper-action-hint" disabled={!asset||!chosenWindow||!wallet.available||!!busy} onClick={()=>asset&&void beginReservation(asset,'regular')}><Coin/>{trialAvailable?'Check regular copper':'Check copper eligibility'}</Button><span className="copper-available">{wallet.available} regular available</span></div>
        <p className="copper-action-hint" id="copper-action-hint">{!asset?'Choose a market above. ':!chosenWindow?'Select a date window above. ':copperUnavailable?'The last check did not qualify this market. ':''}{!wallet.available&&!trialAvailable?'Open your wallet to see your tokens and their outcome dates.':'The check is free. Review the closing date, then confirm to reserve one token.'}</p>
    </div>;
    const walletPanel=wallet?.enrolled||(guest&&preview?.used)?null:<div className="demo-step">
         <h3>{session==='anonymous'?'Get your research tokens':'Your copper wallet'}</h3>
         {session==='anonymous'?<><p>Verify your email to get one free demo trial copper and two regular copper tokens. You can also save this browser’s free preview to your account.</p><CopperResearchTerms/>{signIn}</>:session==='verified'&&wallet?<form onSubmit={e=>{e.preventDefault();if(accepted)void run('enroll');}}>
            <p>Wallet email · <strong>{wallet.email}</strong></p><CopperTerms/>
            <label className="accept-line" htmlFor="wallet-agreement"><input id="wallet-agreement" type="checkbox" required checked={accepted} onChange={e=>setAccepted(e.target.checked)} disabled={!!busy}/><span>I agree to the copper terms and want to open my wallet.</span></label>
            <Button type="submit" disabled={!!busy}>{busy==='enroll'?'Opening wallet…':'Open my wallet'}</Button>
         </form>:session==='loading'?<p role="status">Checking sign-in…</p>:<><p role="alert">{accountError}</p><Button variant="outline" onClick={()=>void refresh()}>Retry sign-in check</Button></>}
    </div>;
    const progress=busy==='explore'&&<div className="calculation-status"><span role="status">Checking sources, fitting the model and testing earlier outcomes…</span> <span>{elapsed}s</span></div>;
    const atHome=view==='predict'&&!field&&!review;
    return <div className="app-shell trial-app"><header className="topbar"><Brand/><div className="top-right">
        {session==='verified'&&wallet?<div className="account-wallet">
            <button type="button" className="signed-in" onClick={()=>setView('settings')}>Signed in</button>
            <button type="button" className="wallet-link" onClick={()=>setView('previous')}>{wallet.enrolled?<><span>My wallet</span>{' '}<strong className="copper-available">{trialAvailable?<>{wallet.available} copper + 1 trial<span className="sr-only"> available</span></>:<>{wallet.available} copper available</>}</strong></>:'Open my wallet'}</button>
        </div>:guest?<Button asChild variant="outline"><a href={signInDestination} aria-label="Sign up or sign in with email">Sign up or sign in</a></Button>:<span className="account-check" role="status">{session==='loading'?'Checking sign-in…':'Account unavailable'}</span>}
    </div></header>
    <main className="main-pane">{!interactive&&<p className="muted-note" role="status">Opening forecast controls…</p>}<fieldset className="workspace-controls" aria-label="Forecast workspace" aria-busy={!interactive} disabled={!interactive}><Tabs value={view} onValueChange={setView}><nav className="main-nav" aria-label="Workspace"><TabsList variant="line"><TabsTrigger value="predict">Explore</TabsTrigger><TabsTrigger value="previous">Previous predictions</TabsTrigger><TabsTrigger value="method">Method</TabsTrigger><TabsTrigger value="settings">Settings</TabsTrigger></TabsList></nav>
    {reservationOpen&&asset&&wallet&&<QuoteReview key={String(wallet.mailReady)+':'+(quote?.id??'pending')} quote={quote} instrument={asset} wallet={wallet} funding={funding} screens={screens} busy={busy==='confirm'} error={reservationError||error}
        onConfirm={delivery=>void run('confirm',delivery)} onReset={closeReservation} onCheck={symbol=>void beginReservation(symbol,funding,true)} onChooseMarket={chooseAnotherMarket}/>}
    {confirmedItem&&wallet&&<CopperReserved item={confirmedItem} wallet={wallet} onDone={()=>{
        setConfirmation(null);requestAnimationFrame(()=>document.getElementById('wallet-balance-title')?.focus());
    }}/>}
    {readyReceipt&&<div className="completed-trial-note" role="status">Your <strong>{MARKETS[readyReceipt.instrument]}</strong> {readyReceipt.funding==='trial'?'trial copper':'copper'} forecast is ready. <button className="text-action" onClick={()=>open(readyReceipt.forecast)}>Read my forecast</button></div>}
    <PreviewAccess.Provider value={{available:canRequestPreview,memberPublicAccess:session==='verified',recordUsed,status:preview}}>
    <EvidenceScope.Provider value={session==='verified'&&view==='predict'}>
    <TabsContent value="predict" forceMount={specialized?true:undefined} hidden={view!=='predict'}><div className={atHome?'trial-workspace explore-home':'trial-workspace'}><div className="trial-intro">
        {atHome
            ? <p className="explore-introduction"><strong>eNecessity</strong> forecasts markets and world events by studying links across fields, such as how energy prices affect the cost of living.</p>
            : <span className="eyebrow">NECESSITY · TIGRIS SUN</span>}
        <h1>{review?(selected?'Your saved forecast':'Research result'):field?interests[field].title:'What would you like to explore?'}</h1>
        {atHome&&guest&&canRequestPreview&&<p>Try one forecast for free.</p>}
    </div>
    <div role="status" aria-atomic="true" tabIndex={-1} ref={previewNotice}>
        {field&&(guest||session==='verified')&&!preview&&!previewCheckFailed&&<p>Checking forecast availability…</p>}
        {previewCheckFailed&&!preview&&<p>Forecast availability could not be checked. <button className="text-action" onClick={()=>retryPreview(n=>n+1)}>Try again</button></p>}
        {guest&&preview?.used&&<GuestCompletion canOpenPrevious={preview.canOpenPrevious} onHistory={()=>setView('previous')}/>}
        {session==='verified'&&preview?.used&&field&&!specialized&&!selected&&<p className="muted-note">Quick preview used. {preview.canOpenPrevious&&<button className="text-action" onClick={()=>setView('previous')}>Open saved forecast</button>}</p>}
    </div>
    {!field&&!review?<MarketInterests onSelect={changeField}/>:<div className="field-actions"><button className="text-action" onClick={()=>changeField('')} disabled={!!busy}>Choose another category</button>{review&&field&&financial&&<button className="text-action" disabled={!!busy} onClick={clear}>Back to {interests[field].title}</button>}</div>}
    {!review&&(field==='markets'||domainCopper)&&allMarketsScreenedOut&&
        <p role="status">No market qualified for copper in the latest check. Your copper stays available. Signed-in users can still run public outlooks without copper.</p>}
    {!review&&financial&&incompleteScreen&&<p role="status">No confirmed copper match yet. {unverified} of {markets.length} markets still need a verified check. Choose a market to compare earlier results for free.</p>}
    {!review&&financial&&(incompleteScreen||allMarketsScreenedOut)&&<button type="button" className="text-action" disabled={!!busy} onClick={()=>changeBranch('commodities')}>Explore monthly commodities without copper</button>}
    {!review&&field&&<BranchPicker field={field} branch={branch} disabled={!!busy} onChange={changeBranch}/>}
    {specialized&&branch&&!review&&guest&&canRequestPreview&&<p className="muted-note">You can try one free forecast across Markets and World events. It uses no copper. You can reopen it in this browser session.</p>}
    {specialized&&branch&&!review&&session==='verified'&&<section className="domain-actions" aria-label="Forecast options">
        <p>{branch==='economic'?'Your country’s household basket is measured annually. Run that outlook below at any time.':('You can run the '+branches[branch].title.toLowerCase()+' outlook below at any time.')} These public forecasts use no copper.</p>
        {wallet?.enrolled&&<><Button variant="outline" aria-expanded={domainCopper} aria-controls="domain-copper-panel" onClick={()=>{
            clear();setAsset('');setDomainCopper(!domainCopper);
        }}>{domainCopper?'Close market window selector':'Choose a market and date window for copper'}</Button>
        {domainCopper&&<div id="domain-copper-panel"><h3>Time a market forecast</h3>
            <p>{branch==='economic'?'For a shorter window, you can research a listed fund such as consumer staples (XLP) or energy (XLE). The outcome is the fund’s closing price. The annual household basket has its own forecast below.':'Copper covers a verified closing price for a stock, ETF or cryptocurrency. Choose which price you want to track.'}</p>
            <label htmlFor="market-selector" className="market-label">Market to research with copper</label>
            <select id="market-selector" className="market-selector" value={asset} onChange={e=>chooseCopperMarket(e.target.value as Market|'')}>
                <option value="">Select a market</option>
                {markets.some(m=>screens[m.symbol]?.state==='passed')&&<optgroup label="Passed the latest copper check">{marketOptions(markets.filter(m=>screens[m.symbol]?.state==='passed'))}</optgroup>}
                <optgroup label="Other markets to check">{marketOptions(markets.filter(m=>screens[m.symbol]?.state!=='passed'))}</optgroup>
            </select>
            {windowChoice}{memberCopperAction}{marketCutoff}
            {asset&&<MarketCheck key={asset} asset={asset} forecastRunning={!!busy}/> }
        </div>}</>}
    </section>}
    {review?<>{currentMarketResult&&<>{windowChoice}{memberCopperAction}{marketCutoff}</>}<LiveEvidence kind="market" target={review.instrument}/>{isEnt(review)
        ?<EntResult forecast={review} walletContext={resultWallet} withWalletReceipt={!!selected} onMethod={()=>setView('method')}>{selected&&<ReceiptStatus item={selected}/>}</EntResult>
        :<TrialResult forecast={review} walletContext={resultWallet} onMethod={()=>setView('method')}>{selected&&<ReceiptStatus item={selected}/>}</TrialResult>}
        {selected?.forecast.copperResearch&&<CopperEvidence forecast={selected.forecast}/>}
        {!selected&&financial&&walletPanel&&<section className="trial-composer">{walletPanel}{progress}</section>}</>:
     field==='events'&&(branch==='politics'||branch==='geophysics')?<EventDesk key={branch} domain={branch}/>:
     field==='events'&&branch==='geopolitics'?<GeopoliticalDesk/>:
     field==='events'&&branch==='weather'?<WeatherDesk/>:
     field==='events'&&branch==='sky'?<SkyDesk/>:
     field==='events'&&branch==='economic'?<EconomicDesk/>:
     field==='markets'&&branch==='commodities'?<CommodityDesk/>:
     financial?<section className="trial-composer"><label className="market-label" htmlFor="market-selector">{financialField==='crypto'?'Cryptocurrency':financialField==='etfs'?'Exchange-traded fund':'Listed company'}</label>
        <select id="market-selector" className="market-selector" value={asset} onChange={e=>chooseCopperMarket(e.target.value as Market|'')} disabled={!!busy}><option value="">Select a market</option>
            {qualifiedChoices.length>0?<><optgroup label="Passed the latest copper check">{marketOptions(qualifiedChoices)}</optgroup>
                {otherChoices.length>0&&<optgroup label="Other available markets">{marketOptions(otherChoices)}</optgroup>}</>:
                <>{alternativesOutsideGroup.length>0&&<optgroup label="Passed in another market type">{marketOptions(alternativesOutsideGroup,true)}</optgroup>}
                    {marketOptions(choices)}</>}</select>
        {windowChoice}
        {memberCopperAction}
        {marketCutoff}
        {!asset&&financialField==='crypto'&&<ForecastCutoff kind="market" symbol="BTC"/>}
        <LiveEvidence kind="market" target={asset} job={activity?.jobs?.find(job=>job.status==='researching'&&job.instrument===asset)}/>
        <p className="muted-note">Copper requires at least 200 dated checks. Both the success rate across those checks and the conservative score for separate windows must exceed 70%. A success means the price closed inside the range and within 12% of the estimate. The menu shows the latest available screening. Confirming requires a fresh quote.{financialField==='crypto'?' Crypto pairs also need at least $1 million in median daily trading value over 30 completed days.':''}</p>
        {turnoverCheck&&<p className="muted-note" aria-live="polite">The check on {turnoverCheck.checkedOn} measured a median of ${Math.round(turnoverCheck.medianDailyNotionalUSD).toLocaleString('en-US')} per day{turnoverCheck.provider?' on '+turnoverCheck.provider:''}.</p>}
        {showEtfs&&<p className="muted-note" role="status">{rankingStatus==='loading'?'Checking the latest ETF trading values. You can choose a fund now.':rankingStatus==='available'?'Within each group, funds with comparable data appear first, ordered by median daily trading value in US dollars.':'Comparable trading values are unavailable. Funds appear alphabetically within each group.'} {rankingStatus==='unavailable'&&<button className="text-action" onClick={()=>{setRankingStatus('loading');setRankingAttempt(n=>n+1);}}>Retry trading values</button>}</p>}
        {showEtfs&&selectedMarket&&<p className="muted-note">{selectedMarket.listingVenue} · prices in {selectedMarket.currency}. {selectedMarket.medianDailyTurnoverUsd!=null?'Typical daily trading value '+new Intl.NumberFormat('en',{style:'currency',currency:'USD',notation:'compact',maximumFractionDigits:1}).format(selectedMarket.medianDailyTurnoverUsd)+' over 30 sessions through '+selectedMarket.turnoverThrough+'.':rankingStatus==='available'?'Comparable trading value is unavailable for this listing.':''}</p>}
        {canRequestPreview&&<p className="trial-kind">{guest?'Your free preview uses no copper.':'Your quick preview uses no copper. Choose a copper research option above for a full market forecast.'}</p>}
        {asset&&<p className="muted-note" aria-live="polite"><MarketSourceStatus key={asset} asset={asset}/>{previouslyShortHistory?' You can check again with the latest prices. If the history is still too short, your balance stays available.':''}</p>}
        {canRequestPreview&&<Button className="calculate-button" variant={guest?'default':'outline'} disabled={!!busy||!asset||!chosenWindow} onClick={()=>run('explore')}>{busy==='explore'?'Checking the evidence…':guest?'Make my forecast':'Run my quick preview'}</Button>}
        {progress}
        {asset&&<MarketCheck key={asset} asset={asset} forecastRunning={!!busy}/>}
        {walletPanel}</section>:null}
    {!reservationOpen&&<ForecastErrorMessage error={error}/>}
    {!review&&financial&&<details className="research-detail"><summary>How are prices estimated?</summary><p>For prices, Necessity aligns market history with dated indicators, estimates support and disruption using an experimental adaptation of ENT, and compares the result with two simpler models on earlier outcomes. Earlier accuracy can differ from the next outcome.</p><button className="text-action" onClick={()=>setView('method')}>Read the financial method</button></details>}
    </div></TabsContent></EvidenceScope.Provider></PreviewAccess.Provider>
    <TabsContent value="previous"><div className="demo-history"><div className="page-title"><span className="eyebrow">YOUR WALLET</span><h1>Previous predictions</h1><p>Check the progress of your copper research or open a finished forecast to see its estimate, target date and outcome.</p></div>
    {wallet?.enrolled?<><WalletOverview wallet={wallet} onExplore={()=>{changeField('markets');setBranch('equities');setView('predict');}}/>
        <WalletRefresh wallet={wallet} refresh={signal=>refresh(signal,'settle')} onSuccess={()=>void loadPage(0)}/>
        {(activity!.jobs.length>0||activity!.forecasts.length>0)&&<h2 className="wallet-activity-title">Recent copper activity</h2>}
        {wallet.asOf&&<p className="muted-note">Wallet updated {meccaTime(wallet.asOf)}. Held forecasts refresh after the verification cutoff.</p>}
        {(wallet.hasOlder||older)&&<div><button className="text-action" disabled={loadingOlder||!older} onClick={()=>loadPage((activity!.historyPage??0)-1)}>Newer activity</button>
        <span> Page {(activity!.historyPage??0)+1} </span><button className="text-action" disabled={loadingOlder||!activity!.hasOlder} onClick={()=>loadPage((activity!.historyPage??0)+1)}>Older activity</button></div>}
        {archiveError&&<p role="alert">{archiveError}</p>}
        {activeJob&&<EvidenceScope.Provider value={session==='verified'&&view==='previous'}><LiveEvidence kind="market" target={activeJob.instrument} job={activeJob}/></EvidenceScope.Provider>}
        {activity!.jobs?.length>0&&<div className="prediction-list">{activity!.jobs.map(job=><CopperJobCard key={job.id} job={job}/>)}</div>}
        {progressError&&<p className="muted-note" role="status">{progressError}</p>}
        {activity!.forecasts.length?<div className="prediction-list">{activity!.forecasts.map(r=><article key={r.id} className="prediction-card"><div className="section-label"><span>{r.instrument} · {horizonLabel(r.instrument,r.forecast.days??12)}</span><span className="status-pill">{receiptStatusLabel(r)}</span></div>{isForecast(r.forecast)?<button className="record-question text-action" onClick={()=>open(r.forecast)}>Open {MARKETS[r.instrument]} forecast</button>:<p>{MARKETS[r.instrument]} · archived settlement record</p>}<p>Target close: {closeLabel(r.instrument,r.maturesAt??r.forecast.maturesAt)}</p>{r.status==='held'&&<><ClosingCountdown cutoff={r.maturesAt??r.forecast.maturesAt}/><HeldMarketUpdate instrument={r.instrument} referenceAt={r.forecast.referenceAt} referencePrice={r.forecast.referencePrice} venue={outcomeVenue(r.forecast)} maturesAt={r.maturesAt??r.forecast.maturesAt}/></>} {r.realizedScore&&<p>Realized price accuracy: {r.realizedScore.label}</p>}</article>)}</div>:!activity!.jobs?.length&&<p className="completed-trial-note">Your wallet has no copper forecasts yet. Choose a stock, ETF or cryptocurrency in Explore, then check its eligibility for free.</p>}</>:
        session==='anonymous'&&preview?.used?<div role="status"><GuestCompletion canOpenPrevious={false} onHistory={()=>setView('previous')}/></div>:
        session==='anonymous'?<><p>Verify your email for one free demo trial copper and two regular copper tokens. Returning? Use the same email to see your balance and forecasts.</p>{signIn}</>:session==='loading'?<p role="status">Checking sign-in…</p>:session==='error'?<><p role="alert">{accountError}</p><Button onClick={()=>void refresh()}>Retry sign-in check</Button></>:wallet?walletPanel:null}
    {(guest||session==='verified')&&<DemoPreviewHistory status={preview} statusFailed={previewCheckFailed} member={!guest} walletContext={walletBalance} onMethod={forecast=>open(forecast,'method')}/>}
    {records.length>0&&<details className="research-detail"><summary>Earlier saved records</summary><PreviousPredictions records={records} open={openRecord} loadError={recordError}/></details>}
    {recordError&&<p role="alert" className="error">{recordError}</p>}</div></TabsContent>
    <TabsContent value="method"><Method forecast={review} field={field} branch={branch} market={asset} onExplore={()=>setView('predict')}/></TabsContent>
    <TabsContent value="settings">{session==='loading'?<p role="status">Checking sign-in…</p>:session==='error'?<><p role="alert">{accountError}</p><Button variant="outline" onClick={()=>void refresh()}>Retry sign-in check</Button></>:<Settings key={wallet?.email??'guest'} balance={wallet?.available??0} mailReady={wallet?.mailReady??false} emailAddress={wallet?.email??''} theme={theme} setTheme={changeTheme}/>}</TabsContent>
    </Tabs></fieldset><footer className="app-footer"><span>Necessity • Early <span className="beta-label">Beta</span> (Tigris Sun).</span><div className="source-links"><a href={appRepository} target="_blank" rel="noopener noreferrer">App repository on GitHub</a><a href={ENT_BUNDLE.repository} target="_blank" rel="noopener noreferrer">ENT repository on GitHub</a></div></footer></main></div>;
}
