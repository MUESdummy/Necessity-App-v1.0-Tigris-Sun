import {abstainCopperAudit,auditCopperSources,auditCopperReading,type CopperAudit,type CopperAuditLock,type CopperAuditStage} from '../core/copper-audit';
import { sha256 } from '../core/analysis';
import { copperConfidence } from '../core/copper-confidence';
import { DEMO_FLOOR, researchEvidenceGate, evidenceGate } from '../core/demo-policy';
import { copperFunding, type CopperFunding } from '../core/copper-funding';
import { MIN_COPPER_RESEARCH_MS, recordCopperCheck, runCopperCheck, type CopperPanel, type CopperReading } from '../core/copper-research';
import type { EntForecast } from '../core/ent-forecast';
import { outcomeVenue } from '../core/forecast-outcome';
import type { MarketHorizon } from '../core/market-horizon';
import type { Market } from '../core/forecast-markets';
import { db } from './db';
import { releaseMailSQL } from './job-notices';
import { reminderSQL, researchReadyMailSQL, trialForecast } from './demo-sql';
import { gatherCopperPanel } from './ent-trial';

type Job = {id:string;user_id:string;instrument:Market;delivery:'email'|'wallet';reference_at:number;matures_at:number;started_at:number;released_at:number|null;
    state:'researching'|'released'|'ready'|'ineligible';reason:string|null;checks:number;active_ms:number;inputs:string|null;progress:string|null;retries:number;funding?:CopperFunding;horizon_days?:MarketHorizon;anchor_price?:number|null;anchor_url?:string|null;anchor_provider?:string|null;audit_receipt?:string|null};
type Checkpoint={lock:CopperAuditLock;groups:CopperReading['groups'];sources?:CopperAuditStage};
const HOUR=3_600_000;
const eligible="state='researching' AND next_at<=? AND lease_until<=?";
const owned="id=? AND state='researching' AND lease_id=?";
export function walletJobsStatement(userId:string,offset=0) {
    return db().prepare(`SELECT j.id,j.instrument,j.delivery,j.reference_at,j.matures_at,j.started_at,
        j.released_at,j.state,j.reason,j.checks,j.active_ms,
        CASE WHEN ${trialForecast} OR json_extract(j.progress,'$.funding')='trial' THEN 'trial' ELSE 'regular' END AS funding,
        COALESCE(json_extract(f.payload,'$.days'),json_extract(j.progress,'$.days'),12) AS horizon_days,
        json_extract(f.payload,'$.referencePrice') AS anchor_price,
        json_extract(f.payload,'$.historyUrl') AS anchor_url,
        json_extract(f.payload,'$.historyProvider') AS anchor_provider,
        CASE WHEN j.state IN ('released','ineligible') AND json_type(j.progress,'$.stages')='array'
            THEN j.progress END AS audit_receipt
        FROM demo_research_jobs j LEFT JOIN demo_forecasts f ON f.id=j.id AND f.user_id=j.user_id
        WHERE j.user_id=? AND j.state!='ready'
        ORDER BY (j.state='researching') DESC,j.started_at DESC,j.id DESC LIMIT 25 OFFSET ?`).bind(userId,offset);
}
export function walletJobs(rows:unknown[]) {
    return (rows as Job[]).map(j=>({id:j.id,instrument:j.instrument,days:j.horizon_days??12,delivery:j.delivery,funding:j.funding??'regular',maturesAt:j.matures_at,startedAt:j.started_at,releasedAt:j.released_at,status:j.state==='researching'?'researching' as const:'released' as const,
        referenceAt:j.reference_at,referencePrice:j.anchor_price??null,venue:outcomeVenue({instrument:j.instrument,historyUrl:j.anchor_url??'',historyProvider:j.anchor_provider??undefined}),reason:j.reason,audit:j.audit_receipt?JSON.parse(j.audit_receipt) as CopperAudit:null,completedChecks:j.checks,activeResearchMs:j.active_ms,minimumResearchMs:MIN_COPPER_RESEARCH_MS}));
}

