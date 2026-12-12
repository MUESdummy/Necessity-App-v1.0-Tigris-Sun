import { reviewThreshold } from '../core/threshold-review';
import { DEMO_GRANT, DEMO_POLICY, COPPER_RESEARCH_POLICY, researchEvidenceGate, realizedPriceScore } from '../core/demo-policy';
import { COPPER_TRIAL_POLICY, copperFunding, type CopperFunding, copperSettlementReason, usesScoreTerms, usesResearchTerms } from '../core/copper-funding';
import type { EntForecast } from '../core/ent-forecast';
import { isMarket, type Market } from '../core/forecast-markets';
import { outcomeVenue, readClosingPrice } from '../core/forecast-outcome';
import { lockCopperPanel } from '../core/copper-audit';
import { DAY } from '../core/trial';
import { getJSON } from './ent-data';
import { gatherCopperPanel } from './ent-trial';
import { db } from './db';
import { HttpError,rateLimit } from './http';
import { emailOwnerKey, legacyEmailOwnerKey, normalizedEmail, accountEmail, findEmailAccount, prepareAccountEmail } from './email-session';
import { ensureProgressSchedules } from './progress-schedule';
import { mailReady } from './mail';
import { issueSQL,settleSQL,resultMailSQL,trialForecast } from './demo-sql';
import { walletJobs, walletJobsStatement } from './demo-research';

type Visitor={userId:string; email:string};
type Reservation={id:string;instrument:Market;status:'held'|'refunded'|'consumed';policy:string;payload:string;matures_at:number;confirmed_at:number;settled_at:number|null;observed:string|null;source_url:string|null;sent_at:number|null;notice_id:string|null;ready_notice_id:string|null;ready_sent_at:number|null;attempted:number;ready_attempted:number};

