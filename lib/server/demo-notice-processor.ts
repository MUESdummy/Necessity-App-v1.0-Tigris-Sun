import { isListedMarket, isMarket, listingCurrency } from '../core/forecast-markets.ts';
import { DAY } from '../core/trial.ts';
import { realizedPriceScore, usesResearchTerms, usesScoreTerms } from '../core/demo-policy.ts';
import { olderNoticesAllowed, readyAllowed, resultAllowed } from './notice-policies.ts';
import { enqueueWeeklySQL } from './job-notices.ts';

type Notice={id:string;kind:'ready'|'reminder'|'result'|'weekly'|'release';user_id:string;instrument:string;policy:string;
    status:string;observed:string|null;estimate:number|null;matures_at:number;attempts:number;report_at:number;checks:number;active_ms:number};
type Bindings = {
    db:D1Database;now:()=>number;
    recipient:(userId:string)=>Promise<string|null>;
    send:(email:string,subject:string,text:string,idempotencyKey:string)=>Promise<void>;
};
const events=`SELECT m.id,m.kind,m.attempts,f.user_id,f.instrument,f.status,f.policy,f.observed,f.matures_at,
    json_extract(f.payload,'$.estimate') estimate,m.created_at report_at,0 checks,0 active_ms,m.available_at,m.lease_until
    FROM demo_mail m JOIN demo_forecasts f ON f.id=m.forecast_id
    LEFT JOIN copper_mail_preferences p ON p.user_id=f.user_id
    WHERE m.sent_at IS NULL AND ((m.kind='reminder' AND f.status='held' AND f.matures_at>?1 AND ${olderNoticesAllowed})
    OR (m.kind='result' AND f.status IN ('consumed','refunded') AND ${resultAllowed}))
    UNION ALL
    SELECT m.id,'ready',m.attempts,f.user_id,f.instrument,f.status,f.policy,NULL,f.matures_at,NULL,m.available_at,0,0,m.available_at,m.lease_until
    FROM demo_research_mail m JOIN demo_forecasts f ON f.id=m.forecast_id JOIN demo_research_jobs j ON j.id=f.id AND j.user_id=f.user_id
    LEFT JOIN copper_mail_preferences p ON p.user_id=f.user_id
    WHERE m.sent_at IS NULL AND f.matures_at>?1 AND f.status='held' AND j.state='ready' AND j.delivery='email' AND ${readyAllowed}
    UNION ALL
    SELECT m.id,m.kind,m.attempts,j.user_id,j.instrument,m.job_state,'',NULL,j.matures_at,NULL,m.report_at,m.checks,m.active_ms,m.available_at,m.lease_until
    FROM copper_job_mail m JOIN demo_research_jobs j ON j.id=m.job_id JOIN copper_mail_preferences p ON p.user_id=j.user_id
    WHERE m.sent_at IS NULL AND j.delivery='email' AND ((m.kind='release' AND p.refund=1 AND j.state IN ('released','ineligible'))
    OR (m.kind='weekly' AND p.weekly=1 AND j.state IN ('ready','researching') AND m.expires_at>?1
    AND EXISTS(SELECT 1 FROM demo_forecasts f WHERE f.id=j.id AND f.user_id=j.user_id AND f.status='held')))`;

const fmtUTC=(stamp:number)=>new Date(stamp).toISOString().slice(0,16).replace('T',' ')+' UTC';
// Include earlier releases' deliveries in the first rolling window after upgrade.
const recentMail = `SELECT f.user_id FROM demo_mail m JOIN demo_forecasts f ON f.id=m.forecast_id WHERE m.sent_at>?3
    UNION ALL SELECT f.user_id FROM demo_research_mail m JOIN demo_forecasts f ON f.id=m.forecast_id WHERE m.sent_at>?3
    UNION ALL SELECT j.user_id FROM copper_job_mail m JOIN demo_research_jobs j ON j.id=m.job_id WHERE m.sent_at>?3`;
