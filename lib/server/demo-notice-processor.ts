import { isListedMarket, isMarket, listingCurrency } from '../core/forecast-markets.ts';
import { DAY } from '../core/trial.ts';

type Notice={id:string,kind:'reminder'|'result',email:string,instrument:string,status:string,observed:string|null,matures_at:number,attempts:number};
type Bindings = {
    db:D1Database; now:()=>number;
    send:(email:string,subject:string,text:string,idempotencyKey:string)=>Promise<void>;
};
export async function processDueNotices({db:d,now:clock,send}:Bindings,limit:number) {
    const now=clock();
    const rows=await d.prepare(`SELECT m.id,m.kind,m.attempts,a.email,f.instrument,f.status,f.observed,f.matures_at
        FROM demo_mail m JOIN demo_forecasts f ON f.id=m.forecast_id JOIN demo_accounts a ON a.user_id=f.user_id
        WHERE m.sent_at IS NULL AND m.available_at<=? AND m.lease_until<=? AND
        ((m.kind='reminder' AND f.status='held' AND f.matures_at>?) OR (m.kind='result' AND f.status IN ('consumed','refunded')))
        ORDER BY m.available_at,m.id LIMIT ?`).bind(now,now,now,limit).all<Notice>();
    let accepted=0,retry=0;
    for(const r of rows.results) {
        const lease=clock()+60000;
        const owned=await d.prepare(`UPDATE demo_mail SET lease_until=?,attempts=attempts+1 WHERE id=? AND sent_at IS NULL AND lease_until<=? RETURNING id`).bind(lease,r.id,clock()).first();
        if(!owned)continue;
        const subject=r.kind==='reminder'?r.instrument+' forecast reminder':r.instrument+' forecast: copper '+r.status;
        const cutoff=new Date(r.matures_at).toISOString().slice(0,16).replace('T',' ')+' UTC';
        const currency=isMarket(r.instrument)?listingCurrency(r.instrument):'USD';
        const target=isListedMarket(r.instrument)
            ? `Your ${r.instrument} forecast uses the ${new Date(r.matures_at-DAY).toISOString().slice(0,10)} trading session close. Its verification cutoff is ${cutoff}.`
            : `Your ${r.instrument}/${currency} forecast uses the daily close at ${cutoff}.`;
        const message=r.kind==='reminder'?target+' One demo copper is held. We will check the original exchange and send your result when its close is verified.':
            target+` The original exchange reported ${currency} ${r.observed}. `+
            (r.status==='refunded'?'The close fell outside the fixed ±12% band around the estimate. One demo copper was returned to your account.':'The close was within the fixed ±12% band around the estimate. One demo copper was used and was not returned.');
        try {
            await send(r.email,subject,message+'\n\nYour private receipt is in Necessity under Previous Predictions.','demo-notice-'+r.id);
            await d.prepare('UPDATE demo_mail SET sent_at=?,lease_until=0 WHERE id=? AND lease_until=?').bind(clock(),r.id,lease).run();accepted++;
        } catch {
            // Retain the outbox so a provider outage does not change credit or falsely report delivery.
            const delay=Math.min(6*3600000,60000*2**Math.min(9,r.attempts));
            await d.prepare('UPDATE demo_mail SET lease_until=0,available_at=? WHERE id=? AND lease_until=?').bind(clock()+delay,r.id,lease).run();retry++;
        }
    }
    return {configured:true,accepted,retry};
}
