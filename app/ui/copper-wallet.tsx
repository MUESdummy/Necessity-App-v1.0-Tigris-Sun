'use client';
import { Button } from '@/components/ui/button';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { closeLabel, horizonLabel } from './market-interests';
import { NotificationPreferences } from './notification-preferences';
import { CopperAuditResult } from './copper-audit';
import {HeldMarketUpdate} from './held-market-update';
import { Coin } from './brand';
import { meccaTime } from '@/lib/core/predictions';
import { priceWindow } from '@/lib/core/forecast-window';
import { MARKETS, marketPrice, type Market } from '@/lib/core/forecast-markets';
import type { wallet, quote } from '@/lib/server/demo-wallet';

export type DemoWallet = Awaited<ReturnType<typeof wallet>>;
export type DemoReceipt = DemoWallet['forecasts'][number];
export type DemoQuote = Awaited<ReturnType<typeof quote>>;
export type Delivery = 'wallet'|'email';
export const copperState = {held:'Copper held',refunded:'Copper returned',consumed:'Copper used'} as const;

export function CopperResearchTerms(){
    return <p><strong>One copper starts at least 10 minutes of research for your exact closing date.</strong> Necessity fixes the market data when it prepares your quote. It then tests the estimate with different thresholds and groups of signals. If the full-data checks pass, you receive the original estimate and can see how much it varied in those tests. If the checks fall short, your copper returns.</p>;
}

const newCopperTerms = 'After the market closes, a score of 70% or higher uses the reserved copper. A lower score returns it. For example, if the verified price is $100, an estimate from $70 through $130 uses one copper. A larger miss returns it.';

export function CopperTerms(){
    return <div className="copper-terms"><div className="copper-heading"><Coin/><strong>Your two copper tokens</strong></div>
        <p>Each verified email account gets two copper tokens once. You can reserve one token for a forecast on an eligible stock, ETF or cryptocurrency. Copper has no cash value.</p>
        <CopperResearchTerms/>
        <p>Confirming reserves one copper. If the research cannot issue a qualifying forecast, your copper returns. {newCopperTerms}</p></div>;
}

export function WalletOverview({wallet}:{wallet:DemoWallet}){
    const afterClose=wallet.returned-wallet.returnedBeforeIssue;
    return <section className="wallet-overview" aria-labelledby="wallet-balance-title">
        <h2 id="wallet-balance-title" tabIndex={-1}>Your copper balance</h2>
        <p>Your account gets a one-time grant of {wallet.granted} copper tokens.</p>
        <dl className="wallet-balances">
            <div className="copper-available"><dt>Available</dt><dd>{wallet.available}</dd></div>
            <div><dt>Reserved</dt><dd>{wallet.held}</dd></div>
            <div><dt>Used</dt><dd>{wallet.consumed}</dd></div>
        </dl>
        <p>{wallet.returned>0?<><strong>{wallet.returned} {wallet.returned===1?'return':'returns'} so far.</strong> {wallet.returnedBeforeIssue} before a forecast was issued and {afterClose} after the market closed. Each return made one token available again.</>:'No copper has been returned yet.'}</p>
        <details className="research-detail"><summary>How copper works</summary>
            <ol><li>Choose a stock, ETF or cryptocurrency in Explore. Checking whether a market qualifies is free.</li>
            <li>Confirm a closing date to reserve one token. Research takes at least 10 minutes of active work. Sign back in with the same email to see your reading here. If the research falls short, the token returns.</li>
            <li>{newCopperTerms} Earlier receipts keep the settlement terms you accepted.</li></ol>
        </details>
        <section className="token-outlook" aria-labelledby="future-token-title">
            <h3 id="future-token-title">Longer forecasts after beta</h3>
            <dl><div><dt>Silver</dt><dd>24-day forecast</dd></div><div><dt>Gold</dt><dd>48-day forecast</dd></div></dl>
            <p>Silver and gold are planned for when the beta ends and token purchases open. Longer windows give slow-moving changes more time to show up. We’ll test whether that improves accuracy at each window.</p>
        </section>
        <p>Buy more copper · Coming soon</p>
        <NotificationPreferences mailReady={wallet.mailReady}/>
    </section>;
}

