import { db } from './db';
import { HttpError } from './http';
import { mailReady } from './mail';
import { currentEmailPolicy, originalEmail } from './notice-policies';

const columns={ready:'ready',result:'result',refund:'refund',weekly:'weekly',legacy:'legacy'} as const;
type Choice=keyof typeof columns;

export async function noticePreferences(userId:string) {
    const settings=await db().prepare(`SELECT COALESCE(p.ready,0) ready, COALESCE(p.result,0) result,
        COALESCE(p.refund,0) refund, COALESCE(p.weekly,0) weekly, COALESCE(p.legacy,1) legacy,
        EXISTS(SELECT 1 FROM demo_forecasts f WHERE f.user_id=a.user_id AND ${originalEmail}) has_legacy
        FROM demo_accounts a LEFT JOIN copper_mail_preferences p ON p.user_id=a.user_id WHERE a.user_id=?`)
        .bind(userId).first<Record<Choice|'has_legacy',number>>();
    if(!settings)throw new HttpError(409,'Open your copper wallet to manage email updates.');
    return {ready:!!settings.ready,result:!!settings.result,refund:!!settings.refund,weekly:!!settings.weekly,
        legacy:!!settings.legacy,hasLegacy:!!settings.has_legacy};
}

export async function setNoticePreference(userId:string,kind:unknown,enabled:unknown) {
    if(typeof kind!=='string'||!Object.hasOwn(columns,kind)||typeof enabled!=='boolean')
        throw new HttpError(400,'Choose an email update and turn it on or off.');
    if(enabled&&!mailReady())throw new HttpError(503,'Email delivery is unavailable. Try turning this update on later.');
    const column=columns[kind as Choice],d=db(),value=Number(enabled);
    const writes=[column==='weekly'
        ?d.prepare(`INSERT INTO copper_mail_preferences(user_id,weekly,weekly_since)
            SELECT user_id,?,? FROM demo_accounts WHERE user_id=?
            ON CONFLICT(user_id) DO UPDATE SET weekly=excluded.weekly,weekly_since=CASE
            WHEN copper_mail_preferences.weekly=excluded.weekly THEN copper_mail_preferences.weekly_since ELSE excluded.weekly_since END`)
            .bind(value,enabled?Date.now():0,userId)
        :d.prepare(`INSERT INTO copper_mail_preferences(user_id,${column})
            SELECT user_id,? FROM demo_accounts WHERE user_id=?
            ON CONFLICT(user_id) DO UPDATE SET ${column}=excluded.${column}`).bind(value,userId)];
    if(!enabled){
        // Withdraw unsent work, including retries, so re-enabling never resurrects an old event.
        const own=`SELECT f.id FROM demo_forecasts f WHERE f.user_id=? AND `;
        if(column==='ready'||column==='legacy')writes.push(d.prepare(`DELETE FROM demo_research_mail WHERE sent_at IS NULL
            AND forecast_id IN (${own}${column==='ready'?'f.policy=?':originalEmail})`).bind(...(column==='ready'?[userId,currentEmailPolicy]:[userId])));
        if(column==='result'||column==='refund'||column==='legacy'){
            const filter=column==='legacy'?originalEmail:"f.policy=? AND f.status=?";
            const args=column==='legacy'?[userId]:[userId,currentEmailPolicy,column==='result'?'consumed':'refunded'];
            writes.push(d.prepare(`DELETE FROM demo_mail WHERE sent_at IS NULL AND forecast_id IN (${own}${filter})`).bind(...args));
        }
        if(column==='weekly'||column==='refund')writes.push(d.prepare(`DELETE FROM copper_job_mail
            WHERE sent_at IS NULL AND kind=? AND job_id IN (SELECT id FROM demo_research_jobs WHERE user_id=?)`)
            .bind(column==='weekly'?'weekly':'release',userId));
    }
    await d.batch(writes);
    return noticePreferences(userId);
}
