'use client';
import { Button } from '@/components/ui/button';
import { useEffect, useRef, useState } from 'react';
import { closeLabel, horizonLabel } from './market-interests';
import { NotificationPreferences } from './notification-preferences';
import { Coin } from './brand';
import { meccaTime } from '@/lib/core/predictions';
import { MARKETS, marketPrice } from '@/lib/core/forecast-markets';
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
        <p>Each verified email account gets two copper tokens once. The free preview uses no copper. You can reserve one token for a forecast on an eligible stock, ETF or cryptocurrency. Copper has no cash value.</p>
        <CopperResearchTerms/>
        <p>Confirming reserves one copper. If the research cannot issue a qualifying forecast, your copper returns. {newCopperTerms}</p></div>;
}

export function WalletOverview({wallet}:{wallet:DemoWallet}){
    const afterClose=wallet.returned-wallet.returnedBeforeIssue;
    return <section className="wallet-overview" aria-labelledby="wallet-balance-title">
        <h2 id="wallet-balance-title">Your copper balance</h2>
        <p>Your account gets a one-time grant of {wallet.granted} copper tokens. Your free preview uses no copper.</p>
        <dl className="wallet-balances">
            <div><dt>Available</dt><dd>{wallet.available}</dd></div>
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

export function QuoteReview({quote:q,wallet,onConfirm,onReset,busy}:{quote:DemoQuote;wallet:DemoWallet;onConfirm:(mode:Delivery)=>void;onReset:()=>void;busy:boolean}){
    const [consent,setConsent]=useState(false),[mode,setMode]=useState<Delivery>('wallet');
    const confirmation=useRef<HTMLDialogElement>(null);
    const [expired,setExpired]=useState(()=>Date.now()>=q.expiresAt);
    useEffect(()=>{
        const check=()=>setExpired(Date.now()>=q.expiresAt);
        check();
        const timer=window.setTimeout(check,Math.max(1,q.expiresAt-Date.now()+10));
        return()=>window.clearTimeout(timer);
    },[q.expiresAt]);
    const hasJointCheck=Number.isInteger(q.jointHits)&&q.jointHits>=0&&q.jointHits<=q.cases;
    return <section className="quote-review" aria-label="Review market check">
        <h2>{MARKETS[q.instrument]} · {q.instrument}</h2>
        <p>The forecast targets the closing price after {horizonLabel(q.instrument)}. The preliminary check tested {q.cases} earlier forecasts.</p>
        <dl className="quote-metrics"><div><dt>Closes inside the predicted range</dt><dd>{Math.round(q.rangeCoverage*q.cases/100)} of {q.cases}</dd></div>
            <div><dt>Closes within 12% of the predicted price</dt><dd>{Math.round(q.toleranceCoverage*q.cases/100)} of {q.cases}</dd></div></dl>
        {hasJointCheck&&<p><strong>{q.jointHits} of {q.cases} past closes met both conditions at once.</strong> Each was inside the forecast range and within 12% of the estimate. A copper reading requires at least 70% of earlier closes to meet this rule. This historical check determines eligibility. Your token settles against the separate price accuracy score at the actual close.{q.skillStatus==='no-added-skill'?' At least one simpler method performed as well on this check.':''}</p>}
        <div className="quote-target">Reference close: {closeLabel(q.instrument,q.referenceAt)}<br/>Target close: {closeLabel(q.instrument,q.maturesAt)}</div>
        {!hasJointCheck?<p className="quote-verdict"><strong>A new check is needed.</strong> Check this market again to see how many earlier forecasts met both copper conditions.</p>:
         !q.eligible?<p className="quote-verdict"><strong>Below the 70% minimum.</strong> This check used no copper.</p>:
         expired?<p className="quote-verdict"><strong>This check expired.</strong> Check the market again for a current forecast window.</p>:
         <form onSubmit={event=>{
             event.preventDefault();
             if(consent&&!busy&&wallet.available>0&&Date.now()<q.expiresAt&&!confirmation.current?.open)confirmation.current?.showModal();
         }}>
            <CopperResearchTerms/>
            <p>{newCopperTerms}</p>
            <details className="research-detail"><summary>How the price score is calculated</summary><p>Start at 100 and subtract the percentage by which the estimate missed the verified closing price. The lowest possible score is zero.</p></details>
            <p>Confirm by {meccaTime(q.expiresAt)}. Once you confirm, you can close the app and return to <strong>Previous predictions</strong> with the same account.</p>
            <fieldset className="delivery-options" disabled={busy}><legend>How would you like to receive updates?</legend>
                <label className="accept-line"><input type="radio" name="delivery" value="wallet" required checked={mode==='wallet'} onChange={()=>setMode('wallet')}/><span>In my wallet only</span></label>
                {wallet.mailReady?<label className="accept-line"><input type="radio" name="delivery" value="email" required checked={mode==='email'} onChange={()=>setMode('email')}/><span>Use my wallet email preferences</span></label>:
                <p className="muted-note">Email delivery is currently unavailable. Sign back in to read the forecast and the outcome.</p>}
            </fieldset>
            {mode==='email'&&<a href="#wallet-email-settings">Review email preferences below</a>}
            <label className="accept-line" htmlFor="copper-agreement"><input id="copper-agreement" type="checkbox" required checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/>
                <span>I agree to reserve one copper now. I get it back if research cannot issue a qualifying forecast or if the final price accuracy is below 70%. A score of exactly 70% or higher uses the copper.</span></label>
            <Button type="submit" className="calculate-button" disabled={busy||wallet.available<1} aria-haspopup="dialog">{busy?'Starting research…':'Review copper reservation'}</Button>
            <dialog ref={confirmation} className="copper-confirmation" aria-labelledby="copper-confirm-title" aria-describedby="copper-confirm-balance copper-confirm-terms">
                <h3 id="copper-confirm-title">Use one copper token for a forecast covering at least 12 days?</h3>
                <p id="copper-confirm-balance">{wallet.available>0?<>Available copper will go from <strong>{wallet.available}</strong> to <strong>{wallet.available-1}</strong> when you confirm.</>:<>You have no copper available to reserve.</>}</p>
                <p id="copper-confirm-terms">This {q.instrument} forecast covers {horizonLabel(q.instrument)} from the reference close. Your token stays reserved until the closing price is verified. If the research cannot issue a forecast, it returns early.</p>
                <p><strong>Target close</strong><br/>{closeLabel(q.instrument,q.maturesAt)}</p>
                <div className="copper-confirm-actions">
                    <Button type="button" variant="outline" onClick={()=>confirmation.current?.close()}>Cancel</Button>
                    <Button type="button" disabled={busy||wallet.available<1} onClick={()=>{
                        if(!confirmation.current?.open)return;
                        confirmation.current.close();
                        if(consent&&!busy&&wallet.available>0&&Date.now()<q.expiresAt)onConfirm(mode);
                    }}>Confirm</Button>
                </div>
            </dialog>
         </form>}
        {q.eligible&&!expired&&mode==='email'&&<div id="wallet-email-settings"><NotificationPreferences mailReady={wallet.mailReady}/></div>}
        <button className="text-action" disabled={busy} onClick={onReset}>Choose another market</button>
    </section>;
}

export function CopperJobCard({job}:{job:DemoWallet['jobs'][number]}){
    const released=job.status==='released';
    return <article className="prediction-card" aria-label={MARKETS[job.instrument]+' copper research'}>
        <div className="section-label"><span>{job.instrument} · {horizonLabel(job.instrument)}</span><span className="status-pill">{released?'Copper returned':'Research in progress'}</span></div>
        <h3>{MARKETS[job.instrument]}</h3>
        {released?<p>{job.reason||'Research closed before a forecast could be issued. One copper was returned to your available balance.'}</p>:
        <><p><strong>{researchDuration(job.activeResearchMs)}</strong> of active research recorded. The minimum is {Math.ceil(job.minimumResearchMs/60000)} minutes.</p>
            <p>Minimum active research remaining: {researchDuration(Math.max(0,job.minimumResearchMs-job.activeResearchMs))}. Progress updates after a block of work is saved.</p>
            <ClosingCountdown cutoff={job.maturesAt}/>
            <p>{job.completedChecks} {job.completedChecks===1?'check':'checks'} completed. One copper is reserved.</p>
            <p>The finished reading appears here in <strong>Previous predictions</strong>. You can leave and sign in again.{job.delivery==='email'?' Your wallet email preferences apply to this request.':''}</p></>}
        <p className="muted-note">Target close: {closeLabel(job.instrument,job.maturesAt)}</p>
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

export function ReceiptStatus({item:r}:{item:DemoReceipt}){
    const pending=r.status==='held';
    async function download(){const {downloadBlob}=await import('@/lib/client/export-pdf');downloadBlob(JSON.stringify(r,null,2),`necessity-copper-${r.instrument.toLowerCase()}-${r.id}.json`,'application/json');}
    return <section className="receipt-status" aria-label="Copper settlement"><span className="eyebrow">YOUR COPPER RECEIPT</span><h2>{pending?'Forecast ready · copper held':copperState[r.status]}</h2>
        {pending?<p>One copper stays reserved until the target close is verified. {r.usesScoreTerms?'A verified price accuracy of 70% or higher uses the copper. Below 70%, it returns.':r.usesResearchTerms?'It returns if the close is outside the published range or more than 12% from the estimate.':'It returns if the close falls outside ±12% of the estimate.'}</p>:
        <p>{settlementExplanation(r)} {r.observed!=null&&<>Observed close: <strong>{marketPrice(r.instrument,r.observed)}</strong>. </>}{r.sourceUrl&&<a href={r.sourceUrl} target="_blank" rel="noopener noreferrer">Price source</a>}</p>}
        {pending&&<ClosingCountdown cutoff={r.maturesAt??r.forecast.maturesAt}/>}
        {r.realizedScore&&<p>Realized price accuracy: <strong>{r.realizedScore.label}</strong>. {r.usesScoreTerms?'The verified closing price is the denominator.':'This earlier receipt settled under its original terms.'}</p>}
        <p className="muted-note">{pending?'Target close: '+closeLabel(r.instrument,r.maturesAt??r.forecast.maturesAt):'Settled: '+meccaTime(r.settledAt)}<br/>{r.emailStatus==='wallet_only'?'Saved to your wallet.':<>{pending?'Reminder email':'Result email'}: {r.emailStatus==='not_configured'?'delivery service unavailable':r.emailStatus==='sent'?'accepted by the mail provider':'queued for sending'}.</>}</p>
        {r.readyEmailStatus&&r.readyEmailStatus!=='wallet_only'&&<p className="muted-note">Forecast-ready email: {r.readyEmailStatus==='sent'?'accepted by the mail provider':r.readyEmailStatus==='queued'?'queued for sending':'delivery service unavailable'}.</p>}
        <button className="text-action" onClick={download}>Download copper receipt</button>
    </section>;
}