async function release(job:Job, lease:string,reason:string,state:'released'|'ineligible',activeMs:number,audit:CopperAudit) {
    const d=db();
    const [updated]=await d.batch([
        // Keep funding with the release audit when the provisional forecast is removed.
        d.prepare(`UPDATE demo_research_jobs SET state=?,reason=?,released_at=?,active_ms=MAX(active_ms,?),inputs=NULL,
            progress=json_set(?,'$.days',COALESCE((SELECT json_extract(f.payload,'$.days') FROM demo_forecasts f WHERE f.id=demo_research_jobs.id),12),'$.funding',CASE WHEN EXISTS(SELECT 1 FROM demo_forecasts f WHERE f.id=demo_research_jobs.id AND ${trialForecast}) THEN 'trial' ELSE 'regular' END),
            lease_id=NULL,lease_until=0 WHERE ${owned}`).bind(state,reason,Date.now(),activeMs,JSON.stringify(audit),job.id,lease),
        d.prepare(releaseMailSQL).bind(job.id),
        d.prepare("DELETE FROM demo_forecasts WHERE id=? AND user_id=? AND status='held' AND EXISTS(SELECT 1 FROM demo_research_jobs j WHERE j.id=demo_forecasts.id AND j.state IN ('released','ineligible'))").bind(job.id,job.user_id),
    ]);
    return updated.meta.changes===1;
}

/** Each invocation claims one due job, with bounded work and compare-and-swap
 * writes. A browser, an automated tick or a second device may call this safely. */