function CopperDialog({title,children,actions}:{title:string;children:ReactNode;actions:ReactNode}){
    const dialog=useRef<HTMLDialogElement>(null);
    useLayoutEffect(()=>{
        const element=dialog.current;
        if(!element)return;
        element.showModal();
        element.querySelector('h2')?.focus({preventScroll:true});
        return()=>element.close();
    },[]);
    return <dialog ref={dialog} aria-labelledby="copper-dialog-title" className="copper-confirmation" onCancel={event=>event.preventDefault()}>
        <h2 id="copper-dialog-title" tabIndex={-1}>{title}</h2>
        <div className="copper-dialog-body">{children}</div>
        <div className="copper-confirm-actions">{actions}</div>
    </dialog>;
}

function OutcomeDate({symbol,cutoff}:{symbol:Market;cutoff:number}){
    const window=priceWindow(symbol,cutoff);
    return <><div className="copper-outcome-date"><dt>{window.closingSession?'Expected outcome or copper return · verification cutoff':'Target close · expected outcome or copper return'}</dt>
        <dd><strong><time dateTime={new Date(cutoff).toISOString()}>{window.time}</time></strong></dd></div>
        {window.closingSession&&<div><dt>Target close · trading session</dt><dd><strong>{window.closingSession}</strong></dd></div>}</>;
}

function OutcomeTerms(){
    return <p>If research cannot issue a forecast, your copper returns early. Once the source publishes the closing price, a price accuracy score of <strong>70% or higher uses the copper</strong>. <strong>Below 70%, it returns</strong> to your wallet. If the close is unavailable, your copper stays reserved until it can be verified.</p>;
}

export function QuoteReview({quote:q,instrument,wallet,onConfirm,onReset,busy,error=''}:{quote:DemoQuote|null;instrument:Market;wallet:DemoWallet;onConfirm:(mode:Delivery)=>void;onReset:()=>void;busy:boolean;error?:string|Error}){
    const [mode,setMode]=useState<Delivery>('wallet');
    const delivery=wallet.mailReady?mode:'wallet';
    useEffect(()=>{
        if(!wallet.mailReady)setMode('wallet');
    },[wallet.mailReady]);
    const expired=!!q&&Date.now()>=q.expiresAt;
    const hasJointCheck=!!q&&Number.isInteger(q.cases)&&q.cases>0&&Number.isInteger(q.jointHits)&&q.jointHits>=0&&q.jointHits<=q.cases;
    const eligible=q?.eligible&&hasJointCheck&&100*q.jointHits>=70*q.cases;
    const symbol=q?.instrument??instrument;
    const canConfirm=q&&eligible&&!expired&&wallet.available>0&&!busy;
    return <CopperDialog title={'Reserve 1 copper for '+MARKETS[symbol]+'?'} actions={<>
        <Button type="button" variant="outline" disabled={busy} onClick={onReset}>Back</Button>
        <Button type="button" disabled={!canConfirm} onClick={()=>{if(canConfirm&&Date.now()<q.expiresAt)onConfirm(delivery);}}>{busy?'Reserving…':'Confirm'}</Button>
    </>}>
        <p><strong>{symbol} · {horizonLabel(symbol)}</strong></p>
        {!q&&!error&&<p role="status">Checking this market and its closing date. Your copper stays available until you confirm.</p>}
        {q&&<>
            {!expired&&<dl className="copper-window"><div><dt>Forecast starts at the reference close</dt><dd>{closeLabel(symbol,q.referenceAt)}</dd></div>
                <OutcomeDate symbol={symbol} cutoff={q.maturesAt}/></dl>}
            {!eligible?<p role="status">{hasJointCheck?'This market fell below the 70% historical minimum.':'The full historical check is unavailable.'} No copper was reserved.</p>:
             expired?<p role="status">This check expired. Go back to request a fresh closing date.</p>:
             wallet.available<1?<p role="status">You have no copper available to reserve.</p>:
             <><p>Confirming reserves <strong>1 copper</strong>. Your available balance will change from <strong className="copper-available">{wallet.available}</strong> to <strong className="copper-available">{wallet.available-1}</strong>.</p>
                <p>Research starts when you confirm and takes at least 10 minutes of active work. Once it starts, you cannot undo this reservation.</p>
                <OutcomeTerms/>
                {wallet.mailReady&&<fieldset className="delivery-options" disabled={busy}><legend>Updates</legend>
                    <label><input type="radio" name="delivery" value="wallet" checked={mode==='wallet'} onChange={()=>setMode('wallet')}/> Wallet only</label>
                    <label><input type="radio" name="delivery" value="email" checked={mode==='email'} onChange={()=>setMode('email')}/> Apply my wallet email preferences</label>
                </fieldset>}
                {!wallet.mailReady&&<p className="muted-note">Updates will appear in your wallet. Email delivery is currently unavailable.</p>}
                {wallet.mailReady&&mode==='email'&&<details className="research-detail"><summary>Review my email preferences</summary><NotificationPreferences mailReady={wallet.mailReady}/></details>}
             </>}
            <details className="research-detail"><summary>Historical eligibility check</summary>
                {hasJointCheck&&<p>{q.jointHits} of {q.cases} past closes met both conditions at once. At least 70% must be inside the forecast range and within 12% of the estimate.</p>}
                <p>{Math.round(q.rangeCoverage*q.cases/100)} of {q.cases} closes were inside the range. {Math.round(q.toleranceCoverage*q.cases/100)} were within 12% of the estimate.{q.skillStatus==='no-added-skill'?' At least one simpler method performed as well.':''}</p>
                <p>Quote expires {meccaTime(q.expiresAt)}.</p>
            </details>
        </>}
        {error&&<p role="alert" className="error">{error instanceof Error?error.message:error}</p>}
    </CopperDialog>;
}

