'use client';
import { Button } from '@/components/ui/button';
import { useEffect, useState } from 'react';
import { closeLabel, horizonLabel } from './market-interests';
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
    return <p><strong>One copper starts at least 10 minutes of research to test what could change the forecast for your exact closing date.</strong> Necessity gathers market data and checks how the estimate changes when groups of signals are removed. More research can change the estimate. Its accuracy is measured once the market closes.</p>;
}

export function CopperTerms(){
    return <div className="copper-terms"><div className="copper-heading"><Coin/><strong>Your two copper tokens</strong></div>
        <p>Each verified email account gets two copper tokens once. The free preview uses no copper. You can reserve one token for a forecast on an eligible stock, ETF or cryptocurrency. Copper has no cash value.</p>
        <CopperResearchTerms/>
        <p>Your copper leaves the available balance when you confirm. You get it back if the research cannot issue a qualifying forecast, or if the verified close falls outside the published price range or more than 12% from the estimate.</p></div>;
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
            <li>Once we verify the closing price, we use the token if the price falls inside the forecast range and within 12% of the estimate. If it misses either test, the token returns. Your receipt shows the terms you accepted.</li></ol>
        </details>
    </section>;
}

export function QuoteReview({quote:q,wallet,onConfirm,onReset,busy}:{quote:DemoQuote;wallet:DemoWallet;onConfirm:(mode:Delivery)=>void;onReset:()=>void;busy:boolean}){
    const [consent,setConsent]=useState(false),[mode,setMode]=useState<Delivery>('wallet');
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
        {hasJointCheck&&<p><strong>{q.jointHits} of {q.cases} past closes met both conditions at once.</strong> Each was inside the forecast range and within 12% of the estimate. A copper reading requires at least 70% of earlier closes to meet this rule. Your copper returns if the future close misses either condition.{q.skillStatus==='no-added-skill'?' At least one simpler method performed as well on this check.':''}</p>}
        <div className="quote-target">Reference close: {closeLabel(q.instrument,q.referenceAt)}<br/>Target close: {closeLabel(q.instrument,q.maturesAt)}</div>
        {!hasJointCheck?<p className="quote-verdict"><strong>A new check is needed.</strong> Check this market again to see how many earlier forecasts met both copper conditions.</p>:
         !q.eligible?<p className="quote-verdict"><strong>Below the 70% minimum.</strong> This check used no copper.</p>:
         expired?<p className="quote-verdict"><strong>This check expired.</strong> Check the market again for a current forecast window.</p>:
         <form onSubmit={event=>{event.preventDefault();if(consent&&!busy&&wallet.available>0&&Date.now()<q.expiresAt)onConfirm(mode);}}>
            <CopperResearchTerms/>
            <p>Confirm by {meccaTime(q.expiresAt)}. Once you confirm, you can close the app and return to <strong>Previous predictions</strong> with the same account.</p>
            <fieldset className="delivery-options" disabled={busy}><legend>How would you like to receive updates?</legend>
                <label className="accept-line"><input type="radio" name="delivery" value="wallet" required checked={mode==='wallet'} onChange={()=>setMode('wallet')}/><span>In my wallet only</span></label>
                {wallet.mailReady?<label className="accept-line"><input type="radio" name="delivery" value="email" required checked={mode==='email'} onChange={()=>setMode('email')}/><span>In my wallet and by email when the forecast is ready, with a reminder and the verified result</span></label>:
                <p className="muted-note">Email delivery is currently unavailable. Sign back in to read the forecast and the outcome.</p>}
            </fieldset>
            <label className="accept-line" htmlFor="copper-agreement"><input id="copper-agreement" type="checkbox" required checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/>
                <span>I agree to reserve one copper now. I get it back if the research cannot issue a qualifying forecast, or if the verified close is outside the published price range or more than 12% from the estimate.</span></label>
            <Button type="submit" className="calculate-button" disabled={busy||wallet.available<1}>{busy?'Starting research…':'Start research with one copper'}</Button>
         </form>}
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
            <p>{job.completedChecks} {job.completedChecks===1?'check':'checks'} completed. One copper is reserved.</p>
            <p>The finished reading appears here in <strong>Previous predictions</strong>. You can leave and sign in again.{job.delivery==='email'?' You also requested an email when it is ready.':''}</p></>}
        <p className="muted-note">Target close: {closeLabel(job.instrument,job.maturesAt)}</p>
    </article>;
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
        {evidence.jointHits!=null?<p><strong>{evidence.jointHits} of {records.count} earlier closes met both copper conditions at once.</strong> Each landed inside the forecast range and within 12% of the estimate. At least 70% had to pass before this reading could be issued.</p>:<p>The full model included the close in its range {records.rangeHits} times out of {records.count}. The close was within 12% of the estimate {records.toleranceHits} times.</p>}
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
        {pending?<p>One copper stays reserved until the target close is verified. {r.usesResearchTerms?'It returns if the close is outside the published range or more than 12% from the estimate.':'It returns if the close falls outside ±12% of the estimate.'}</p>:
        <p>{settlementExplanation(r)} {r.observed!=null&&<>Observed close: <strong>{marketPrice(r.instrument,r.observed)}</strong>. </>}{r.sourceUrl&&<a href={r.sourceUrl} target="_blank" rel="noopener noreferrer">Price source</a>}</p>}
        <p className="muted-note">{pending?'Target close: '+closeLabel(r.instrument,r.forecast.maturesAt):'Settled: '+meccaTime(r.settledAt)}<br/>{r.emailStatus==='wallet_only'?'Saved to your wallet.':<>{pending?'Reminder email':'Result email'}: {r.emailStatus==='not_configured'?'delivery service unavailable':r.emailStatus==='sent'?'accepted by the mail provider':'queued for sending'}.</>}</p>
        {r.readyEmailStatus&&r.readyEmailStatus!=='wallet_only'&&<p className="muted-note">Forecast-ready email: {r.readyEmailStatus==='sent'?'accepted by the mail provider':r.readyEmailStatus==='queued'?'queued for sending':'delivery service unavailable'}.</p>}
        <button className="text-action" onClick={download}>Download copper receipt</button>
    </section>;
}