async function advanceSlice(userId:string|undefined,replaysOnly:boolean) {
    const d=db(),lease=crypto.randomUUID(),now=Date.now();
    const args:(string|number)[]=[lease,now+120_000,now,now];
    if(userId)args.push(userId);
    const job=await d.prepare(`UPDATE demo_research_jobs SET lease_id=?,lease_until=? WHERE id=(
        SELECT id FROM demo_research_jobs WHERE ${eligible} ${userId?'AND user_id=?':''} ${replaysOnly?'AND inputs IS NOT NULL':''}
        ORDER BY next_at,started_at,id LIMIT 1) RETURNING *`).bind(...args).first<Job>();
    const stats={advanced:0,issued:0,released:0,retried:0,pending:0,activeMsAdded:0,gathered:false};
    if(!job)return stats;
    const deadline=Math.min(job.matures_at,job.started_at+72*HOUR);
    let lock:CopperAuditLock|null=null,sources:CopperAuditStage|undefined;
    const fail=async(reason:string,state:'ineligible'|'released'='released',activeMs=job.active_ms,audit=abstainCopperAudit(reason,lock,sources?[sources]:[]))=>{
        if(await release(job,lease,reason,state,activeMs,audit)){
            stats.released++;
            stats.activeMsAdded=activeMs-job.active_ms;
        }
        return stats;
    };
    try {
        const began=Date.now();
        let panel:CopperPanel, packed:string|null=null, checks=job.checks;
        const checkpoint:Checkpoint|CopperReading['groups']=job.progress?JSON.parse(job.progress):[];
        let groups=Array.isArray(checkpoint)?checkpoint:checkpoint.groups;
        lock=Array.isArray(checkpoint)?null:checkpoint.lock;
        sources=Array.isArray(checkpoint)?undefined:checkpoint.sources;
        if(now>=deadline)return fail('The research deadline passed before a reading could be issued. Your copper was returned.');
        const auditWindow=async()=>{
            const held=await d.prepare("SELECT json_extract(payload,'$.evidenceHash') AS hash FROM demo_forecasts WHERE id=? AND user_id=? AND status='held'")
                .bind(job.id,job.user_id).first<{hash:string}>();
            return {sourceHash:held?.hash??null,instrument:job.instrument,referenceAt:job.reference_at,maturesAt:job.matures_at,startedAt:job.started_at};
        };
        if(!job.inputs) {
            if(lock)return fail('The confirmed input matrix is unavailable. Your copper was returned.');
            stats.gathered=true;
            const quoted=await d.prepare("SELECT payload FROM demo_forecasts WHERE id=? AND user_id=? AND status='held'").bind(job.id,job.user_id).first<{payload:string}>();
            if(!quoted)return fail('The original reservation could not be verified before research began.');
            const original=JSON.parse(quoted.payload) as EntForecast;
            panel=await gatherCopperPanel(job.instrument,original.days??12);
            const f=panel.receipt;
            if(!outcomeVenue(f)||outcomeVenue(f)!==outcomeVenue(original)
                ||f.referenceAt!==job.reference_at||f.maturesAt!==job.matures_at||f.instrument!==job.instrument)
                return fail('The original market window or settlement source changed before research could be frozen. Your copper was returned.');
            if(!researchEvidenceGate(f.backtest,f.days===15).eligible)return fail('The latest historical evidence fell below the required historical confidence. Your copper was returned.','ineligible');
            packed=JSON.stringify(panel);
            if(new TextEncoder().encode(packed).length>1_800_000)return fail('The complete evidence could not be saved for replay. Your copper was returned.');
        } else {
            const frozen=JSON.parse(job.inputs) as CopperPanel & {auditLock?:CopperAuditLock};
            if(frozen.auditLock&&(!lock||lock.version!==frozen.auditLock.version||lock.sourceHash!==frozen.auditLock.sourceHash||lock.panelHash!==frozen.auditLock.panelHash)){
                const detail='The research checkpoint no longer matches the confirmed evidence fingerprints.';
                return fail(detail+' Your copper was returned.','released',job.active_ms,
                    abstainCopperAudit(detail,null,[{stage:'sources',status:'abstain',detail}]));
            }
            panel=frozen;
            if(lock&&checks===0){
                sources=await auditCopperSources(panel,lock,await auditWindow());
                if(sources.status!=='pass')return fail(sources.detail+' Your copper was returned.','released',job.active_ms,abstainCopperAudit(sources.detail,lock,[sources]));
            }
            // Bound iterations explicitly. Edge clocks can remain frozen between I/O operations.
            for(let repeat=0;repeat<12;repeat++){
                groups=recordCopperCheck(groups,runCopperCheck(panel,checks));
                checks++;
            }
        }
        // Persisting the completed research evidence is a real I/O boundary.
        // Expired workers may not credit an interval after another worker reclaimed it.
        const saved=await d.prepare(`UPDATE demo_research_jobs SET progress=?,inputs=COALESCE(?,inputs),checks=? WHERE ${owned}`)
            .bind(JSON.stringify(lock?{lock,groups,sources}:groups),packed,checks,job.id,lease).run();
        if(saved.meta.changes!==1)return stats;
        const batchSavedAt=Date.now();
        if(batchSavedAt>=deadline)return fail('The research deadline passed before a reading could be issued. Your copper was returned.');
        // Count only the span of a successful batch and its evidence checkpoint.
        // Neither time between wakes nor expired work from another lease earns credit.
        const workMs=Math.min(45_000,Math.max(0,batchSavedAt-began));
        const activeMs=job.active_ms+workMs;
        const expectedGroups=new Set(panel.receipt.sources.map(source=>source.family)).size+1;
        if(activeMs>=MIN_COPPER_RESEARCH_MS && batchSavedAt-job.started_at>=MIN_COPPER_RESEARCH_MS && groups.length===expectedGroups){
            const audit=lock?await auditCopperReading(panel,lock,await auditWindow(),groups):undefined;
            if(audit?.status==='abstain')return fail(audit.reason+' Your copper was returned.',audit.stages[3].metrics?'ineligible':'released',activeMs,audit);
            const completedAt=Date.now();
            if(completedAt>=deadline)return fail('The deadline passed before the reading could be issued. Your copper was returned.','released',activeMs,abstainCopperAudit('The deadline passed before issuance.',lock,audit?.stages));
            const full=groups.find(group=>group.family===null);
            const strict=panel.receipt.days===15;
            if(!full || (strict?!copperConfidence(full.lowJointHits,full.cases,panel.receipt.backtest.rollingOrigins).eligible:100*full.lowJointHits<DEMO_FLOOR*full.cases) ||
                !evidenceGate({count:full.cases,rangeHits:full.lowHits,toleranceHits:full.lowToleranceHits}).eligible)
                return fail('Repeated ENT checks on the full evidence did not consistently meet the required historical confidence. Your copper was returned.','ineligible',activeMs);
            const {evidenceHash:sourceEvidenceHash,...base}=panel.receipt;
            const reservation=await d.prepare("SELECT policy FROM demo_forecasts WHERE id=? AND user_id=? AND status='held'").bind(job.id,job.user_id).first<{policy:string}>();
            if(!reservation)return fail('The original reservation could not be verified before issuance.');
            const reading:CopperReading={method:'family-neutralization-and-null-replay-v1',funding:copperFunding(reservation.policy),startedAt:job.started_at,evidenceAt:base.issuedAt,sourceEvidenceHash,jointHits:researchEvidenceGate(panel.receipt.backtest).jointHits,completedAt,
                activeResearchMs:activeMs,completedChecks:checks,groups,...(audit?{audit}:{})};
            const receipt={...base,id:job.id,issuedAt:completedAt,copperResearch:reading};
            const payload=JSON.stringify({...receipt,evidenceHash:await sha256(receipt)});
            // Every write is fenced. The notification queries select only successfully issued rows.
            const [ready]=await d.batch([
                d.prepare(`UPDATE demo_research_jobs SET state='ready',active_ms=?,lease_id=NULL,lease_until=0,inputs=NULL,progress=NULL WHERE ${owned}`).bind(activeMs,job.id,lease),
                d.prepare("UPDATE demo_forecasts SET payload=? WHERE id=? AND user_id=? AND status='held' AND EXISTS(SELECT 1 FROM demo_research_jobs j WHERE j.id=demo_forecasts.id AND j.state='ready' AND json_extract(demo_forecasts.payload,'$.copperResearch') IS NULL)").bind(payload,job.id,job.user_id),
                d.prepare(researchReadyMailSQL).bind(job.id),d.prepare(reminderSQL).bind(job.id,job.user_id),
            ]);
            stats.issued=ready.meta.changes===1?1:0;
            if(stats.issued)stats.activeMsAdded=activeMs-job.active_ms;
        } else {
            const upd=await d.prepare(`UPDATE demo_research_jobs SET active_ms=?,next_at=?,lease_id=NULL,lease_until=0,retries=0 WHERE ${owned}`).bind(activeMs,batchSavedAt,job.id,lease).run();
            stats.advanced=upd.meta.changes===1?1:0;
            if(stats.advanced)stats.activeMsAdded=activeMs-job.active_ms;
            stats.pending=stats.advanced;
        }
        return stats;
    }catch{
        if(job.retries>=2||Date.now()+60_000>=deadline)return fail('The data or research checks could not be completed reliably. Your copper was returned.');
        const r=await d.prepare(`UPDATE demo_research_jobs SET retries=retries+1,next_at=?,lease_id=NULL,lease_until=0 WHERE ${owned}`)
            .bind(Date.now()+60_000*(job.retries+1),job.id,lease).run();
        stats.retried=r.meta.changes===1?1:0;
        return stats;
    }
}