export function CopperReserved({item,wallet,onDone}:{item:DemoWallet['jobs'][number]|DemoReceipt;wallet:DemoWallet;onDone:()=>void}){
    const reserved=item.status==='researching'||item.status==='held';
    const returned=item.status==='released'||item.status==='refunded';
    const startedAt='startedAt' in item?item.startedAt:item.confirmedAt;
    const settledAt='releasedAt' in item?item.releasedAt:item.settledAt;
    return <CopperDialog title={reserved?'Copper reserved':returned?'Copper returned':'Copper used'} actions={<Button type="button" onClick={onDone}>View my predictions</Button>}>
        <p className="copper-receipt-balance"><strong>{reserved?'1 copper reserved for this prediction':returned?'1 copper returned':'1 copper used'} · <span className="copper-available">{wallet.available} available</span></strong></p>
        <p><strong>{MARKETS[item.instrument]} · {item.instrument}</strong> · {horizonLabel(item.instrument)}</p>
        <dl className="copper-window"><div><dt>Research started</dt><dd>{meccaTime(startedAt)}</dd></div>
            {reserved?<OutcomeDate symbol={item.instrument} cutoff={item.maturesAt}/>:<div><dt>{returned?'Copper returned':'Copper used'}</dt><dd><strong>{meccaTime(settledAt)}</strong></dd></div>}</dl>
        {reserved&&<><ClosingCountdown cutoff={item.maturesAt}/><OutcomeTerms/></>}
        <p>{item.status==='researching'?'Research takes at least 10 minutes of active work. You can leave and reopen Previous predictions to check progress and read the forecast.':item.status==='held'?'Your forecast is ready in Previous predictions. Your copper stays reserved until the closing price is verified.':'Open Previous predictions to review the outcome.'}</p>
    </CopperDialog>;
}

export function CopperJobCard({job}:{job:DemoWallet['jobs'][number]}){
    const released=job.status==='released';
    async function downloadAudit(){
        const {downloadBlob}=await import('@/lib/client/export-pdf');
        const record={id:job.id,instrument:job.instrument,startedAt:job.startedAt,releasedAt:job.releasedAt,maturesAt:job.maturesAt,reason:job.reason,audit:job.audit};
        downloadBlob(JSON.stringify(record,null,2),`necessity-copper-${job.instrument.toLowerCase()}-${job.id}-audit.json`,'application/json');
    }
    return <article className="prediction-card" aria-label={MARKETS[job.instrument]+' copper research'}>
        <div className="section-label"><span>{job.instrument} · {horizonLabel(job.instrument)}</span><span className="status-pill">{released?'Copper returned':'Research in progress'}</span></div>
        <h3>{MARKETS[job.instrument]}</h3>
        {released?<p>{job.audit?'One copper was returned to your available balance.':job.reason||'Research closed before a forecast could be issued. One copper was returned to your available balance.'}</p>:
        <><p><strong>{researchDuration(job.activeResearchMs)}</strong> of active research recorded. The minimum is {Math.ceil(job.minimumResearchMs/60000)} minutes.</p>
            <p>Minimum active research remaining: {researchDuration(Math.max(0,job.minimumResearchMs-job.activeResearchMs))}. Progress updates after a block of work is saved.</p>
            <ClosingCountdown cutoff={job.maturesAt}/>
            <HeldMarketUpdate instrument={job.instrument} referenceAt={job.referenceAt} referencePrice={job.referencePrice} venue={job.venue} maturesAt={job.maturesAt}/>
            <p>{job.completedChecks} {job.completedChecks===1?'check':'checks'} completed. One copper is reserved.</p>
            <p>The finished reading appears here in <strong>Previous predictions</strong>. You can leave and sign in again.{job.delivery==='email'?' Your wallet email preferences apply to this request.':''}</p></>}
        {released&&job.audit&&<><CopperAuditResult audit={job.audit}/><button type="button" className="text-action" onClick={downloadAudit}>Download research audit</button></>}
        <p className="muted-note">Research started {meccaTime(job.startedAt)}.<br/>Target close: {closeLabel(job.instrument,job.maturesAt)}</p>
    </article>;
}

