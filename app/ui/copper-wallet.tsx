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
export function CopperTerms(){
    return <div className="copper-terms"><div className="copper-heading"><Coin/><strong>One demo forecast</strong></div>
        <p>Use your welcome forecast in Explore or reserve it here for an eligible market forecast. Opening a wallet keeps your result under your verified email. Earlier wallets keep their existing credits.</p>
        <p>Once locked, the copper stays on hold until the exchange confirms the target close. If the close is within ±12% of the forecast estimate, the copper is used. If the forecast misses, you get it back. Copper has no cash value.</p></div>;
}
export function QuoteReview({quote:q,wallet,onConfirm,onReset,busy}:{quote:DemoQuote;wallet:DemoWallet;onConfirm:(mode:Delivery)=>void;onReset:()=>void;busy:boolean}){
    const [consent,setConsent]=useState(false),[mode,setMode]=useState<Delivery|''>('');
    const [expired,setExpired]=useState(()=>Date.now()>=q.expiresAt);
    useEffect(()=>{
        const check=()=>setExpired(Date.now()>=q.expiresAt);
        check();
        const timer=window.setTimeout(check,Math.max(1,q.expiresAt-Date.now()+10));
        return()=>window.clearTimeout(timer);
    },[q.expiresAt]);
    return <section className="quote-review" aria-label="Review market check">
        <h2>{MARKETS[q.instrument]} · {q.instrument}</h2>
        <p>{horizonLabel(q.instrument)}. Both historical scores must reach 70% to save a forecast. This check used {q.cases} completed forecasts.</p>
        <dl className="quote-metrics"><div><dt>Outcomes inside the forecast range</dt><dd>{Math.round(q.rangeCoverage*q.cases/100)} of {q.cases}</dd></div>
            <div><dt>Outcomes within ±12% of the estimate</dt><dd>{Math.round(q.toleranceCoverage*q.cases/100)} of {q.cases}</dd></div></dl>
        <p className="muted-note">The probability that this prediction will be right is unknown.{q.skillStatus==='no-added-skill'?' The ENT model did not beat both benchmarks on this check.':''}</p>
        <div className="quote-target">Reference close: {closeLabel(q.instrument,q.referenceAt)}<br/>Target close: {closeLabel(q.instrument,q.maturesAt)}</div>
        {!q.eligible?<p className="quote-verdict"><strong>Below the demo minimum.</strong> Your balance is unchanged.</p>:
         expired?<p className="quote-verdict"><strong>This check expired.</strong> Check the market again to request a current forecast.</p>:
         <form onSubmit={event=>{event.preventDefault();if(consent&&(mode==='wallet'||mode==='email')&&!busy&&wallet.available>0&&Date.now()<q.expiresAt)onConfirm(mode);}}>
            <p>Confirm by {meccaTime(q.expiresAt)}.</p>
            <fieldset className="delivery-options" disabled={busy}><legend>Where do you want your result?</legend>
                <label className="accept-line"><input type="radio" name="delivery" value="wallet" required checked={mode==='wallet'} onChange={()=>setMode('wallet')}/><span>In my wallet only</span></label>
                {wallet.mailReady?<label className="accept-line"><input type="radio" name="delivery" value="email" required checked={mode==='email'} onChange={()=>setMode('email')}/><span>In my wallet, with reminder and result emails to {wallet.email}</span></label>:
                <p className="muted-note">Email delivery is currently unavailable. Your wallet can still receive the result.</p>}
            </fieldset>
            <label className="accept-line" htmlFor="copper-agreement"><input id="copper-agreement" type="checkbox" required checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/>
                <span>I agree to lock one copper until the target close is verified. I get it back if the close falls outside ±12% of the forecast estimate.</span></label>
            <Button type="submit" className="calculate-button" disabled={busy||wallet.available<1}>{busy?'Confirming…':'Confirm and lock one copper'}</Button>
         </form>}
        <button className="text-action" disabled={busy} onClick={onReset}>Choose another market</button>
    </section>;
}
export function ReceiptStatus({item:r}:{item:DemoReceipt}){
    const pending=r.status==='held';
    async function download(){const {downloadBlob}=await import('@/lib/client/export-pdf');downloadBlob(JSON.stringify(r,null,2),`necessity-copper-${r.instrument.toLowerCase()}-${r.id}.json`,'application/json');}
    return <section className="receipt-status" aria-label="Copper settlement"><span className="eyebrow">YOUR COPPER RECEIPT</span><h2>{copperState[r.status]}</h2>
        {pending?<p>One copper remains locked until the target close is verified. If the market data is late, the hold stays in place.</p>:
        <p>{r.status==='refunded'?'The forecast missed ±12%. One copper was returned to your balance.':'The closing price was within ±12% of the forecast. One copper was used.'}
        {r.observed!=null&&<> Observed close: <strong>{marketPrice(r.instrument,r.observed)}</strong>.</>} {r.sourceUrl&&<a href={r.sourceUrl} target="_blank" rel="noopener noreferrer">Price source</a>}</p>}
        <p className="muted-note">{pending?'Target: '+closeLabel(r.instrument,r.forecast.maturesAt):'Settled: '+meccaTime(r.settledAt)}<br/>{r.emailStatus==='wallet_only'?'Delivery: saved to your wallet.':<>{pending?'Reminder email':'Result email'}: {r.emailStatus==='not_configured'?'delivery service not connected':r.emailStatus==='sent'?'accepted by the mail provider':'queued; delivery not yet confirmed'}.</>}</p>
        <button className="text-action" onClick={download}>Download copper receipt</button>
    </section>;
}