/** Under idle load, one tick serves several distinct historical refits. The
 * absolute cap applies even if the platform clock stops between I/O events. */
export async function advanceCopperResearch(userId?:string) {
    const stop=Date.now()+12_000;
    const total={advanced:0,issued:0,released:0,retried:0,pending:0,activeMsAdded:0,runnable:0};
    for(let slice=0;slice<12;slice++){
        // The first claim follows queue order, including jobs that still need sources.
        // Give a fresh data gather its own invocation and use any additional slices only for frozen panels.
        const r=await advanceSlice(userId,slice>0);
        total.advanced+=r.advanced;
        total.issued+=r.issued;
        total.released+=r.released;
        total.retried+=r.retried;
        total.activeMsAdded+=r.activeMsAdded;
        if(r.gathered||!(r.advanced||r.issued||r.released||r.retried)||Date.now()>=stop)break;
    }
    const args=userId?[userId]:[];
    const now=Date.now();
    const pending=await db().prepare(`SELECT count(*) AS any_jobs, count(CASE WHEN next_at<=? AND lease_until<=? THEN 1 END) AS runnable
        FROM demo_research_jobs WHERE state='researching' ${userId?'AND user_id=?':''}`).bind(now,now,...args).first<{any_jobs:number;runnable:number}>();
    total.pending=pending?.any_jobs??0;
    total.runnable=pending?.runnable??0;
    return total;
}
