import type {MailAction} from './mail-template.ts';
import { isListedMarket, isMarket, listingCurrency } from '../core/forecast-markets.ts';
import { DAY } from '../core/trial.ts';
import { realizedPriceScore } from '../core/demo-policy.ts';
import { COPPER_TRIAL_POLICY, copperFunding, usesResearchTerms, usesScoreTerms } from '../core/copper-funding.ts';
import { olderNoticesAllowed, readyAllowed, resultAllowed } from './notice-policies.ts';
import { enqueueProgress } from './progress-schedule.ts';
import { enqueueWeeklySQL } from './job-notices.ts';

type Notice={id:string;kind:'ready'|'reminder'|'result'|'daily'|'weekly'|'release';user_id:string;instrument:string;policy:string;
    status:string;observed:string|null;estimate:number|null;matures_at:number;attempts:number;report_at:number;checks:number;active_ms:number};
type Bindings = {
    db:D1Database;now:()=>number;
    recipient:(userId:string)=>Promise<string|null>;
    send:(email:string,subject:string,text:string,idempotencyKey:string,action?:MailAction)=>Promise<void>;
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
    SELECT m.id,m.kind,m.attempts,j.user_id,j.instrument,CASE WHEN m.kind='daily' THEN j.state ELSE m.job_state END,
        COALESCE(f.policy,CASE WHEN json_valid(j.progress) THEN
            CASE WHEN json_extract(j.progress,'$.funding')='trial' THEN '${COPPER_TRIAL_POLICY}' END END,''),
        NULL,j.matures_at,NULL,m.report_at,CASE WHEN m.kind='daily' THEN j.checks ELSE m.checks END,m.active_ms,m.available_at,m.lease_until
    FROM copper_job_mail m JOIN demo_research_jobs j ON j.id=m.job_id JOIN copper_mail_preferences p ON p.user_id=j.user_id
    LEFT JOIN demo_forecasts f ON f.id=j.id AND f.user_id=j.user_id
    WHERE m.sent_at IS NULL AND j.delivery='email' AND ((m.kind='release' AND p.refund=1 AND j.state IN ('released','ineligible'))
    OR ((m.kind='weekly' AND p.weekly=1 AND j.matures_at>?1 OR m.kind='daily' AND p.daily=1) AND j.state IN ('ready','researching') AND m.expires_at>?1
    AND f.status='held'))`;

const fmtUTC=(stamp:number)=>new Date(stamp).toISOString().slice(0,16).replace('T',' ')+' UTC';
// Resend deduplicates repeated requests for 24 hours. Allow time for clock differences and network transit.
const retryHorizon=23*3600000;
// An unacknowledged request may reach the provider at the end of its 10s timeout.
const reservationTail=10000+DAY;
const lastMail=`SELECT user_id,MAX(sent_at) sent_at FROM (
    SELECT f.user_id,m.sent_at FROM demo_mail m JOIN demo_forecasts f ON f.id=m.forecast_id WHERE m.sent_at>?1-${DAY}
    UNION ALL SELECT f.user_id,m.sent_at FROM demo_research_mail m JOIN demo_forecasts f ON f.id=m.forecast_id WHERE m.sent_at>?1-${DAY}
    UNION ALL SELECT j.user_id,m.sent_at FROM copper_job_mail m JOIN demo_research_jobs j ON j.id=m.job_id WHERE m.sent_at>?1-${DAY}
) GROUP BY user_id`;
function candidates() {
    return `SELECT e.id,e.kind,e.user_id,e.available_at,a.attempted_at,a.body_hash,
        CASE WHEN e.kind IN ('daily','weekly') THEN j.expires_at WHEN e.kind IN ('ready','reminder') THEN e.matures_at END AS expires_at,
        MAX(e.available_at,e.lease_until,COALESCE(h.sent_at+${DAY},0),
            CASE WHEN a.notice_id IS NULL THEN COALESCE(l.until,0) ELSE 0 END) AS wake_at
        FROM (${events}) e LEFT JOIN notice_dispatch_attempts a ON a.notice_id=e.id AND a.user_id=e.user_id
        LEFT JOIN copper_job_mail j ON j.id=e.id AND e.kind IN ('daily','weekly')
        LEFT JOIN request_limits l ON l.key='forecast-email:'||e.user_id
        LEFT JOIN (${lastMail}) h ON h.user_id=e.user_id
        WHERE a.notice_id IS NULL OR a.attempted_at>?1-${retryHorizon}`;
}

export async function nextQueuedNoticeWake(d:D1Database,now:number,until:number) {
    const row=await d.prepare(`SELECT MIN(MAX(wake_at,?1)) wake_at FROM (${candidates()}) WHERE wake_at<=?2 AND (expires_at IS NULL OR expires_at>MAX(wake_at,?1))`)
        .bind(now,until).first<{wake_at:number|null}>();
    return row?.wake_at??null;
}
function compose(r:Notice) {
    const trial=copperFunding(r.policy)==='trial';
    const currency=isMarket(r.instrument)?listingCurrency(r.instrument):'USD';
    const cutoff=fmtUTC(r.matures_at);
    const target=isListedMarket(r.instrument)
        ? `Your ${r.instrument} forecast uses the ${new Date(r.matures_at-DAY).toISOString().slice(0,10)} trading session close. Its verification cutoff is ${cutoff}.`
        : `Your ${r.instrument}/${currency} forecast uses the daily close at ${cutoff}.`;
    let headline:string,message:string;
    switch(r.kind){
        case 'ready':
            headline=trial?'trial copper forecast is ready':'copper forecast is ready';
            message='Your research is complete. Sign in with the same email to see the forecast, its price range and the evidence.\n\n'+target;
            if(trial)message+=' Your trial copper stays reserved until the verified outcome and is then used, even if the forecast misses.';
            break;
        case 'reminder':
            headline='forecast reminder';
            message=target+' One copper is held while we wait for the verified close.';
            break;
        case 'daily':
        case 'weekly': {
            headline=r.kind+(trial?' trial copper update':' copper update');
            const stage=r.status==='ready'
                ? 'Your forecast is ready. Your copper is reserved until we verify the closing price.'
                : r.checks>0
                    ? 'Your copper is reserved. We’re checking how the forecast holds up when the inputs change.'
                    : 'Your copper is reserved for this research. The first checks are pending.';
            let timing=`The closing-price check is due ${cutoff}.`;
            if(r.report_at>=r.matures_at){
                timing=r.status==='ready'?`The target closed at ${cutoff}. We are waiting for a verified outcome.`:
                    `The research deadline passed at ${cutoff}. Your wallet is awaiting a check of this reservation.`;
            }
            message=`Update for ${fmtUTC(r.report_at).slice(0,10)}. ${stage} ${timing}`;
            if(trial)message+=' This forecast uses your one-time trial copper.';
            break;
        }
        case 'release':
            headline=trial?'trial copper available again':'copper returned';
            message=trial?'The research ended before a forecast could be issued. Your trial copper is available to try again. Your wallet shows the reason.':
                'The research ended before a forecast could be issued. One copper was returned to your account. Your wallet shows the reason and your available balance.';
            break;
        case 'result':
            headline=r.status==='refunded'?'verified result · copper returned':'verified forecast result';
            message=target+` The original exchange reported ${currency} ${r.observed}.`;
            if(usesScoreTerms(r.policy)){
                const score=realizedPriceScore(Number(r.estimate),Number(r.observed));
                message+=` Your forecast scored ${score.label}. `;
                if(trial)message+=(score.met?'The score met the 70% threshold.':'The score fell below 70%.')+' This was your one-time trial copper. It is used after either outcome.';
                else message+=r.status==='refunded'?'The score fell below 70%. One copper was returned to your account.':'The score met the 70% threshold. One copper was used.';
            }else if(usesResearchTerms(r.policy)){
                message+=r.status==='refunded'?' The close missed the forecast range or the ±12% limit around the estimate. One copper was returned to your account. Your receipt shows which limit was missed.':
                    ' The close was inside the forecast range and within ±12% of the estimate. One copper was used.';
            }else{
                message+=r.status==='refunded'?' The close fell outside the fixed ±12% band around the estimate. One copper was returned to your account.':
                    ' The close was within the fixed ±12% band around the estimate. One copper was used and was not returned.';
            }
            break;
    }
    const action={actionLabel:'Open my wallet',actionUrl:'https://enecessity.io/?view=previous'};
    return {subject:`Necessity · ${r.instrument} ${headline}`,action,
        text:message+'\n\nOpen your wallet to see your activity or change email updates.\n\n'+action.actionUrl};
}

export async function processDueNotices({db:d,now:clock,send,recipient}:Bindings,limit:number,claimBudgetMs=Infinity) {
    const now=clock(),bound=Math.max(1,Math.min(50,Math.trunc(limit)||1));
    await d.prepare(enqueueWeeklySQL).bind(now,bound).run();
    await enqueueProgress(d,now,bound);
    const rows=await d.prepare(`WITH eligible AS (
        SELECT c.*,ROW_NUMBER() OVER (PARTITION BY c.user_id ORDER BY c.available_at,
            CASE c.kind WHEN 'daily' THEN 2 WHEN 'weekly' THEN 1 ELSE 0 END,c.id) AS position
        FROM (${candidates()}) c WHERE c.wake_at<=?1
    ) SELECT id,kind,user_id,attempted_at,body_hash FROM eligible WHERE position=1 ORDER BY available_at,id LIMIT ?2`)
        .bind(now,bound).all<Pick<Notice,'id'|'kind'|'user_id'> & {attempted_at:number|null;body_hash:string|null}>();
    let accepted=0,retry=0;
    for(const row of rows.results){
        // Leave enough of the dispatcher's request lifetime to finish one provider request.
        if(clock()-now>=claimBudgetMs)break;
        const table=row.kind==='ready'?'demo_research_mail':row.kind==='result'||row.kind==='reminder'?'demo_mail':'copper_job_mail';
        const claimAt=clock(),key='forecast-email:'+row.user_id;
        // Preferences can recreate an unsent row with the same ID and a zero lease.
        // A retry must have a distinct lease even when the two claims share a millisecond.
        const owned=await d.prepare(`UPDATE ${table} SET lease_until=MAX(?,COALESCE(
            (SELECT until-?+1 FROM request_limits WHERE key=?),0)),attempts=attempts+1
            WHERE id=? AND sent_at IS NULL AND available_at<=? AND lease_until<=? RETURNING attempts,lease_until`)
            .bind(claimAt+60_000,reservationTail,row.attempted_at===null?null:key,row.id,claimAt,claimAt)
            .first<{attempts:number;lease_until:number}>();
        if(!owned)continue;
        const lease=owned.lease_until,reservedUntil=lease+reservationTail;
        const live=()=>d.prepare(`SELECT e.*,CASE WHEN e.kind IN ('daily','weekly') THEN j.expires_at
            WHEN e.kind IN ('ready','reminder') THEN e.matures_at END AS expires_at FROM (${events}) e
            LEFT JOIN copper_job_mail j ON j.id=e.id AND e.kind IN ('daily','weekly')
            WHERE e.id=?2 AND e.user_id=?3 AND e.lease_until=?4 AND e.lease_until>?1 AND e.available_at<=?1`)
            .bind(clock(),row.id,row.user_id,lease).first<Notice & {expires_at:number|null}>();
        const releaseStatements=()=>{
            // Withdrawal can remove the row or leave a fresh unclaimed replacement.
            const superseded=`EXISTS(SELECT 1 FROM ${table} WHERE id=? AND (sent_at IS NOT NULL
                OR (lease_until<>? AND (lease_until<>0 OR attempts<>0))))`;
            return [
                d.prepare(`DELETE FROM request_limits WHERE key=? AND until=? AND NOT ${superseded}
                    AND EXISTS(SELECT 1 FROM notice_dispatch_attempts WHERE notice_id=? AND user_id=?)`)
                    .bind(key,reservedUntil,row.id,lease,row.id,row.user_id),
                d.prepare(`DELETE FROM notice_dispatch_attempts WHERE notice_id=? AND user_id=? AND NOT ${superseded}
                    AND NOT EXISTS(SELECT 1 FROM request_limits WHERE key=?)`).bind(row.id,row.user_id,row.id,lease,key),
            ];
        };
        let markCreated=false;
        try{
            const address=await recipient(row.user_id);
            if(!address)throw Error('Contact unavailable');
            const snapshot=await live();
            if(!snapshot)continue;
            const message=compose(snapshot);
            const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(message)));
            const fingerprint=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
            if(row.attempted_at!==null && (clock()>=row.attempted_at+retryHorizon || fingerprint!==row.body_hash)){
                // A changed or old message cannot be safely resubmitted after an uncertain handoff.
                await d.prepare(`UPDATE ${table} SET lease_until=? WHERE id=? AND lease_until=?`)
                    .bind(row.attempted_at+DAY,row.id,lease).run();
                continue;
            }
            // Only the same recent write-ahead record may retry inside the account-wide cooldown.
            const reserveAt=clock(),attemptedAt=row.attempted_at??reserveAt;
            const ownsLease=`EXISTS(SELECT 1 FROM ${table} WHERE id=? AND sent_at IS NULL AND lease_until=? AND lease_until>?)`;
            const reserve=d.prepare(`INSERT INTO request_limits(key,until)
                SELECT ?,? FROM notice_dispatch_attempts WHERE notice_id=? AND user_id=? AND attempted_at=? AND body_hash=?
                AND ${ownsLease}
                ON CONFLICT(key) DO UPDATE SET until=excluded.until WHERE request_limits.until<=?
                OR (? IS NOT NULL AND request_limits.until<excluded.until)
                RETURNING key`).bind(key,reservedUntil,row.id,row.user_id,attemptedAt,fingerprint,row.id,lease,reserveAt,reserveAt,row.attempted_at);
            if(row.attempted_at===null){
                // A first attempt and its account slot must survive (or roll back) together.
                const [marker,slot]=await d.batch([
                    d.prepare(`INSERT INTO notice_dispatch_attempts(notice_id,user_id,attempted_at,body_hash)
                        SELECT ?,user_id,?,? FROM demo_accounts WHERE user_id=? AND ${ownsLease} AND NOT EXISTS(
                            SELECT 1 FROM request_limits WHERE key=? AND until>?) RETURNING notice_id`)
                        .bind(row.id,attemptedAt,fingerprint,row.user_id,row.id,lease,reserveAt,key,reserveAt),
                    reserve,
                ]);
                if(!marker.results.length||!slot.results.length)continue;
                markCreated=true;
            }else if(!await reserve.first())continue;
            // Withdrawal, expiry, settlement, deletion or a changed message wins before provider handoff.
            const final=await live();
            if(!final || clock()>=lease || (final.expires_at!==null&&clock()>=final.expires_at) || JSON.stringify(compose(final))!==JSON.stringify(message)){
                if(markCreated)await d.batch(releaseStatements());
                continue;
            }
            await send(address,message.subject,message.text,'demo-notice-'+row.id,message.action);
            accepted++;
            const acceptedAt=clock();
            const recorded=await d.prepare(`UPDATE ${table} SET sent_at=?,lease_until=0 WHERE id=? AND lease_until=? RETURNING id`)
                .bind(acceptedAt,row.id,lease).first();
            // If timing changed in flight, retain the reservation protecting the unrecorded receipt.
            if(recorded)await d.prepare('UPDATE request_limits SET until=? WHERE key=? AND until=?').bind(acceptedAt+DAY,key,reservedUntil).run();
        }catch(cause){
            const err=cause as {definitelyRejected?:boolean;retryAfterMs?:number};
            // A later rejection cannot disprove acceptance of an earlier ambiguous attempt.
            const writes=err?.definitelyRejected===true && markCreated?releaseStatements():[];
            const failedAt=clock(),retryAfter=err?.retryAfterMs??0;
            if(retryAfter>0){
                // The provider's deadline applies to this unsent notice even if another worker now owns its lease.
                writes.push(d.prepare(`UPDATE ${table} SET available_at=MAX(available_at,?) WHERE id=? AND sent_at IS NULL`)
                    .bind(failedAt+retryAfter,row.id));
            }
            const backoff=Math.min(6*3600000,60000*2**Math.min(9,owned.attempts-1));
            writes.push(d.prepare(`UPDATE ${table} SET lease_until=0,available_at=MAX(available_at,?)
                WHERE id=? AND lease_until=? AND sent_at IS NULL`).bind(failedAt+backoff,row.id,lease));
            await d.batch(writes);
            retry++;
        }
    }
    return {configured:true,accepted,retry};
}
