import { DAY } from '../core/trial.ts';

export const preferredWindow = 60_000;
type Cadence = 'daily'|'weekly';
type Timing = { progress_time:string|null; progress_zone:string|null };
type Plan = Timing & { id:string; started_at:number; matures_at:number; daily:number; weekly:number;
    daily_since:number; weekly_since:number; daily_due:number|null; weekly_due:number|null };

const calendars=new Map<string,Intl.DateTimeFormat>();
function civilMinute(stamp:number,zone:string) {
    let fmt=calendars.get(zone);
    if(!fmt){
        fmt=new Intl.DateTimeFormat('en-GB',{timeZone:zone,calendar:'gregory',numberingSystem:'latn',
            year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
        if(calendars.size>=32)calendars.clear();
        calendars.set(zone,fmt);
    }
    const parts=Object.fromEntries(fmt.formatToParts(stamp).map(v=>[v.type,v.value]));
    return Date.UTC(+parts.year,+parts.month-1,+parts.day,+parts.hour,+parts.minute);
}
function wallSlot(date:number,minute:number,zone:string) {
    const desired=date+minute*60_000,offsets=new Set<number>();
    // Both sides of a regional clock change include fractional-hour offsets.
    for(const probe of [desired-DAY,desired,desired+DAY])offsets.add(civilMinute(probe,zone)-probe);
    const matches=[...offsets].map(offset=>desired-offset).filter(instant=>civilMinute(instant,zone)===desired);
    return matches.length?Math.min(...matches):null;
}
// One occurrence per local date. A repeated minute uses its first instant;
// a skipped minute has no occurrence on that date.
export function nextProgressSlot(kind:Cadence,anchor:number,from:number,time:string|null,zone:string|null):number {
    const period=kind==='weekly'?7*DAY:DAY;
    if(!time||!zone)return anchor+Math.max(1,Math.ceil((from-anchor)/period))*period;
    const [hour,minute]=time.split(':').map(Number),minutes=hour*60+minute;
    const firstAllowed=kind==='weekly'?anchor+7*DAY:anchor+1;
    let firstDate=Math.floor(civilMinute(firstAllowed,zone)/DAY)*DAY;
    let first=wallSlot(firstDate,minutes,zone);
    while(first===null||first<firstAllowed){firstDate+=DAY;first=wallSlot(firstDate,minutes,zone);}
    if(first>=from)return first;
    const civilFrom=Math.floor(civilMinute(from,zone)/DAY)*DAY;
    let date=firstDate+Math.max(0,Math.floor((civilFrom-firstDate)/period))*period;
    for(;;date+=period){
        const candidate=wallSlot(date,minutes,zone);
        if(candidate!==null&&candidate>=from)return candidate;
    }
}

const active=`FROM demo_research_jobs j JOIN demo_forecasts f ON f.id=j.id AND f.user_id=j.user_id AND f.status='held'
    JOIN copper_mail_preferences p ON p.user_id=j.user_id`;
const eligible="j.delivery='email' AND j.state IN ('researching','ready')";
const fields=`j.id,j.started_at,j.matures_at,p.daily,p.weekly,p.daily_since,p.weekly_since,p.progress_time,p.progress_zone,
    s.daily_due,s.weekly_due`;

function slot(row:Plan,kind:Cadence,from:number){
    return nextProgressSlot(kind,Math.max(row.started_at,kind==='weekly'?row.weekly_since:row.daily_since),
        from,row.progress_time,row.progress_zone);
}
// Called on consent changes and reservation; the sender also repairs any interrupted setup.
export async function ensureProgressSchedules(d:D1Database,now:number,limit:number,userId?:string) {
    const rows=await d.prepare(`SELECT ${fields} ${active} LEFT JOIN copper_progress_schedule s ON s.job_id=j.id
        WHERE ${eligible} AND (p.daily=1 AND s.daily_due IS NULL OR
        p.weekly=1 AND p.progress_time IS NOT NULL AND j.matures_at>? AND s.weekly_due IS NULL)
        ${userId?'AND j.user_id=?':''} ORDER BY j.started_at,j.id LIMIT ?`)
        .bind(...(userId?[now,userId,limit]:[now,limit])).all<Plan>();
    const setup=rows.results.map(row=>{
        // Untimed daily reminders can still describe the current completed period after downtime.
        // Time-selected reminders only qualify during the selected minute.
        const earliest=row.progress_time?now-preferredWindow+1:now-DAY+1;
        const daily=row.daily?slot(row,'daily',earliest):null;
        const weekly=row.weekly&&row.progress_time?slot(row,'weekly',earliest):null;
        return d.prepare(`INSERT INTO copper_progress_schedule(job_id,daily_due,weekly_due)
            SELECT j.id,?,? ${active} WHERE ${eligible} AND j.id=? AND p.daily=? AND p.weekly=? AND
            p.daily_since=? AND p.weekly_since=? AND p.progress_time IS ? AND p.progress_zone IS ?
            ON CONFLICT(job_id) DO UPDATE SET daily_due=coalesce(daily_due,excluded.daily_due),
            weekly_due=coalesce(weekly_due,excluded.weekly_due)`)
            .bind(daily,weekly,row.id,row.daily,row.weekly,row.daily_since,row.weekly_since,row.progress_time,row.progress_zone);
    });
    if(setup.length)await d.batch(setup);
}
export async function enqueueProgress(d:D1Database,now:number,limit:number){
    await ensureProgressSchedules(d,now,limit);
    for(const kind of ['daily','weekly'] as const){
        const due=kind+'_due';
        const rows=await d.prepare(`SELECT ${fields} FROM copper_progress_schedule s
            JOIN demo_research_jobs j ON j.id=s.job_id JOIN demo_forecasts f ON f.id=j.id AND f.user_id=j.user_id AND f.status='held'
            JOIN copper_mail_preferences p ON p.user_id=j.user_id
            WHERE s.${due}<=? AND ${eligible} AND p.${kind}=1 ${kind==='weekly'?'AND j.matures_at>? AND p.progress_time IS NOT NULL':''}
            ORDER BY s.${due},j.id LIMIT ?`).bind(...(kind==='weekly'?[now,now,limit]:[now,limit])).all<Plan>();
        const updates:D1PreparedStatement[]=[];
        for(const row of rows.results){
            const previous=row[due as 'daily_due'|'weekly_due']!;
            const window=row.progress_time?preferredWindow:DAY;
            const candidate=slot(row,kind,Math.max(previous,now-window+1));
            const next=slot(row,kind,now+1);
            // Keep the original weekly event ID when an owner changes their preferred wall time.
            // Local clock changes can move a weekly slot slightly across its UTC anniversary.
            const anchor=Math.max(row.started_at,row.weekly_since);
            const periodId=kind==='weekly'?anchor+Math.round((candidate-anchor)/(7*DAY))*7*DAY:candidate;
            const expires=kind==='weekly'?Math.min(row.matures_at,candidate+window):candidate+window;
            if(candidate<=now)updates.push(d.prepare(`INSERT OR IGNORE INTO copper_job_mail
                (id,job_id,kind,report_at,checks,active_ms,job_state,available_at,expires_at)
                SELECT j.id||':'||?||':'||CAST(? AS INTEGER),j.id,?,?,j.checks,j.active_ms,j.state,?,?
                ${active} JOIN copper_progress_schedule s ON s.job_id=j.id WHERE ${eligible} AND p.${kind}=1 AND j.id=? AND s.${due}=?`)
                .bind(kind,periodId,kind,candidate,candidate,expires,row.id,previous));
            updates.push(d.prepare(`UPDATE copper_progress_schedule SET ${due}=? WHERE job_id=? AND ${due}=?`).bind(next,row.id,previous));
        }
        if(updates.length)await d.batch(updates);
    }
}

export async function nextProgressWake(d:D1Database,now:number,until:number):Promise<number|null>{
    await ensureProgressSchedules(d,now,100);
    const res=await d.prepare(`SELECT min(due) due FROM (
        SELECT s.daily_due due ${active} JOIN copper_progress_schedule s ON s.job_id=j.id
        WHERE ${eligible} AND p.daily=1 AND s.daily_due<=?
        UNION ALL SELECT s.weekly_due due ${active} JOIN copper_progress_schedule s ON s.job_id=j.id
        WHERE ${eligible} AND p.weekly=1 AND j.matures_at>? AND s.weekly_due<j.matures_at AND s.weekly_due<=?)`).bind(until,now,until).first<{due:number|null}>();
    return res?.due==null?null:Math.max(now,res.due);
}