function canonicalEmail(v:Visitor) {
    const email=normalizedEmail(v.email);
    if(!email)throw new HttpError(403,'The sign-in provider did not supply a valid email.');
    return email;
}
async function account(v:Visitor) {
    const a=await accountEmail(v.userId);
    if(a&&a!==canonicalEmail(v))throw new HttpError(409,'Your verified sign-in email has changed. Contact the demo operator before using this account.');
    return a;
}
async function requireAccount(v:Visitor) {
    if(!await account(v))throw new HttpError(409,'Open your wallet with your verified email before reserving copper.');
}
export async function enroll(v:Visitor) {
    if(await account(v))return;
    const email=canonicalEmail(v),now=Date.now(),d=db();
    const prior=await findEmailAccount(email);
    if(prior&&prior.user_id!==v.userId)throw new HttpError(409,'This verified email already has a wallet. Use its original sign-in.');
    const [emailKey,legacyKey,contact]=await Promise.all([emailOwnerKey(email),legacyEmailOwnerKey(email),prepareAccountEmail(email,v.userId)]);
    if(await d.prepare('SELECT 1 FROM closed_accounts WHERE user_id IN (?,?,?)').bind(v.userId,emailKey,legacyKey).first())
        throw new HttpError(409,'This Necessity account has been closed.');
    try{
        const [,created]=await d.batch([
            d.prepare('INSERT OR IGNORE INTO accounts(user_id,trial_copper,accepted_version,created_at) SELECT ?,0,?,? WHERE NOT EXISTS (SELECT 1 FROM closed_accounts WHERE user_id IN (?,?,?))').bind(v.userId,DEMO_POLICY,now,v.userId,emailKey,legacyKey),
            d.prepare('INSERT INTO demo_accounts(user_id,email,policy,created_at) SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM closed_accounts WHERE user_id IN (?,?,?))').bind(v.userId,contact.addressKey,DEMO_POLICY,now,v.userId,emailKey,legacyKey),
            contact.contact,
        ]);
        if(!created.meta.changes)throw new HttpError(409,'This Necessity account has been closed.');
    }catch(err){
        if(await account(v))return;
        if(await findEmailAccount(email))
            throw new HttpError(409,'This verified email already has a wallet. Use its original sign-in.');
        throw err;
    }
}
type WalletTotals = {created_at:number;held:number;consumed:number;refunded:number;released:number;trial_held:number;trial_used:number};
function walletTotalsStatement(userId:string) {
    return db().prepare(`SELECT a.created_at,
        count(CASE WHEN f.status='held' AND NOT (${trialForecast}) THEN 1 END) AS held,
        count(CASE WHEN f.status='consumed' AND NOT (${trialForecast}) THEN 1 END) AS consumed,
        count(CASE WHEN f.status='refunded' AND NOT (${trialForecast}) THEN 1 END) AS refunded,
        count(CASE WHEN f.status='held' AND ${trialForecast} THEN 1 END) AS trial_held,
        count(CASE WHEN f.status='consumed' AND ${trialForecast} THEN 1 END) AS trial_used,
        (SELECT count(*) FROM demo_research_jobs j WHERE j.user_id=a.user_id AND j.state IN ('released','ineligible')
            AND COALESCE(json_extract(j.progress,'$.funding'),'regular')='regular') AS released
        FROM demo_accounts a LEFT JOIN demo_forecasts f ON f.user_id=a.user_id
        WHERE a.user_id=? GROUP BY a.user_id`).bind(userId);
}
function balance(t?:WalletTotals) {
    const granted=t?DEMO_GRANT:0,held=t?.held??0,consumed=t?.consumed??0,returnedBeforeIssue=t?.released??0;
    const trialGranted=t?1:0,trialHeld=t?.trial_held??0,trialUsed=t?.trial_used??0;
    return {granted,held,consumed,available:Math.max(0,granted-held-consumed),returnedBeforeIssue,returned:returnedBeforeIssue+(t?.refunded??0),
        trialCopper:{granted:trialGranted,held:trialHeld,used:trialUsed,available:Math.max(0,trialGranted-trialHeld-trialUsed)}};
}
async function readBalance(v:Visitor,t?:WalletTotals) {
    if(t&&await accountEmail(v.userId)!==canonicalEmail(v))throw new HttpError(409,'Your verified sign-in email has changed. Contact the demo operator before using this account.');
    return {enrolled:!!t,policyVersion:DEMO_POLICY,...balance(t),openedAt:t?.created_at??null};
}
export async function walletBalance(v:Visitor) {
    const t=await walletTotalsStatement(v.userId).first<WalletTotals>();
    return readBalance(v,t??undefined);
}
export async function wallet(v:Visitor,page=0) {
    if(!Number.isSafeInteger(page)||page<0||!Number.isSafeInteger(page*24))throw new HttpError(400,'Choose a valid wallet history page.');
    const email=canonicalEmail(v),ready=mailReady(),d=db();
    const receipts=d.prepare(`SELECT f.id,f.instrument,f.status,f.policy,f.payload,f.confirmed_at,f.matures_at,f.settled_at,f.observed,f.source_url,m.sent_at,m.id AS notice_id,r.id AS ready_notice_id,r.sent_at AS ready_sent_at,
        m_attempt.notice_id IS NOT NULL AS attempted,r_attempt.notice_id IS NOT NULL AS ready_attempted
        FROM demo_forecasts f LEFT JOIN demo_mail m ON m.forecast_id=f.id AND m.kind=CASE f.status WHEN 'held' THEN 'reminder' ELSE 'result' END
        LEFT JOIN demo_research_mail r ON r.forecast_id=f.id
        LEFT JOIN notice_dispatch_attempts m_attempt ON m_attempt.notice_id=m.id AND m_attempt.user_id=f.user_id
        LEFT JOIN notice_dispatch_attempts r_attempt ON r_attempt.notice_id=r.id AND r_attempt.user_id=f.user_id
        WHERE f.user_id=? AND (f.policy NOT LIKE 'demo-copper-research-%/%' OR EXISTS(SELECT 1 FROM demo_research_jobs j WHERE j.id=f.id AND j.state='ready')) ORDER BY (f.status='held') DESC,f.confirmed_at DESC,f.id DESC LIMIT 25 OFFSET ?`).bind(v.userId,page*24);
    // Read balances and visible activity in the same database snapshot across settlements.
    const [totals,history,jobs]=await d.batch([walletTotalsStatement(v.userId),receipts,walletJobsStatement(v.userId,page*24)]);
    const t=totals.results[0] as WalletTotals|undefined;
    const base={email,mailReady:ready,...await readBalance(v,t)};
    return {...base,asOf:Date.now(),historyPage:page,hasOlder:jobs.results.length>24||history.results.length>24,jobs:walletJobs(jobs.results.slice(0,24)),forecasts:(history.results.slice(0,24) as Reservation[]).map(r=>{
        const forecast=JSON.parse(r.payload) as EntForecast;
        const observed=r.observed==null?null:Number(r.observed);
        const research=usesResearchTerms(r.policy);
        return {id:r.id,instrument:r.instrument,funding:copperFunding(r.policy),maturesAt:r.matures_at,forecast,status:r.status,confirmedAt:r.confirmed_at,settledAt:r.settled_at,observed,sourceUrl:r.source_url,
            policyVersion:r.policy, usesResearchTerms:research,usesScoreTerms:usesScoreTerms(r.policy),realizedScore:observed!=null&&Number.isFinite(forecast.estimate)&&forecast.estimate>0&&Number.isFinite(observed)&&observed>0?realizedPriceScore(forecast.estimate,observed):null,settlementReason:observed==null?null:research?copperSettlementReason(r.policy,forecast,observed):
                r.status==='refunded'?'outside_tolerance':'met_terms',
            readyEmailStatus:!research?null:!r.ready_notice_id?'wallet_only':r.ready_sent_at!=null?'sent':
                r.status!=='held'?null:r.ready_attempted?'unconfirmed':ready?'queued':'not_configured',
            emailStatus:!r.notice_id?'wallet_only':r.sent_at!=null?'sent':r.attempted?'unconfirmed':ready?'queued':'not_configured'};
    })};
}
export async function quote(v:Visitor,instrument:unknown,funding:CopperFunding='regular') {
    if(!isMarket(instrument))throw new HttpError(400,'Choose a supported market.');
    await requireAccount(v);
    const totals=await walletTotalsStatement(v.userId).first<WalletTotals>();
    const funds=balance(totals??undefined);
    if(funding==='trial'&&funds.trialCopper.available<1)throw new HttpError(409,'Your trial copper is already reserved or used. Regular copper must be selected separately.');
    if(funding==='regular'&&funds.available<1)throw new HttpError(409,'No regular copper is available to reserve.');
    const policyVersion=funding==='trial'?COPPER_TRIAL_POLICY:COPPER_RESEARCH_POLICY;
    await rateLimit(v.userId); // Shares the private key erased by account deletion.
    const panel=await gatherCopperPanel(instrument),f=panel.receipt;
    if(!outcomeVenue(f))throw new HttpError(503,'The original settlement venue could not be verified. No copper was used.');
    if(f.days!==15)throw new HttpError(409,'The forecast window changed. Request a fresh 15-day check.');
    const g=researchEvidenceGate(f.backtest,true),expiresAt=Math.min(f.issuedAt+10*60*1000,(Math.floor(f.issuedAt/DAY)+1)*DAY,f.maturesAt);
    if(expiresAt<=Date.now())throw new HttpError(409,'The daily cutoff changed. Please calculate again.');
    const existing=await db().prepare(`SELECT id FROM demo_forecasts WHERE user_id=? AND instrument=? AND matures_at=?
        UNION ALL SELECT id FROM demo_research_jobs WHERE user_id=? AND instrument=? AND matures_at=? AND state='ineligible'`)
        .bind(v.userId,instrument,f.maturesAt,v.userId,instrument,f.maturesAt).first();
    if(existing)throw new HttpError(409,'This account has already confirmed this market and target date.');
    // No pre-confirmation client access to the predicted price or signed snapshot.
    const review={id:f.id,instrument,days:f.days,...g,expiresAt,policyVersion,funding,referenceAt:f.referenceAt,maturesAt:f.maturesAt,model:f.model,skillStatus:f.confidence.status,historyProvider:f.historyProvider,thresholdReview:reviewThreshold(panel)};
    if(!g.eligible)return review;
    const packed=JSON.stringify({...panel,authorization:{method:'copper-confidence-v1',jointHits:g.jointHits,confidenceScore:g.confidenceScore},auditLock:await lockCopperPanel(panel)});
    if(new TextEncoder().encode(packed).length>1_800_000)throw new HttpError(503,'The complete evidence exceeds the storage limit. No copper was reserved.');
    const d=db();
    const [,saved]=await d.batch([
        d.prepare('DELETE FROM demo_pending_quotes WHERE id IN (SELECT id FROM demo_pending_quotes WHERE expires_at<=? ORDER BY expires_at LIMIT 100)').bind(Date.now()),
        d.prepare(`INSERT INTO demo_pending_quotes(id,user_id,instrument,matures_at,expires_at,eligible,policy,payload)
            SELECT ?,?,?,?,?,?,?,? WHERE (SELECT count(*) FROM demo_pending_quotes WHERE user_id=? AND expires_at>?)<8`)
            .bind(f.id,v.userId,instrument,f.maturesAt,expiresAt,Number(g.eligible),policyVersion,packed,v.userId,Date.now()),
    ]);
    if(!saved.meta.changes)throw new HttpError(429,'You already have eight open quotes. Confirm one or let it expire before requesting another.');
    return review;
}
export async function confirm(v:Visitor,id:unknown,delivery:unknown,funding:CopperFunding='regular') {
    if(typeof id!=='string'||!/^[a-f\d-]{36}$/.test(id))throw new HttpError(400,'Choose the unexpired forecast quote to confirm.');
    await requireAccount(v);
    const d=db(),now=Date.now();
    const policyVersion=funding==='trial'?COPPER_TRIAL_POLICY:COPPER_RESEARCH_POLICY;
    const owned=()=>d.prepare(`SELECT j.id FROM demo_research_jobs j LEFT JOIN demo_forecasts f ON f.id=j.id AND j.user_id=f.user_id
        WHERE j.user_id=? AND j.id=? AND COALESCE(CASE WHEN f.id IS NOT NULL THEN CASE WHEN ${trialForecast} THEN 'trial' ELSE 'regular' END END,
            json_extract(j.progress,'$.funding'),'regular')=?`).bind(v.userId,id,funding).first();
    if(await owned())return; // Idempotent even if the email provider is disconnected after issuance.
    if(delivery!=='wallet'&&delivery!=='email')
        throw new HttpError(400,'Choose your private wallet alone or your wallet plus email for this receipt.');
    if(delivery==='email'&&!mailReady())
        throw new HttpError(503,'Email delivery is unavailable. Choose wallet only to continue. No copper was locked.');
    await d.batch([
        d.prepare(issueSQL).bind(now,delivery,v.userId,id,policyVersion,now,now),
        d.prepare(`INSERT OR IGNORE INTO demo_research_jobs(id,user_id,instrument,reference_at,matures_at,delivery,started_at,inputs,progress)
            SELECT f.id,f.user_id,f.instrument,CAST(json_extract(f.payload,'$.referenceAt') AS INTEGER),f.matures_at,?,f.confirmed_at,
                CASE WHEN json_type(q.payload,'$.rows')='array' THEN q.payload END,
                CASE WHEN json_type(q.payload,'$.auditLock')='object' THEN json_object('lock',json_extract(q.payload,'$.auditLock'),'groups',json('[]')) END
            FROM demo_forecasts f LEFT JOIN demo_pending_quotes q ON q.id=f.id AND q.user_id=f.user_id
            WHERE f.id=? AND f.user_id=? AND f.policy=? AND f.status='held'`).bind(delivery,id,v.userId,policyVersion+'/'+delivery),
        d.prepare('DELETE FROM demo_pending_quotes WHERE id=? AND user_id=? AND EXISTS(SELECT 1 FROM demo_research_jobs WHERE id=? AND user_id=?)').bind(id,v.userId,id,v.userId),
    ]);
    if(!await owned())throw new HttpError(409,'This quote expired, did not clear the confidence requirement above 70%, was already issued for this target, or has no copper available. No additional copper was locked.');
    if(delivery==='email'){
        // The reservation is already committed. A sender tick repairs an interrupted reminder setup.
        await ensureProgressSchedules(d,now,50,v.userId).catch(()=>console.error('Progress reminder setup deferred'));
    }
}
/** Verify only the original venue and UTC close. Data outages leave the hold
 * unchanged and postpone the next retry so an unavailable market cannot block others. */
