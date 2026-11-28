'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Brand, Coin } from './ui/brand';
import { Settings, api, applyTheme, type Theme } from './ui/settings';
import { PreviousPredictions } from './ui/history';
import { Method } from './ui/method';
import { TrialResult } from './ui/trial-result';
import { EntResult } from './ui/ent-result';
import { EventDesk } from './ui/event-desk';
import { CommodityDesk } from './ui/commodity-desk';
import { WeatherDesk } from './ui/weather-desk';
import { SkyDesk } from './ui/sky-desk';
import { EconomicDesk } from './ui/economic-desk';
import { DemoPreviewHistory } from './ui/demo-preview-history';
import { GeopoliticalDesk } from './ui/geopolitical-desk';
import { getOptionAccuracy, marketForecastUnavailable } from '@/lib/core/option-accuracy';
import { ENT_BUNDLE } from '@/lib/core/ent-bundle';
import { BranchPicker, MarketInterests, appRepository, interests, closeLabel, horizonLabel, type Branch, type Interest } from './ui/market-interests';
import { CopperTerms, QuoteReview, ReceiptStatus, copperState, type Delivery, type DemoQuote, type DemoWallet } from './ui/copper-wallet';
import { isEnt, isForecast, type Forecast } from '@/lib/core/forecast-result';
import { MARKETS, marketField, isListedMarket, listing, type Market, type MarketOption } from '@/lib/core/forecast-markets';
import { type PredictionRecord } from '@/lib/core/predictions';

type Session = 'loading'|'anonymous'|'verified'|'error';
type Action = 'enroll'|'explore'|'quote'|'confirm';

