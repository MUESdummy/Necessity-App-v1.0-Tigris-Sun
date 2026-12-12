'use client';
import { Button } from '@/components/ui/button';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { branches, closeLabel, horizonLabel } from './market-interests';
import { NotificationPreferences } from './notification-preferences';
import { CopperAuditResult } from './copper-audit';
import {HeldMarketUpdate} from './held-market-update';
import { Coin } from './brand';
import { meccaTime } from '@/lib/core/predictions';
import { priceWindow } from '@/lib/core/forecast-window';
import {copperAlternatives,type CopperScreens} from '@/lib/core/copper-availability';
import {COPPER_CONFIDENCE_FLOOR,MIN_COPPER_STUDIES,copperConfidence} from '@/lib/core/copper-confidence';
import { MARKETS, marketField, marketPrice, type Market } from '@/lib/core/forecast-markets';
import { ErrorComparison, ThresholdDetails } from './threshold-review';
import type { wallet, quote } from '@/lib/server/demo-wallet';

export type DemoWallet = Awaited<ReturnType<typeof wallet>>;
export type DemoReceipt = DemoWallet['forecasts'][number];

export type DemoQuote = Awaited<ReturnType<typeof quote>>;
export type Delivery = 'wallet'|'email';
export type { CopperFunding } from '@/lib/core/copper-funding';
import type { CopperFunding } from '@/lib/core/copper-funding';
export const copperState = {held:'Copper held',refunded:'Copper returned',consumed:'Copper used'} as const;

export function receiptStatusLabel(item:DemoReceipt) {
    if(item.funding==='trial')return item.status==='held'?'Trial forecast ready · awaiting close':'Trial copper used';
    return item.status==='held'?'Forecast ready · copper held':copperState[item.status];
}

export function CopperResearchTerms(){
    return <p><strong>One token starts at least 10 minutes of active research.</strong> The app saves the market data and closing date you agree to, then tests the estimate with different thresholds and groups of signals. Your forecast appears in Previous predictions. If the research ends without a forecast, the reserved token becomes available again.</p>;
}

const newCopperTerms = 'After the closing price is verified, a score of 70% or higher uses one regular copper. Below 70%, the regular copper returns. For example, if the closing price is $100, an estimate from $70 through $130 uses the regular copper.';
const trialTerms = 'Trial copper runs the same research as regular copper. It stays reserved until the outcome is verified. The trial is used even if the final score is below 70%.';

export function CopperTerms(){
    return <div className="copper-terms"><div className="copper-heading"><Coin/><strong>Your starting tokens</strong></div>
        <p>Your wallet starts with two regular copper tokens and one free demo trial copper. Each token can research an eligible stock, ETF or cryptocurrency. Copper has no cash value.</p>
        <CopperResearchTerms/>
        <p>{trialTerms}</p><p>{newCopperTerms}</p></div>;
}