export function ClosingCountdown({cutoff}:{cutoff:number}){
    const [now,setNow]=useState<number|null>(null);
    useEffect(()=>{
        const tick=()=>setNow(Date.now());
        tick();
        const timer=window.setInterval(tick,1000);
        return()=>window.clearInterval(timer);
    },[cutoff]);
    if(now==null)return null;
    const remaining=Math.ceil((cutoff-now)/1000);
    if(remaining<=0)return <p>Verification cutoff reached. Waiting for the original source to confirm the closing price.</p>;
    const days=Math.floor(remaining/86400),hours=Math.floor(remaining%86400/3600),minutes=Math.floor(remaining%3600/60),seconds=remaining%60;
    return <p><time dateTime={new Date(cutoff).toISOString()}>{days}d {hours}h {minutes}m {seconds}s</time> until the closing-price verification cutoff.</p>;
}

function researchDuration(ms:number){
    const seconds=Math.floor(ms/1000);
    return Math.floor(seconds/60)+' min '+seconds%60+' sec';
}

export function CopperEvidence({forecast}:{forecast:DemoReceipt['forecast']}){
    const evidence=forecast.copperResearch;
    if(!evidence||!evidence.groups.length)return null;
    const price=(value:number)=>marketPrice(forecast.instrument,value);
    function range(low:number,high:number){
        const lower=price(low),upper=price(high);
        return lower===upper?lower:lower+' to '+upper;
    }
    const alternatives=evidence.groups.filter(group=>group.family!==null);
    const full=evidence.groups.find(group=>group.family===null);
    const records=forecast.backtest.ent;
    const low=Math.min(...alternatives.map(group=>group.lowCenter)),high=Math.max(...alternatives.map(group=>group.highCenter));
    return <section className="receipt-status" aria-label="Copper research evidence">
        <h2>What the extra research found</h2>
        {evidence.audit&&<CopperAuditResult audit={evidence.audit}/>}
        <p>Necessity recorded <strong>{researchDuration(evidence.activeResearchMs)}</strong> of research and completed {evidence.completedChecks} checks using evidence frozen at {meccaTime(evidence.evidenceAt)}.</p>
        {alternatives.length>0&&<p>The full model estimated <strong>{price(forecast.estimate)}</strong>. With one group of signals set to neutral at a time, the central estimate {price(low)===price(high)?'was '+price(low):'ranged from '+range(low,high)}. This measures how much those inputs can move the estimate.</p>}
        {evidence.jointHits!=null?<p><strong>{evidence.jointHits} of {records.count} earlier closes met both historical eligibility checks at once.</strong> Each landed inside the forecast range and within 12% of the estimate. At least 70% had to pass before this reading could be issued.</p>:<p>The full model included the close in its range {records.rangeHits} times out of {records.count}. The close was within 12% of the estimate {records.toleranceHits} times.</p>}
        <details className="research-detail"><summary>Inspect the individual checks</summary>
            <p>Each replay used the same past outcomes. Repeating a test checks how sensitive the model is to its assumptions. It adds no new observed market outcomes.</p>
            {full&&<p>Across {full.runs} full-input {full.runs===1?'replay':'replays'} with different simulated thresholds, the lowest range score was {full.lowHits} of {full.cases} closes and the lowest 12% score was {full.lowToleranceHits} of {full.cases}. {full.lowJointHits!=null&&<> At least {full.lowJointHits} of {full.cases} passed both conditions together in every replay.</>}</p>}
            <dl className="receipt-ledger">{evidence.groups.map(group=><div key={group.family??'all-inputs'}>
                <dt>{group.family?'Neutralizing '+group.family.replace(/[-_]/g,' '):'All signals included'}</dt>
                <dd>{group.runs} {group.runs===1?'replay':'replays'} · central estimate {range(group.lowCenter,group.highCenter)} · range included {group.lowHits===group.highHits?group.lowHits:group.lowHits+'–'+group.highHits} of {group.cases} past closes.</dd>
            </div>)}</dl>
            <p>Research began {meccaTime(evidence.startedAt)} and finished {meccaTime(evidence.completedAt)}.</p>
        </details>
    </section>;
}

