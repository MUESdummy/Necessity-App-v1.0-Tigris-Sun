import { isListedMarket, isMarket, listingCurrency } from '../core/forecast-markets.ts';
import { DAY } from '../core/trial.ts';
import { COPPER_RESEARCH_POLICY, usesResearchTerms } from '../core/demo-policy.ts';

type Notice={id:string,kind:'ready'|'reminder'|'result',email:string,instrument:string,policy:string,status:string,observed:string|null,matures_at:number,attempts:number};
type Bindings = {
    db:D1Database; now:()=>number;
    send:(email:string,subject:string,text:string,idempotencyKey:string)=>Promise<void>;
};
export async function processDueNotices({db:d,now:clock,send}:Bindings,limit:number) {
    const now=clock();
    const rows=await d.prepare(`SELECT m.id AS id,m.kind,m.attempts,a.email,f.instrument,f.status,f.policy,f.observed,f.matures_at,m.available_at
        FROM demo_mail m JOIN demo_forecasts f ON f.id=m.forecast_id JOIN demo_accounts a ON a.user_id=f.user_id
        WHERE m.sent_at IS NULL AND m.available_at<=? AND m.lease_until<=?
        AND (f.policy='demo-copper-2026-11-27' OR f.policy LIKE '%/email')
        AND ((m.kind='reminder' AND f.status='held' AND f.matures_at>?) OR (m.kind='result' AND f.status IN ('consumed','refunded')))
        UNION ALL
        SELECT m.id,'ready' AS kind,m.attempts,a.email,f.instrument,f.status,f.policy,f.observed,f.matures_at,m.available_at
        FROM demo_research_mail m JOIN demo_forecasts f ON f.id=m.forecast_id JOIN demo_accounts a ON a.user_id=f.user_id
        JOIN demo_research_jobs j ON j.id=f.id AND j.user_id=f.user_id
        WHERE m.sent_at IS NULL AND m.available_at<=? AND m.lease_until<=? AND f.matures_at>?
        AND f.status='held' AND f.policy=? AND j.state='ready' AND j.delivery='email'
        ORDER BY available_at,id LIMIT ?`).bind(now,now,now,now,now,now,COPPER_RESEARCH_POLICY+'/email',limit).all<Notice>();
    let accepted=0,retry=0;
    for(const r of rows.results) {
        const lease=clock()+60000;
        const table=r.kind==='ready'?'demo_research_mail':'demo_mail';
        const owned=await d.prepare(`UPDATE ${table} SET lease_until=?,attempts=attempts+1 WHERE id=? AND sent_at IS NULL AND lease_until<=? RETURNING id`).bind(lease,r.id,clock()).first();
        if(!owned)continue;
        const subject=r.instrument+(r.kind==='ready'?' copper forecast is ready':r.kind==='reminder'?' forecast reminder':' forecast: copper '+r.status);
        const cutoff=new Date(r.matures_at).toISOString().slice(0,16).replace('T',' ')+' UTC';
        const currency=isMarket(r.instrument)?listingCurrency(r.instrument):'USD';
        const target=isListedMarket(r.instrument)
            ? `Your ${r.instrument} forecast uses the ${new Date(r.matures_at-DAY).toISOString().slice(0,10)} trading session close. Its verification cutoff is ${cutoff}.`
            : `Your ${r.instrument}/${currency} forecast uses the daily close at ${cutoff}.`;
        let message=target;
        if(r.kind==='ready') {
            message+=' Your research is complete. Sign in with the same email to see the forecast, its price range and the evidence.';
        } else if(r.kind==='reminder') {
            message+=' One demo copper is held. We will check the original exchange and send your result when its close is verified.';
        } else {
            message+=` The original exchange reported ${currency} ${r.observed}. `;
            if(usesResearchTerms(r.policy))
                message+=r.status==='refunded'?'The close missed the forecast range or the ±12% limit around the estimate. One demo copper was returned to your account. Your receipt shows which limit was missed.':
                    'The close was inside the forecast range and within ±12% of the estimate. One demo copper was used.';
            else
                message+=r.status==='refunded'?'The close fell outside the fixed ±12% band around the estimate. One demo copper was returned to your account.':'The close was within the fixed ±12% band around the estimate. One demo copper was used and was not returned.';
        }
        try {
            await send(r.email,subject,message+'\n\nYour private receipt is in Necessity under Previous Predictions.','demo-notice-'+r.id);
            await d.prepare(`UPDATE ${table} SET sent_at=?,lease_until=0 WHERE id=? AND lease_until=?`).bind(clock(),r.id,lease).run();accepted++;
        } catch {
            // Retain the outbox so a provider outage does not change credit or falsely report delivery.
            const delay=Math.min(6*3600000,60000*2**Math.min(9,r.attempts));
            await d.prepare(`UPDATE ${table} SET lease_until=0,available_at=? WHERE id=? AND lease_until=?`).bind(clock()+delay,r.id,lease).run();retry++;
        }
    }
    return {configured:true,accepted,retry};
}
