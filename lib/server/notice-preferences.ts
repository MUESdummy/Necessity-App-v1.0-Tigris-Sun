import { db } from './db';
import { HttpError } from './http';
import { mailReady } from './mail';
import { ensureProgressSchedules } from './progress-schedule';
import { currentEmailPolicy, originalEmail } from './notice-policies';

const columns={ready:'ready',result:'result',refund:'refund',daily:'daily',weekly:'weekly',legacy:'legacy'} as const;
type Choice=keyof typeof columns;

export async function noticePreferences(userId:string) {
    const settings=await db().prepare(`SELECT COALESCE(p.ready,0) ready, COALESCE(p.result,0) result,
        COALESCE(p.refund,0) refund, COALESCE(p.daily,0) daily,p.progress_time,p.progress_zone, COALESCE(p.weekly,0) weekly, COALESCE(p.legacy,1) legacy,
        EXISTS(SELECT 1 FROM demo_forecasts f WHERE f.user_id=a.user_id AND ${originalEmail}) has_legacy
        FROM demo_accounts a LEFT JOIN copper_mail_preferences p ON p.user_id=a.user_id WHERE a.user_id=?`)
        .bind(userId).first<Record<Choice|'has_legacy',number>&{progress_time:string|null;progress_zone:string|null}>();
    if(!settings)throw new HttpError(409,'Open your copper wallet to manage email updates.');
    return {ready:!!settings.ready,result:!!settings.result,refund:!!settings.refund,daily:!!settings.daily,progressTime:settings.progress_time,progressZone:settings.progress_zone,weekly:!!settings.weekly,
        legacy:!!settings.legacy,hasLegacy:!!settings.has_legacy};
}

export async function setNoticePreference(userId:string,kind:unknown,enabled:unknown) {
    if(typeof kind!=='string'||!Object.hasOwn(columns,kind)||typeof enabled!=='boolean')
        throw new HttpError(400,'Choose an email update and turn it on or off.');
    if(enabled&&!mailReady())throw new HttpError(503,'Email delivery is unavailable. Try turning this update on later.');
    const column=columns[kind as Choice],d=db(),value=Number(enabled);
    const progress=column==='weekly'||column==='daily';
    const writes=[progress
        ?d.prepare(`INSERT INTO copper_mail_preferences(user_id,${column},${column}_since)
            SELECT user_id,?,? FROM demo_accounts WHERE user_id=?
            ON CONFLICT(user_id) DO UPDATE SET ${column}=excluded.${column},${column}_since=CASE
            WHEN copper_mail_preferences.${column}=excluded.${column} THEN copper_mail_preferences.${column}_since ELSE excluded.${column}_since END`)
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
        if(progress)writes.push(d.prepare(`UPDATE copper_progress_schedule SET ${column}_due=NULL
            WHERE job_id IN (SELECT id FROM demo_research_jobs WHERE user_id=?)`).bind(userId));
        if(progress||column==='refund')writes.push(d.prepare(`DELETE FROM copper_job_mail
            WHERE sent_at IS NULL AND kind=? AND job_id IN (SELECT id FROM demo_research_jobs WHERE user_id=?)`)
            .bind(progress?column:'release',userId));
    }
    await d.batch(writes);
    if(enabled&&progress)await ensureProgressSchedules(d,Date.now(),50,userId);
    return noticePreferences(userId);
}


export async function setProgressTime(userId:string,time:unknown,zone:unknown) {
    let localTime:string|null=null,iana:string|null=null;
    if(time!==null||zone!==null){
        if(typeof time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
            throw new HttpError(400,'Choose a time between 00:00 and 23:59.');
        if(typeof zone!=='string'||zone.length>70||!/^([A-Z][A-Za-z_+-]*)(\/[A-Za-z0-9_+-]+)*$/.test(zone))
            throw new HttpError(400,'Choose a time zone such as Asia/Riyadh.');
        try{new Intl.DateTimeFormat('en',{timeZone:zone});iana=zone;}
        catch{throw new HttpError(400,'Choose a recognized time zone such as Asia/Riyadh.');}
        localTime=time;
    }
    const d=db(),changed=`EXISTS(SELECT 1 FROM copper_mail_preferences p WHERE p.user_id=?
        AND (p.progress_time IS NOT ? OR p.progress_zone IS NOT ?))`;
    await d.batch([
        d.prepare(`DELETE FROM copper_job_mail WHERE sent_at IS NULL AND kind IN ('daily','weekly') AND
            job_id IN (SELECT id FROM demo_research_jobs WHERE user_id=?) AND ${changed}`).bind(userId,userId,localTime,iana),
        d.prepare(`UPDATE copper_progress_schedule SET daily_due=NULL,weekly_due=NULL WHERE
            job_id IN (SELECT id FROM demo_research_jobs WHERE user_id=?) AND ${changed}`).bind(userId,userId,localTime,iana),
        d.prepare(`INSERT INTO copper_mail_preferences(user_id,progress_time,progress_zone)
            SELECT user_id,?,? FROM demo_accounts WHERE user_id=? ON CONFLICT(user_id) DO UPDATE SET
            progress_time=excluded.progress_time,progress_zone=excluded.progress_zone`).bind(localTime,iana,userId)
    ]);
    await ensureProgressSchedules(d,Date.now(),50,userId);
    return noticePreferences(userId);
}