function settlementExplanation(r:DemoReceipt) {
    if(r.usesScoreTerms)return r.status==='consumed'?'The verified price accuracy reached 70%. One copper was used.':'The verified price accuracy fell below 70%. One copper was returned.';
    if(!r.usesResearchTerms)return r.status==='refunded'
        ?'The closing price fell outside ±12% of the forecast. One copper was returned.'
        :'The closing price was within ±12% of the forecast. One copper was used.';
    if(r.status==='consumed')return 'The verified close was inside the published range and within 12% of the estimate. One copper was used.';
    if(r.settlementReason==='outside_range')return 'The close fell outside the published price range. One copper was returned.';
    if(r.settlementReason==='outside_tolerance')return 'The close was more than 12% from the estimate. One copper was returned.';
    if(r.settlementReason==='outside_both')return 'The close fell outside the published range and was more than 12% from the estimate. One copper was returned.';
    return 'One copper was returned to your available balance.';
}

function mailStatusLabel(status:string){
    switch(status){
        case 'sent':return 'accepted by the mail provider';
        case 'queued':return 'queued for sending';
        case 'unconfirmed':return 'delivery could not be confirmed';
        default:return 'delivery service unavailable';
    }
}

export function ReceiptStatus({item:r}:{item:DemoReceipt}){
    const pending=r.status==='held';
    async function download(){const {downloadBlob}=await import('@/lib/client/export-pdf');downloadBlob(JSON.stringify(r,null,2),`necessity-copper-${r.instrument.toLowerCase()}-${r.id}.json`,'application/json');}
    return <section className="receipt-status" aria-label="Copper settlement"><span className="eyebrow">YOUR COPPER RECEIPT</span><h2>{pending?'Forecast ready · copper held':copperState[r.status]}</h2>
        {pending?<p>One copper stays reserved until the target close is verified. {r.usesScoreTerms?'A verified price accuracy of 70% or higher uses the copper. Below 70%, it returns.':r.usesResearchTerms?'It returns if the close is outside the published range or more than 12% from the estimate.':'It returns if the close falls outside ±12% of the estimate.'}</p>:
        <p>{settlementExplanation(r)} {r.observed!=null&&<>Observed close: <strong>{marketPrice(r.instrument,r.observed)}</strong>. </>}{r.sourceUrl&&<a href={r.sourceUrl} target="_blank" rel="noopener noreferrer">Price source</a>}</p>}
        {pending&&<ClosingCountdown cutoff={r.maturesAt??r.forecast.maturesAt}/>}
        {r.realizedScore&&<p>Realized price accuracy: <strong>{r.realizedScore.label}</strong>. {r.usesScoreTerms?'The verified closing price is the denominator.':'This earlier receipt settled under its original terms.'}</p>}
        <p className="muted-note">{pending?'Target close: '+closeLabel(r.instrument,r.maturesAt??r.forecast.maturesAt):'Settled: '+meccaTime(r.settledAt)}<br/>{r.emailStatus==='wallet_only'?'Saved to your wallet.':<>{pending?'Reminder email':'Result email'}: {mailStatusLabel(r.emailStatus)}.</>}</p>
        {r.readyEmailStatus&&r.readyEmailStatus!=='wallet_only'&&<p className="muted-note">Forecast-ready email: {mailStatusLabel(r.readyEmailStatus)}.</p>}
        <button className="text-action" onClick={download}>Download copper receipt</button>
    </section>;
}
