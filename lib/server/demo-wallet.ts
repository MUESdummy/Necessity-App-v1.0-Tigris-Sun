import { DEMO_POLICY, evidenceGate } from '../core/demo-policy';
import type { EntForecast } from '../core/ent-forecast';
import { isMarket, type Market } from '../core/forecast-markets';
import { outcomeScores, outcomeVenue, readClosingPrice } from '../core/forecast-outcome';
import { DAY } from '../core/trial';
import { getJSON } from './ent-data';
import { computeEntForecast } from './ent-trial';
import { db } from './db';
import { HttpError,rateLimit } from './http';
import { mailReady } from './mail';
import { issueSQL,reminderSQL,settleSQL,resultMailSQL } from './demo-sql';

type Visitor={userId:string; email:string};
type Reservation={id:string;instrument:Market;status:'held'|'refunded'|'consumed';payload:string;matures_at:number;settled_at:number|null;observed:string|null;source_url:string|null;sent_at:number|null; notice_id:string|null};

function canonicalEmail(v:Visitor) {
    const email=v.email.normalize('NFC').trim().toLowerCase();
    if(email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||/[\x00-\x1f\x7f]/.test(email))
        throw new HttpError(403,'The sign-in provider did not supply a valid email.');
    return email;
}
async function account(v:Visitor) {
    const a=await db().prepare('SELECT email FROM demo_accounts WHERE user_id=?').bind(v.userId).first<{email:string}>();
    if(a&&a.email!==canonicalEmail(v))throw new HttpError(409,'Your verified sign-in email has changed. Contact the demo operator before using this account.');
    return a;
}
async function requireAccount(v:Visitor) {
    if(!await account(v))throw new HttpError(409,'Open your wallet with your verified email before reserving copper.');
}
export async function enroll(v:Visitor) {
    if(await account(v))return;
    const email=canonicalEmail(v),now=Date.now(),d=db();
    if(await d.prepare('SELECT 1 FROM closed_accounts WHERE user_id=?').bind(v.userId).first())
        throw new HttpError(409,'This Necessity account has been closed.');
    try{
        await d.batch([
            d.prepare('INSERT OR IGNORE INTO accounts(user_id,trial_copper,accepted_version,created_at) SELECT ?,0,?,? WHERE NOT EXISTS (SELECT 1 FROM closed_accounts WHERE user_id=?)').bind(v.userId,DEMO_POLICY,now,v.userId),
            d.prepare('INSERT INTO demo_accounts(user_id,email,policy,created_at) VALUES(?,?,?,?)').bind(v.userId,email,DEMO_POLICY,now),
        ]);
    }catch(err){
        if(await account(v))return;
        if(await d.prepare('SELECT 1 FROM demo_accounts WHERE email=?').bind(email).first())
            throw new HttpError(409,'This verified email already has a wallet. Use its original sign-in.');
        throw err;
    }
}
async function totals(uid:string) {
    const t=await db().prepare(`SELECT count(CASE WHEN status='held' THEN 1 END) AS held,count(CASE WHEN status='consumed' THEN 1 END) AS consumed,
        (SELECT CASE WHEN policy=? THEN 1 - EXISTS(SELECT 1 FROM demo_previews p WHERE p.user_id=a.user_id AND
        (p.issued_at IS NOT NULL OR p.lease_until>?)) ELSE 2 END FROM demo_accounts a WHERE a.user_id=?) AS allowance
        FROM demo_forecasts WHERE user_id=?`).bind(DEMO_POLICY,Date.now(),uid,uid).first<{held:number;consumed:number;allowance:number}>();
    const held=t?.held??0,consumed=t?.consumed??0;
    return {available:Math.max(0,(t?.allowance??0)-held-consumed),held,consumed};
}
export async function wallet(v:Visitor) {
    const a=await account(v),ready=mailReady();
    const base={enrolled:!!a,email:canonicalEmail(v),mailReady:ready,policyVersion:DEMO_POLICY};
    if(!a)return {...base,available:0,held:0,consumed:0,forecasts:[]};
    const rows=await db().prepare(`SELECT f.id,f.instrument,f.status,f.payload,f.matures_at,f.settled_at,f.observed,f.source_url,m.sent_at,m.id AS notice_id
        FROM demo_forecasts f LEFT JOIN demo_mail m ON m.forecast_id=f.id AND m.kind=CASE f.status WHEN 'held' THEN 'reminder' ELSE 'result' END
        WHERE f.user_id=? ORDER BY f.confirmed_at DESC,f.id DESC LIMIT 24`).bind(v.userId).all<Reservation>();
    return {...base,...await totals(v.userId),forecasts:rows.results.map(r=>({id:r.id,instrument:r.instrument,
        forecast:JSON.parse(r.payload) as EntForecast,status:r.status,settledAt:r.settled_at,observed:r.observed==null?null:Number(r.observed),sourceUrl:r.source_url,
        emailStatus:!r.notice_id?'wallet_only':r.sent_at!=null?'sent':ready?'queued':'not_configured'}))};
}
export async function quote(v:Visitor,instrument:unknown) {
    if(!isMarket(instrument))throw new HttpError(400,'Choose a supported market.');
    await requireAccount(v);
    if((await totals(v.userId)).available<1)throw new HttpError(409,'No copper is available to reserve.');
    await rateLimit(v.userId); // Shares the private key erased by account deletion.
    const f=await computeEntForecast(instrument,async()=>{});
    if(!outcomeVenue(f))throw new HttpError(503,'The original settlement venue could not be verified. No copper was used.');
    const g=evidenceGate(f.backtest.ent),expiresAt=Math.min(f.issuedAt+10*60*1000,(Math.floor(f.issuedAt/DAY)+1)*DAY,f.maturesAt);
    if(expiresAt<=Date.now())throw new HttpError(409,'The daily cutoff changed. Please calculate again.');
    const existing=await db().prepare('SELECT id FROM demo_forecasts WHERE user_id=? AND instrument=? AND matures_at=?').bind(v.userId,instrument,f.maturesAt).first();
    if(existing)throw new HttpError(409,'This account has already confirmed this market and target date.');
    await db().prepare(`INSERT INTO demo_quotes(user_id,id,instrument,matures_at,expires_at,eligible,policy,payload) VALUES(?,?,?,?,?,?,?,?)
        ON CONFLICT(user_id) DO UPDATE SET id=excluded.id,instrument=excluded.instrument,matures_at=excluded.matures_at,expires_at=excluded.expires_at,eligible=excluded.eligible,policy=excluded.policy,payload=excluded.payload`)
        .bind(v.userId,f.id,instrument,f.maturesAt,expiresAt,Number(g.eligible),DEMO_POLICY,JSON.stringify(f)).run();
    // No pre-confirmation client access to the predicted price or signed snapshot.
    return {id:f.id,instrument,...g,expiresAt,policyVersion:DEMO_POLICY,referenceAt:f.referenceAt,maturesAt:f.maturesAt,model:f.model,skillStatus:f.confidence.status};
}
export async function confirm(v:Visitor,id:unknown,delivery:unknown) {
    if(typeof id!=='string'||!/^[a-f\d-]{36}$/.test(id))throw new HttpError(400,'Choose the unexpired forecast quote to confirm.');
    await requireAccount(v);
    const d=db(),now=Date.now();
    const owned=()=>d.prepare('SELECT id FROM demo_forecasts WHERE user_id=? AND id=?').bind(v.userId,id).first();
    if(await owned())return; // Idempotent even if the email provider is disconnected after issuance.
    if(delivery!=='wallet'&&delivery!=='email')
        throw new HttpError(400,'Choose your private wallet alone or your wallet plus email for this receipt.');
    if(delivery==='email'&&!mailReady())
        throw new HttpError(503,'Email delivery is unavailable. Choose wallet only to continue. No copper was locked.');
    await d.batch([
        d.prepare(issueSQL).bind(now,delivery,v.userId,id,DEMO_POLICY,now,now,now),
        d.prepare(reminderSQL).bind(id,v.userId),
    ]);
    if(!await owned())throw new HttpError(409,'This quote expired, did not meet both 70% thresholds, was already issued for this target, or has no copper available. No additional copper was locked.');
}
/** Verify only the original venue and UTC close. Data outages leave the hold
 * unchanged and postpone the next retry so an unavailable market cannot block others. */