export async function settleDue(limit=3,userId?:string) {
    const now=Date.now(),d=db(),bound=Math.max(1,Math.min(8,Math.trunc(limit)||1));
    const args:(string|number)[]=[now,now];if(userId)args.push(userId);args.push(bound);
    const due=await d.prepare(`SELECT id,instrument,matures_at,policy,payload FROM demo_forecasts WHERE status='held'
      AND (policy NOT LIKE 'demo-copper-research-%/%' OR
        EXISTS(SELECT 1 FROM demo_research_jobs j WHERE j.id=demo_forecasts.id AND j.state='ready'))
      AND matures_at<=? AND next_check_at<=? ${userId?'AND user_id=?':''} ORDER BY next_check_at,matures_at,id LIMIT ?`).bind(...args).all<Pick<Reservation,'id'|'instrument'|'matures_at'|'policy'|'payload'>>();
    let verified=0,deferred=0;
    for(const row of due.results){
        const lease=await d.prepare("UPDATE demo_forecasts SET next_check_at=? WHERE id=? AND status='held' AND next_check_at<=? RETURNING id").bind(now+15*60*1000,row.id,now).first();
        if(!lease)continue;
        let f:EntForecast;
        try{f=JSON.parse(row.payload) as EntForecast;}catch{deferred++;continue;}
        const venue=f&&outcomeVenue(f);
        if(!venue||f.id!==row.id||f.instrument!==row.instrument||f.maturesAt!==row.matures_at){deferred++;continue;}
        const close=await readClosingPrice(row.instrument,venue,row.matures_at,now,getJSON,f.days??12);
        if(close.status!=='observed'){deferred++;continue;}
        let hit:boolean;
        try{hit=copperSettlementReason(row.policy,f,close.close)==='met_terms';}
        catch{deferred++;continue;} // Never change a balance when the recorded terms cannot be scored.
        const at=Date.now(),res=await d.batch([
            d.prepare(settleSQL).bind(hit?'consumed':'refunded',String(close.close),close.sourceUrl,at,row.id,at),
            d.prepare(resultMailSQL).bind(row.id),
        ]);
        if(res[0].meta.changes===1)verified++;
    }
    return {checked:due.results.length,verified,deferred};
}