export default function Workspace({initialField='',initialBranch=''}:{initialField?:Interest|'';initialBranch?:Branch|''}){
    const [wallet,setWallet]=useState<DemoWallet|null>(null),[session,setSession]=useState<Session>('loading');
    const [checkError,setCheckError]=useState(''),[hidden,setHidden]=useState(false);
    const revision=useRef(0), owner=useRef<string|undefined>(undefined);
    const [generation,setGeneration]=useState(0);
    const refresh=useCallback(async()=>{
        const current=++revision.current;
        function selectOwner(email:string) {
            if(owner.current!==undefined&&owner.current!==email)setGeneration(n=>n+1);
            owner.current=email;
        }
        try {
            const data:DemoWallet=await api('/api/demo');
            if(current!==revision.current)return null;
            selectOwner(data.email);setCheckError('');setWallet(data);setSession('verified');return data;
        } catch(err){
            if(current!==revision.current)return null;
            selectOwner('');setWallet(null);
            if((err as {status?:number}).status===401){setSession('anonymous');setCheckError('');}
            else {setSession('error');setCheckError((err as Error).message);}
            return null;
        }finally {if(current===revision.current)setHidden(false);}
    },[]);
    useEffect(()=>{
        void refresh();
        // A native interest link also works while the interactive UI downloads.
        // Drop the public navigation hint so a copied or reopened home starts clean.
        if(new URLSearchParams(window.location.search).has('field'))window.history.replaceState(window.history.state,'','/');
        // Recheck the verified account before restoring a backgrounded or cached private view.
        function visibility(){if(document.hidden){revision.current++;setHidden(true);}else void refresh();}
        function restore(e:PageTransitionEvent){if(e.persisted)window.location.reload();}
        document.addEventListener('visibilitychange',visibility);
        window.addEventListener('pageshow',restore);
        return()=>{document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pageshow',restore);};
    },[refresh]);
    return <div hidden={hidden}><Desk key={generation} initialField={generation===0?initialField:''} initialBranch={generation===0?initialBranch:''} wallet={wallet} session={session} accountError={checkError} refresh={refresh} updateWallet={setWallet}/></div>;
}

function Desk({initialField,initialBranch,wallet,session,accountError,refresh,updateWallet}:{initialField:Interest|'';initialBranch:Branch|'';wallet:DemoWallet|null;session:Session;accountError:string;refresh:()=>Promise<DemoWallet|null>;updateWallet:(w:DemoWallet)=>void}){
    const [view,setView]=useState('predict'),[field,setField]=useState<Interest|''>(initialField),[asset,setAsset]=useState<Market|''>('');
    const [branch,setBranch]=useState<Branch|''>(initialBranch);
    const [theme,setTheme]=useState<Theme>('system'),[markets,setMarkets]=useState<MarketOption[]|null>(null),[marketError,setMarketError]=useState('');
    const [records,setRecords]=useState<PredictionRecord[]>([]),[recordError,setRecordError]=useState('');
    const [quote,setQuote]=useState<DemoQuote|null>(null),[accepted,setAccepted]=useState(false);
    const [review,setReview]=useState<Forecast|null>(null),[busy,setBusy]=useState<Action|null>(null),[error,setError]=useState('');
    const [elapsed,setElapsed]=useState(0);
    const lock=useRef(false),mounted=useRef(true);
    const selected=wallet?.forecasts.find(r=>r.forecast.id===review?.id);
    const financialField=field==='markets'&&(branch==='etfs'||branch==='equities'||branch==='crypto')?branch:null;
    const financial=!!financialField;
    const specialized=field==='events'||branch==='commodities';
    const choices=markets?.filter(m=>financialField===marketField(m.symbol));
    const selectedMarket=choices?.find(m=>m.symbol===asset);
    const previouslyShortHistory=!!asset&&marketForecastUnavailable(asset);
    function changeTheme(t:Theme){setTheme(t);applyTheme(t);}
    const loadMarkets=useCallback(async()=>{
        setMarketError('');
        try{const data=await api('/api/trial/markets');setMarkets(data.markets);}
        catch(err){setMarkets(null);setMarketError((err as Error).message);}
    },[]);
    useEffect(()=>{
        mounted.current=true;
        try{const stored=localStorage.getItem('necessity-theme');changeTheme(stored==='dark'||stored==='light'?stored:'system');}catch{/* Device storage may be disabled. */}
        const media=matchMedia('(prefers-color-scheme: dark)');
        const change=()=>{try{if(localStorage.getItem('necessity-theme')==='system')applyTheme('system');}catch{/* Storage is optional. */}};
        media.addEventListener('change',change);
        return()=>{mounted.current=false;media.removeEventListener('change',change);};
    },[]);
    useEffect(()=>{if(financial&&!markets&&!marketError)void loadMarkets();},[financial,markets,marketError,loadMarkets]);
    useEffect(()=>{window.scrollTo(0,0);},[view,field,branch,review?.id,quote?.id]);
    useEffect(()=>{
        if(view!=='previous'||session!=='verified')return;
        let active=true;
        api('/api/research').then(d=>{if(active){setRecords(d.research);setRecordError('');}}).catch(e=>{if(active)setRecordError(e.message);});
        return()=>{active=false;};
    },[view,session]);
    useEffect(()=>{
        if(busy!=='quote'&&busy!=='explore')return;
        const started=Date.now();setElapsed(0);
        const timer=window.setInterval(()=>setElapsed(Math.floor((Date.now()-started)/1000)),1000);
        return()=>window.clearInterval(timer);
    },[busy]);
    function clear(){setQuote(null);setReview(null);setError('');setAccepted(false);}
    function changeBranch(b:Branch|''){clear();setAsset('');setBranch(b);}
    function changeField(f:Interest|''){changeBranch('');setField(f);}
    function open(f:Forecast,destination:'predict'|'method'='predict'){
        clear();
        const kind=marketField(f.instrument);
        setField('markets');
        setBranch(kind);
        setAsset(f.instrument);setReview(f);setView(destination);
    }
    async function run(kind:Action,delivery?:Delivery){
        if(lock.current)return;
        if(kind==='enroll'&&(!wallet||!accepted)||kind==='confirm'&&(!quote||!wallet||!delivery)||
            (kind==='quote'||kind==='explore')&&!asset)return;
        lock.current=true;setBusy(kind);setError('');
        try {
            if(kind==='enroll'&&wallet){
                const data=await api('/api/demo',{action:'enroll',accepted:true,policyVersion:wallet.policyVersion});
                if(mounted.current){updateWallet(data);setAccepted(false);}
            }else if(kind==='explore'){
                const {forecast}=await api('/api/trial/explore',{instrument:asset});
                if(!isForecast(forecast)||!isEnt(forecast)||forecast.instrument!==asset)throw new Error('The returned forecast does not match this market. Please retry.');
                if(mounted.current)open(forecast);
            }else if(kind==='quote'){
                const q:DemoQuote=await api('/api/demo',{action:'quote',instrument:asset});
                if(q.instrument!==asset)throw new Error('The returned check does not match this market. Please retry.');
                if(mounted.current){setQuote(q);setReview(null);setAccepted(false);}
            }else if(kind==='confirm'&&quote){
                const data:DemoWallet=await api('/api/demo',{action:'confirm',id:quote.id,accepted:true,delivery,policyVersion:quote.policyVersion});
                if(!mounted.current)return;
                updateWallet(data);setQuote(null);
                const receipt=data.forecasts.find(r=>r.id===quote.id);
                if(receipt)open(receipt.forecast);else setView('previous');
            }
        }catch(err){
            if(!mounted.current)return;
            setError((err as Error).message);
            if(kind==='confirm'){
                const data=await refresh(),issued=data?.forecasts.find(r=>r.id===quote?.id);
                if(issued&&mounted.current)open(issued.forecast);
            }else if((err as {status?:number}).status===401)void refresh();
        }finally{lock.current=false;if(mounted.current)setBusy(null);}
    }
    async function openRecord(r:PredictionRecord){setRecordError('');try{const d=await api('/api/analysis?id='+encodeURIComponent(r.id));if(isForecast(d.analysis))open(d.analysis);else setRecordError('This earlier research request is available to export.');}catch(e){setRecordError((e as Error).message);}}
    const signIn=<Button asChild variant="outline"><a href="/sign-in">Sign in with email</a></Button>;
    const walletPanel=<div className="demo-step">
        {wallet?.enrolled?<><h3>Your copper wallet</h3><p>{wallet.available} available · {wallet.held} held · {wallet.consumed} used</p>
            {wallet.available>0?<><p>Review a new check, then decide whether to lock one copper to save an eligible forecast and track its outcome.</p><Button variant="outline" disabled={!asset||!!busy} onClick={()=>run('quote')}>Check copper eligibility</Button></>:
            <button className="text-action" onClick={()=>setView('previous')}>View your receipts</button>}</>:
         <><h3>Keep your forecast</h3><p>You can reopen your demo during this browser session. To keep it on another device, sign in with email and choose to save it.</p>
         {session==='anonymous'?signIn:session==='verified'&&wallet?<form onSubmit={e=>{e.preventDefault();if(accepted)void run('enroll');}}>
            <p>Wallet email · <strong>{wallet.email}</strong></p><CopperTerms/>
            <label className="accept-line" htmlFor="wallet-agreement"><input id="wallet-agreement" type="checkbox" required checked={accepted} onChange={e=>setAccepted(e.target.checked)} disabled={!!busy}/><span>I agree to the demo copper terms and want to open my wallet.</span></label>
            <Button type="submit" disabled={!!busy}>{busy==='enroll'?'Opening wallet…':'Open my wallet'}</Button>
         </form>:session==='loading'?<p role="status">Checking sign-in…</p>:<><p role="alert">{accountError}</p><Button variant="outline" onClick={()=>void refresh()}>Retry sign-in check</Button></>}</>}
    </div>;
    const progress=(busy==='explore'||busy==='quote')&&<div className="calculation-status"><span role="status">Checking sources, fitting the model and testing earlier outcomes…</span> <span>{elapsed}s</span></div>;
    const atHome=view==='predict'&&!field&&!review&&!quote;
    return <div className="app-shell trial-app"><header className="topbar"><Brand/><div className="top-right">
        {atHome&&session==='anonymous'?signIn:atHome&&session==='verified'?<button className="text-action" onClick={()=>setView('previous')}>{wallet?.enrolled?'My wallet · '+wallet.available+' copper':'Open demo wallet'}</button>:<span className="trial-balance"><Coin/>{wallet?.enrolled?wallet.available+' copper available':'Research demo'}</span>}
    </div></header>
    <main className="main-pane"><Tabs value={view} onValueChange={setView}><nav className="main-nav" aria-label="Workspace"><TabsList variant="line"><TabsTrigger value="predict">Explore</TabsTrigger><TabsTrigger value="previous">Previous predictions</TabsTrigger><TabsTrigger value="method">Method</TabsTrigger><TabsTrigger value="settings">Settings</TabsTrigger></TabsList></nav>
    <TabsContent value="predict" forceMount={specialized?true:undefined} hidden={view!=='predict'}><div className="trial-workspace"><div className="trial-intro"><span className="eyebrow">NECESSITY · TIGRIS SUN</span>
        <h1>{review?(selected?'Your saved forecast':'Research result'):quote?'Review your market check':field?interests[field].title:'What would you like to explore?'}</h1>
        {!field&&!review&&!quote&&<p>Try one forecast for free. Choose a topic to see what to expect, when to check back, and what could change the outcome.</p>}
    </div>
    {!field&&!review&&!quote?<MarketInterests onSelect={changeField}/>:<div className="field-actions"><button className="text-action" onClick={()=>changeField('')} disabled={!!busy}>Choose another category</button>{(review||quote)&&field&&financial&&<button className="text-action" disabled={!!busy} onClick={clear}>Back to {interests[field].title}</button>}</div>}
    {!review&&!quote&&field&&<BranchPicker field={field} branch={branch} disabled={!!busy} onChange={changeBranch}/>}
    {field==='events'&&branch&&!review&&!quote&&<p className="muted-note">Your first choice is free. You can change topics until a result is ready, then reopen it under Previous predictions.</p>}
    {review?<>{selected&&<ReceiptStatus item={selected}/>}
        {isEnt(review)?<EntResult forecast={review} withWalletReceipt={!!selected} onMethod={()=>setView('method')}/>:<TrialResult forecast={review} onMethod={()=>setView('method')}/>}
        {!selected&&financial&&<section className="trial-composer">{walletPanel}{progress}</section>}</>:
     quote&&wallet?<section className="trial-composer"><QuoteReview key={quote.id} quote={quote} wallet={wallet} onConfirm={delivery=>run('confirm',delivery)} onReset={clear} busy={!!busy}/></section>:
     field==='events'&&(branch==='politics'||branch==='geophysics')?<EventDesk key={branch} domain={branch}/>:
     field==='events'&&branch==='geopolitics'?<GeopoliticalDesk/>:
     field==='events'&&branch==='weather'?<WeatherDesk/>:
     field==='events'&&branch==='sky'?<SkyDesk/>:
     field==='events'&&branch==='economic'?<EconomicDesk/>:
     field==='markets'&&branch==='commodities'?<CommodityDesk/>:
     financial?<section className="trial-composer"><label className="market-label" htmlFor="market-selector">{financialField==='crypto'?'Cryptocurrency':financialField==='etfs'?'Exchange-traded fund':'Listed company'}</label>
        <select id="market-selector" className="market-selector" value={asset} onChange={e=>{setAsset(e.target.value as Market|'');setError('');}} disabled={!!busy||!choices?.length}><option value="">{marketError?'Market list unavailable':choices?.length?'Select a market':markets?'No markets currently available':'Loading markets…'}</option>
            {choices?.map(m=><option key={m.symbol} value={m.symbol}>{m.name} ({m.symbol})</option>)}</select>
        {financialField==='etfs'&&<p className="muted-note">The list compares supported listings by the value traded on a typical day, converted to US dollars. A fund can trade on more than one exchange.</p>}
        {financialField==='etfs'&&selectedMarket&&<p className="muted-note">{selectedMarket.listingVenue??(isListedMarket(selectedMarket.symbol)?listing(selectedMarket.symbol).venue:'')} · prices in {selectedMarket.currency??(isListedMarket(selectedMarket.symbol)?listing(selectedMarket.symbol).currency:'')}. {selectedMarket.medianDailyTurnoverUsd!=null?'Typical daily trading value '+new Intl.NumberFormat('en',{style:'currency',currency:'USD',notation:'compact',maximumFractionDigits:1}).format(selectedMarket.medianDailyTurnoverUsd)+' over 30 sessions through '+selectedMarket.turnoverThrough+'.':'Comparable trading value is unavailable for this listing.'}</p>}
        {(marketError||markets&&!choices?.length)&&<><p className="error" role="alert">{marketError||'No eligible markets were returned for this field.'}</p><Button variant="outline" onClick={loadMarkets}>Reload markets</Button></>}
        <p className="trial-kind">{asset?'Look ahead '+horizonLabel(asset)+'. ':''}Your demo is used when a forecast is ready.</p>
        {asset&&<p className="muted-note" aria-live="polite">{getOptionAccuracy(asset)}{previouslyShortHistory?' You can check again with the latest prices. If the history is still too short, your demo or copper stays available.':''}</p>}
        <Button className="calculate-button" disabled={!!busy||!asset} onClick={()=>run('explore')}>{busy==='explore'?'Checking the evidence…':'Make my forecast'}</Button>
        {progress}{walletPanel}</section>:null}
    {error&&<p role="alert" className="error">{error}</p>}
    {!review&&!quote&&financial&&<details className="research-detail"><summary>How are prices estimated?</summary><p>For prices, Necessity aligns market history with dated indicators, estimates support and disruption using an experimental adaptation of ENT, and compares the result with two simpler models on earlier outcomes. Earlier accuracy can differ from the next outcome.</p><button className="text-action" onClick={()=>setView('method')}>Read the financial method</button></details>}
    </div></TabsContent>
    <TabsContent value="previous"><div className="demo-history"><div className="page-title"><span className="eyebrow">YOUR WALLET</span><h1>Previous predictions</h1><p>Open a saved forecast to check its original estimate, target date and copper settlement.</p></div>
    <DemoPreviewHistory onMethod={forecast=>open(forecast,'method')}/>
    {wallet?.enrolled?<><Button variant="outline" onClick={()=>void refresh()}>Refresh wallet</Button>
        {wallet.forecasts.length?<div className="prediction-list">{wallet.forecasts.map(r=><article key={r.id} className="prediction-card"><div className="section-label"><span>{r.instrument} · {horizonLabel(r.instrument)}</span><span className="status-pill">{copperState[r.status]}</span></div><button className="record-question" onClick={()=>open(r.forecast)}>{MARKETS[r.instrument]} forecast</button><p>Target close: {closeLabel(r.instrument,r.forecast.maturesAt)}</p></article>)}</div>:<p className="completed-trial-note">Your wallet has no saved forecasts yet. Choose a market in Explore, then check copper eligibility.</p>}</>:
        session==='anonymous'?<><p>Sign in to view forecasts saved in your wallet.</p>{signIn}</>:session==='loading'?<p role="status">Checking sign-in…</p>:session==='error'?<><p role="alert">{accountError}</p><Button onClick={()=>void refresh()}>Retry sign-in check</Button></>:wallet?walletPanel:null}
    {records.length>0&&<details className="research-detail"><summary>Earlier saved records</summary><PreviousPredictions records={records} open={openRecord} loadError={recordError}/></details>}
    {recordError&&<p role="alert" className="error">{recordError}</p>}</div></TabsContent>
    <TabsContent value="method"><Method forecast={review} field={field} branch={branch} market={asset} onExplore={()=>setView('predict')}/></TabsContent>
    <TabsContent value="settings"><Settings key={wallet?.email??'guest'} onboarded={!!wallet?.enrolled} balance={wallet?.available??0} mailReady={wallet?.mailReady??false} emailAddress={wallet?.email??''} onDeleted={()=>{setRecords([]);changeField('');setView('predict');void refresh();}} theme={theme} setTheme={changeTheme}/></TabsContent>
    </Tabs><footer className="app-footer"><span>Necessity · Early beta</span><div className="source-links"><a href={appRepository} target="_blank" rel="noopener noreferrer">App repository on GitHub</a><a href={ENT_BUNDLE.repository} target="_blank" rel="noopener noreferrer">ENT repository on GitHub</a></div></footer></main></div>;
}