export async function settleDue(limit=3,userId?:string) {
    const now=Date.now(),d=db(),bound=Math.max(1,Math.min(8,Math.trunc(limit)||1));
    const args:(string|number)[]=[now,now];if(userId)args.push(userId);args.push(bound);
    const due=await d.prepare(`SELECT id,instrument,matures_at,payload FROM demo_forecasts WHERE status='held'
      AND matures_at<=? AND next_check_at<=? ${userId?'AND user_id=?':''} ORDER BY next_check_at,matures_at,id LIMIT ?`).bind(...args).all<Pick<Reservation,'id'|'instrument'|'matures_at'|'payload'>>();
    let verified=0,deferred=0;
    for(const row of due.results){
        const lease=await d.prepare("UPDATE demo_forecasts SET next_check_at=? WHERE id=? AND status='held' AND next_check_at<=? RETURNING id").bind(now+15*60*1000,row.id,now).first();
        if(!lease)continue;
        const f=JSON.parse(row.payload) as EntForecast,venue=outcomeVenue(f);
        if(!venue||f.id!==row.id||f.instrument!==row.instrument||f.maturesAt!==row.matures_at){deferred++;continue;}
        const close=await readClosingPrice(row.instrument,venue,row.matures_at,now,getJSON);
        if(close.status!=='observed'){deferred++;continue;}
        const hit=outcomeScores(f,close.close).inTolerance;
        const at=Date.now(),res=await d.batch([
            d.prepare(settleSQL).bind(hit?'consumed':'refunded',String(close.close),close.sourceUrl,at,row.id,at),
            d.prepare(resultMailSQL).bind(row.id),
        ]);
        if(res[0].meta.changes===1)verified++;
    }
    return {checked:due.results.length,verified,deferred};
}