export function WalletOverview({wallet,onExplore}:{wallet:DemoWallet;onExplore?:()=>void}){
    const afterClose=wallet.returned-wallet.returnedBeforeIssue;
    const trial=wallet.trialCopper;
    return <section className="wallet-overview" aria-labelledby="wallet-balance-title">
        <h2 id="wallet-balance-title" tabIndex={-1}>Your copper balance</h2>
        {!!trial?.granted&&<section className="trial-copper-balance" aria-labelledby="trial-copper-title">
            <h3 id="trial-copper-title">Free demo trial copper</h3>
            <p className="trial-copper-status"><strong>{trial.available?'1 trial copper available':trial.held?'1 trial copper reserved':'Trial copper used'}</strong></p>
            <p>{trial.available?trialTerms:trial.held?'Follow the research in Previous predictions. Your trial can return only if research ends before a forecast is issued. After a forecast is issued, the trial stays reserved until the outcome is verified, then becomes used at every score.':'Your trial funded a forecast. You can reopen it in Previous predictions. The one-time trial stays used at every score.'}</p>
            {!!trial.available&&onExplore&&<Button type="button" variant="outline" onClick={onExplore}>Choose a market for trial copper</Button>}
        </section>}
        <h3>Regular copper</h3>
        <p>Your account receives {wallet.granted} regular copper tokens once.</p>
        <dl className="wallet-balances" aria-label="Regular copper balance">
            <div className="copper-available"><dt>Available</dt><dd>{wallet.available}</dd></div>
            <div><dt>Reserved</dt><dd>{wallet.held}</dd></div>
            <div><dt>Used</dt><dd>{wallet.consumed}</dd></div>
        </dl>
        <p>{wallet.returned>0?<><strong>{wallet.returned} {wallet.returned===1?'return':'returns'} so far.</strong> {wallet.returnedBeforeIssue} before a forecast was issued and {afterClose} after the market closed. Each return made one regular copper available again.</>:'No regular copper has been returned yet.'}</p>
        <details className="research-detail"><summary>How to use regular copper</summary>
            <ol><li>Choose a stock, ETF or cryptocurrency in Explore and check its eligibility for free.</li>
            <li>Confirm a closing date to reserve one token. Research takes at least 10 minutes of active work. Sign back in with the same email to see your reading here. If the research falls short, the token returns.</li>
            <li>{newCopperTerms} Earlier receipts keep the settlement terms you accepted.</li></ol>
        </details>
        <section className="token-outlook" aria-labelledby="future-token-title">
            <h3 id="future-token-title">Longer forecasts after beta</h3>
            <dl><div><dt>Silver</dt><dd>Research requiring more than 30 days</dd></div><div><dt>Gold</dt><dd>48-day forecast</dd></div></dl>
            <p>Silver and gold are planned after beta, once the measures prove useful and token purchases open. Longer observation can reveal slow changes. Each forecast window needs its own accuracy test.</p>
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

function OutcomeDate({symbol,cutoff,trial=false}:{symbol:Market;cutoff:number;trial?:boolean}){
    const window=priceWindow(symbol,cutoff);
    const title=trial?'Expected outcome · verification cutoff':window.closingSession?'Expected outcome or copper return · verification cutoff':'Target close · expected outcome or copper return';
    return <><div className="copper-outcome-date"><dt>{title}</dt>
        <dd><strong><time dateTime={new Date(cutoff).toISOString()}>{window.time}</time></strong></dd></div>
        {window.closingSession&&<div><dt>Target close · trading session</dt><dd><strong>{window.closingSession}</strong></dd></div>}</>;
}

function OutcomeTerms({trial=false}:{trial?:boolean}){
    if(trial)return <p>Your trial uses the same research and closing-price check as regular copper. If research cannot issue a forecast, the trial returns. If a forecast is issued, the trial stays reserved until the close is verified. It is then used even if the score is below 70%. Your regular copper balance stays the same.</p>;
    return <p>If research cannot issue a forecast, your copper returns early. Once the source publishes the closing price, a price accuracy score of <strong>70% or higher uses the copper</strong>. <strong>Below 70%, it returns</strong> to your wallet. If the close is unavailable, your copper stays reserved until it can be verified.</p>;
}

export function QuoteReview({quote:q,instrument,wallet,funding='regular',screens={},onConfirm,onReset,onCheck,onChooseMarket,busy,error=''}:{
    quote:DemoQuote|null;instrument:Market;wallet:DemoWallet;funding?:CopperFunding;
    onConfirm:(mode:Delivery)=>void;onReset:()=>void;onCheck:(instrument:Market)=>void;onChooseMarket:()=>void;
    busy:boolean;error?:string|Error;screens?:CopperScreens;
}){
    const [mode,setMode]=useState<Delivery>('wallet');
    const delivery=wallet.mailReady?mode:'wallet';
    const [openedAt]=useState(Date.now);
    const trial=funding==='trial';
    const token=trial?'demo trial copper':'regular copper';
    const available=trial?(wallet.trialCopper?.available??0):wallet.available;
    const expired=!!q&&openedAt>=q.expiresAt;
    const hasJointCheck=!!q&&Number.isInteger(q.cases)&&q.cases>0&&Number.isInteger(q.jointHits)&&q.jointHits>=0&&q.jointHits<=q.cases;
    const result=q?copperConfidence(q.jointHits,q.cases,{count:q.studyCount,jointHits:q.studyHits}):null;
    const hasScore=result?.confidenceScore!=null&&result.confidenceScore===q?.confidenceScore;
    const eligible=q?.eligible&&hasScore&&result?.eligible;
    const symbol=q?.instrument??instrument;
    const blocked=!!q&&!eligible&&!expired;
    const checking=!q&&!error;
    const canConfirm=!!q&&eligible&&!expired&&available>0;
    const examples=blocked?copperAlternatives(symbol,screens):[];
    const title=checking?'Checking '+MARKETS[symbol]:blocked?'This market did not qualify':canConfirm?'Reserve 1 '+token+' for '+MARKETS[symbol]+'?':'Copper eligibility check';
    return <CopperDialog title={title} actions={<>
        <Button type="button" variant="outline" disabled={busy} onClick={onReset}>Back</Button>
        {blocked&&<Button type="button" onClick={onChooseMarket}>Choose another market</Button>}
        {canConfirm&&<Button type="button" className="copper-check-button" disabled={busy} onClick={()=>{if(q&&!busy&&Date.now()<q.expiresAt)onConfirm(delivery);}}>{busy?'Reserving…':'Confirm reservation'}</Button>}
        {!canConfirm&&!blocked&&!checking&&available>0&&<Button type="button" onClick={()=>onCheck(symbol)}>Retry market check</Button>}
    </>}>
        <p><strong>{symbol} · {horizonLabel(symbol,q?.days)}</strong></p>
        {checking&&<div role="status" className="copper-check-status"><span className="copper-spinner" aria-hidden="true"/><span><strong>Checking this market’s eligibility…</strong><br/>We’re gathering source prices, checking the closing date and testing earlier forecasts. This can take up to 55 seconds. You can go back at any time. Your copper is still available.</span></div>}
        {q&&<>
            {q.historyProvider&&<p>Checked against <strong>{q.historyProvider}</strong>. The same source will be used to verify the close.</p>}
            {hasScore&&<p><strong>Historical confidence score · {q.confidenceScore!.toLocaleString('en',{maximumFractionDigits:2})}%</strong><br/>Copper requires a score above {COPPER_CONFIDENCE_FLOOR}%. This measures past results. It cannot tell you the chance of success today.</p>}
            {hasScore&&<p>Success rate across {q.studyCount} dated checks · <strong>{(100*q.studyHits/q.studyCount).toFixed(2)}%</strong>. This must also exceed 70%. Dates can overlap.</p>}
            {q.thresholdReview&&!expired&&<ErrorComparison sample={q.thresholdReview.all}/>}
            {blocked?<div role="status" className="copper-check-result"><strong>Your copper is still available.</strong>
                <p>{!hasScore?`A score needs at least ${MIN_COPPER_STUDIES} distinct dated forecasts and verified outcomes.`:
                    !result?.eligible?(100*q.studyHits<=COPPER_CONFIDENCE_FLOOR*q.studyCount?'The success rate across dated checks must be higher.':'The conservative score for separate windows must be higher.'):'The market did not pass the full source checks.'} No copper was reserved.</p>
                {examples.length>0&&<div className="copper-alternatives">
                    <p>These alternatives passed their latest check. Choose one for a fresh, free review.</p>
                    {examples.map(m=><Button key={m} type="button" variant="outline" onClick={()=>onCheck(m)}>Check {m}{marketField(m)!==marketField(symbol)?' · '+branches[marketField(m)].title:''}</Button>)}
                </div>}
            </div>:expired?<p role="status">This check expired. Request a fresh check to see the latest closing date.</p>:
            available<1?<p role="status">You have no copper available for this reservation.</p>:
            <><p>Confirming reserves <strong>1 {token}</strong>. Your available {trial?'trial':'regular'} balance will change from <strong className="copper-available">{available}</strong> to <strong className="copper-available">{available-1}</strong>.</p>
                <dl className="copper-window"><OutcomeDate symbol={symbol} cutoff={q.maturesAt} trial={trial}/>
                    <div><dt>Forecast starts at the reference close</dt><dd>{closeLabel(symbol,q.referenceAt)}</dd></div></dl>
                <p>Research starts when you confirm and takes at least 10 minutes of active work. Once it starts, you cannot undo this reservation.</p>
                <OutcomeTerms trial={trial}/>
                {wallet.mailReady&&<fieldset className="delivery-options" disabled={busy}><legend>Updates</legend>
                    <label><input type="radio" name="delivery" value="wallet" checked={mode==='wallet'} onChange={()=>setMode('wallet')}/> Wallet only</label>
                    <label><input type="radio" name="delivery" value="email" checked={mode==='email'} onChange={()=>setMode('email')}/> Apply my wallet email preferences</label>
                </fieldset>}
                {!wallet.mailReady&&<p className="muted-note">Updates will appear in your wallet. Email delivery is currently unavailable.</p>}
                {wallet.mailReady&&mode==='email'&&<details className="research-detail"><summary>Review my email preferences</summary><NotificationPreferences mailReady={wallet.mailReady}/></details>}
            </>}
            {q.thresholdReview&&!expired&&<ThresholdDetails review={q.thresholdReview}/>}
            {hasJointCheck&&!expired&&<details className="research-detail"><summary>How eligibility was checked</summary>
                <p>{q.studyCount} dated forecasts were checked. Their outcome windows can overlap. {q.jointHits} of {q.cases} separate, nonoverlapping windows closed inside the range and within 12% of the estimate.</p>
                <p>The score is the one-sided 95% Wilson lower bound on that historical success rate. Market conditions can persist across windows, so this is an estimate of historical reliability. It is not a calibrated probability for this particular prediction.{q.skillStatus==='no-added-skill'?' At least one simpler method performed as well.':''}</p>
                <p>Quote expires {meccaTime(q.expiresAt)}.</p>
            </details>}
        </>}
        {error&&<p role="alert" className="error">{error instanceof Error?error.message:error}</p>}
    </CopperDialog>;
}

export function CopperReserved({item,wallet,onDone}:{item:DemoWallet['jobs'][number]|DemoReceipt;wallet:DemoWallet;onDone:()=>void}){
    const trial=item.funding==='trial';
    const token=trial?'demo trial copper':'copper';
    const reserved=item.status==='researching'||item.status==='held';
    const returned=item.status==='released'||item.status==='refunded';
    const startedAt='startedAt' in item?item.startedAt:item.confirmedAt;
    const settledAt='releasedAt' in item?item.releasedAt:item.settledAt;
    const state=reserved?'reserved':returned?'returned':'used';
    return <CopperDialog title={(trial?'Demo trial copper':'Copper')+' '+state} actions={<Button type="button" onClick={onDone}>View my predictions</Button>}>
        <p className="copper-receipt-balance"><strong>1 {token} {state}{reserved?' for this prediction':''} · <span className="copper-available">{trial?(wallet.trialCopper?.available??0)+' trial':wallet.available} available</span></strong></p>
        {trial&&<p>{wallet.available} regular copper available.</p>}
        <p><strong>{MARKETS[item.instrument]} · {item.instrument}</strong> · {horizonLabel(item.instrument,'forecast' in item?item.forecast.days??12:item.days??12)}</p>
        <dl className="copper-window"><div><dt>Research started</dt><dd>{meccaTime(startedAt)}</dd></div>
            {reserved?<OutcomeDate symbol={item.instrument} cutoff={item.maturesAt} trial={trial}/>:<div><dt>{returned?'Copper returned':'Copper used'}</dt><dd><strong>{meccaTime(settledAt)}</strong></dd></div>}</dl>
        {reserved&&<><ClosingCountdown cutoff={item.maturesAt}/><OutcomeTerms trial={trial}/></>}
        <p>{item.status==='researching'?'Research takes at least 10 minutes of active work. You can leave and reopen Previous predictions to check progress and read the forecast.':item.status==='held'?'Your forecast is ready in Previous predictions. Your copper stays reserved until the closing price is verified.':'Open Previous predictions to review the outcome.'}</p>
    </CopperDialog>;
}

export function CopperJobCard({job}:{job:DemoWallet['jobs'][number]}){
    const released=job.status==='released';
    const trial=job.funding==='trial';
    async function downloadAudit(){
        const {downloadBlob}=await import('@/lib/client/export-pdf');
        const record={id:job.id,instrument:job.instrument,funding:job.funding,startedAt:job.startedAt,releasedAt:job.releasedAt,maturesAt:job.maturesAt,reason:job.reason,audit:job.audit};
        downloadBlob(JSON.stringify(record,null,2),`necessity-copper-${job.instrument.toLowerCase()}-${job.id}-audit.json`,'application/json');
    }
    return <article className="prediction-card" aria-label={MARKETS[job.instrument]+' copper research'}>
        <div className="section-label"><span>{job.instrument} · {horizonLabel(job.instrument,job.days??12)}</span><span className="status-pill">{released?(trial?'Trial copper returned':'Copper returned'):(trial?'Trial research in progress':'Research in progress')}</span></div>
        <h3>{MARKETS[job.instrument]}</h3>
        {released?<p>{trial?'No forecast was issued. Your trial copper is available again.':job.audit?'One copper was returned to your available balance.':job.reason||'Research closed before a forecast could be issued. One copper was returned to your available balance.'}</p>:
        <><p><strong>{researchDuration(job.activeResearchMs)}</strong> of active research recorded. The minimum is {Math.ceil(job.minimumResearchMs/60000)} minutes.</p>
            <p>Minimum active research remaining: {researchDuration(Math.max(0,job.minimumResearchMs-job.activeResearchMs))}. Progress updates after a block of work is saved.</p>
            <ClosingCountdown cutoff={job.maturesAt}/>
            <HeldMarketUpdate instrument={job.instrument} referenceAt={job.referenceAt} referencePrice={job.referencePrice} venue={job.venue} maturesAt={job.maturesAt}/>
            <p>{job.completedChecks} {job.completedChecks===1?'check':'checks'} completed. {trial?'Your trial copper is reserved.':'One regular copper is reserved.'}</p>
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
        {evidence.jointHits!=null?<p><strong>{evidence.jointHits} of {records.count} earlier closes met both historical eligibility checks at once.</strong> Each landed inside the forecast range and within 12% of the estimate. {forecast.days===15?'The confidence check required a score above 70%.':'At least 70% had to pass before this reading could be issued.'}</p>:<p>The full model included the close in its range {records.rangeHits} times out of {records.count}. The close was within 12% of the estimate {records.toleranceHits} times.</p>}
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
    if(r.funding==='trial')return r.realizedScore?.met===false?'The final score fell below 70%. The one-time trial stays used after a forecast is issued.':'This forecast used the one-time trial copper. Your regular copper balance was unaffected.';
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
    const trial=r.funding==='trial';
    async function download(){const {downloadBlob}=await import('@/lib/client/export-pdf');downloadBlob(JSON.stringify(r,null,2),`necessity-copper-${r.instrument.toLowerCase()}-${r.id}.json`,'application/json');}
    return <section className="receipt-status" aria-label="Copper settlement"><span className="eyebrow">{trial?'YOUR TRIAL COPPER RECEIPT':'YOUR COPPER RECEIPT'}</span><h2>{receiptStatusLabel(r)}</h2>
        {pending?<p>{trial?'Your trial funded this forecast. The result will appear here once the closing price is verified. The trial stays used even if the forecast scores below 70%.':<>One copper stays reserved until the target close is verified. {r.usesScoreTerms?'A verified price accuracy of 70% or higher uses the copper. Below 70%, it returns.':r.usesResearchTerms?'It returns if the close is outside the published range or more than 12% from the estimate.':'It returns if the close falls outside ±12% of the estimate.'}</>}</p>:
        <p>{settlementExplanation(r)} {r.observed!=null&&<>Observed close: <strong>{marketPrice(r.instrument,r.observed)}</strong>. </>}{r.sourceUrl&&<a href={r.sourceUrl} target="_blank" rel="noopener noreferrer">Price source</a>}</p>}
        {pending&&<ClosingCountdown cutoff={r.maturesAt??r.forecast.maturesAt}/>}
        {r.realizedScore&&<p>Realized price accuracy: <strong>{r.realizedScore.label}</strong>. {r.usesScoreTerms?'The verified closing price is the denominator.':'This earlier receipt settled under its original terms.'}</p>}
        <p className="muted-note">{pending?'Target close: '+closeLabel(r.instrument,r.maturesAt??r.forecast.maturesAt):'Settled: '+meccaTime(r.settledAt)}<br/>{r.emailStatus==='wallet_only'?'Saved to your wallet.':<>{pending?'Reminder email':'Result email'}: {mailStatusLabel(r.emailStatus)}.</>}</p>
        {r.readyEmailStatus&&r.readyEmailStatus!=='wallet_only'&&<p className="muted-note">Forecast-ready email: {mailStatusLabel(r.readyEmailStatus)}.</p>}
        <button className="text-action" onClick={download}>Download copper receipt</button>
    </section>;
}