function compose(r:Notice) {
    const currency=isMarket(r.instrument)?listingCurrency(r.instrument):'USD';
    const cutoff=fmtUTC(r.matures_at);
    const target=isListedMarket(r.instrument)
        ? `Your ${r.instrument} forecast uses the ${new Date(r.matures_at-DAY).toISOString().slice(0,10)} trading session close. Its verification cutoff is ${cutoff}.`
        : `Your ${r.instrument}/${currency} forecast uses the daily close at ${cutoff}.`;
    let headline:string,message:string;
    switch(r.kind){
        case 'ready':
            headline='copper forecast is ready';
            message='Your research is complete. Sign in with the same email to see the forecast, its price range and the evidence.\n\n'+target;
            break;
        case 'reminder':
            headline='forecast reminder';
            message=target+' One demo copper is held while we wait for the verified close.';
            break;
        case 'weekly': {
            headline='weekly copper update';
            const stage=r.status==='ready'
                ? 'Your forecast is ready. Your copper is reserved until we verify the closing price.'
                : r.checks>0
                    ? 'Your copper is reserved. We’re checking how the forecast holds up when the inputs change.'
                    : 'Your copper is reserved for this research. The first checks are pending.';
            message=`Update for ${fmtUTC(r.report_at).slice(0,10)}: ${stage} The closing-price check is due ${cutoff}.`;
            break;
        }
        case 'release':
            headline='copper returned';
            message='The research ended before a forecast could be issued. One demo copper was returned to your account. Your wallet shows the reason and your available balance.';
            break;
        case 'result':
            headline=r.status==='refunded'?'verified result · copper returned':'verified forecast result';
            message=target+` The original exchange reported ${currency} ${r.observed}.`;
            if(usesScoreTerms(r.policy)){
                const score=realizedPriceScore(Number(r.estimate),Number(r.observed));
                message+=` Your forecast scored ${score.label}. ${r.status==='refunded'?'The score fell below 70%. One demo copper was returned to your account.':'The score met the 70% threshold. One demo copper was used.'}`;
            }else if(usesResearchTerms(r.policy)){
                message+=r.status==='refunded'?' The close missed the forecast range or the ±12% limit around the estimate. One demo copper was returned to your account. Your receipt shows which limit was missed.':
                    ' The close was inside the forecast range and within ±12% of the estimate. One demo copper was used.';
            }else{
                message+=r.status==='refunded'?' The close fell outside the fixed ±12% band around the estimate. One demo copper was returned to your account.':
                    ' The close was within the fixed ±12% band around the estimate. One demo copper was used and was not returned.';
            }
            break;
    }
    return {subject:`Necessity · ${r.instrument} ${headline}`,
        text:message+'\n\nSign in to your Necessity wallet to see your activity or change email updates.'};
}

export async function processDueNotices({db:d,now:clock,send,recipient}:Bindings,limit:number) {
    const now=clock(),bound=Math.max(1,Math.min(50,Math.trunc(limit)||1));
    await d.prepare(enqueueWeeklySQL).bind(now,bound).run();
    const rows=await d.prepare(`WITH eligible AS (
        SELECT e.*,ROW_NUMBER() OVER (PARTITION BY e.user_id ORDER BY e.available_at,e.id) AS position
        FROM (${events}) e WHERE e.available_at<=?1 AND e.lease_until<=?1
        AND NOT EXISTS (SELECT 1 FROM request_limits l WHERE l.key='forecast-email:'||e.user_id AND l.until>?1)
        AND e.user_id NOT IN (${recentMail})
    ) SELECT id,kind,user_id FROM eligible WHERE position=1 ORDER BY available_at,id LIMIT ?2`).bind(now,bound,now-DAY)
        .all<Pick<Notice,'id'|'kind'|'user_id'>>();
    let accepted=0,retry=0;
    for(const row of rows.results){
        const table=row.kind==='ready'?'demo_research_mail':row.kind==='weekly'||row.kind==='release'?'copper_job_mail':'demo_mail';
        const claimAt=clock(),lease=claimAt+60_000;
        const owned=await d.prepare(`UPDATE ${table} SET lease_until=?,attempts=attempts+1
            WHERE id=? AND sent_at IS NULL AND available_at<=? AND lease_until<=? RETURNING attempts`)
            .bind(lease,row.id,claimAt,claimAt).first<{attempts:number}>();
        if(!owned)continue;
        try{
            const address=await recipient(row.user_id);
            if(!address)throw Error('Contact unavailable');
            const key='forecast-email:'+row.user_id;
            // Reserve across all forecasts and outboxes before contacting the provider. If its
            // response is lost, allow for acceptance anywhere during the dispatch lease.
            const reservedUntil=lease+DAY;
            const slot=await d.prepare(`INSERT INTO request_limits (key,until) VALUES (?,?)
                ON CONFLICT(key) DO UPDATE SET until=excluded.until WHERE request_limits.until<=? RETURNING key`)
                .bind(key,reservedUntil,clock()).first();
            if(!slot)continue;
            const verified=await d.prepare(`SELECT * FROM (${events}) WHERE id=?2 AND user_id=?3 AND lease_until=?4 AND lease_until>?1`)
                .bind(clock(),row.id,row.user_id,lease).first<Notice>();
            if(!verified){
                await d.prepare('DELETE FROM request_limits WHERE key=? AND until=?').bind(key,reservedUntil).run();
                continue;
            }
            const message=compose(verified);
            await send(address,message.subject,message.text,'demo-notice-'+row.id);
            accepted++;
            const acceptedAt=clock();
            await d.prepare(`UPDATE ${table} SET sent_at=?,lease_until=0 WHERE id=? AND lease_until=?`).bind(acceptedAt,row.id,lease).run();
            await d.prepare('UPDATE request_limits SET until=? WHERE key=? AND until=?').bind(acceptedAt+DAY,key,reservedUntil).run();
        }catch{
            const delay=Math.min(6*3600000,60000*2**Math.min(9,owned.attempts-1));
            await d.prepare(`UPDATE ${table} SET lease_until=0,available_at=? WHERE id=? AND lease_until=?`)
                .bind(clock()+delay,row.id,lease).run();retry++;
        }
    }
    return {configured:true,accepted,retry};
}
