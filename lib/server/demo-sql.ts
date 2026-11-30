import { olderNoticesAllowed, readyAllowed, resultAllowed } from './notice-policies.ts';
import { DEMO_GRANT } from '../core/demo-policy.ts';
import { COPPER_TRIAL_POLICY } from '../core/copper-funding.ts';

// The immutable quote policy binds each reservation to exactly one funding pool.
export const trialForecast = `f.policy IN ('${COPPER_TRIAL_POLICY}/wallet','${COPPER_TRIAL_POLICY}/email')`;

// The same atomic insert checks available copper for both new and existing wallets.
export const issueSQL = `INSERT INTO demo_forecasts(id,user_id,instrument,matures_at,confirmed_at,policy,payload)
 SELECT q.id,q.user_id,q.instrument,q.matures_at,?,q.policy || '/' || ?,
     COALESCE(json_extract(q.payload,'$.receipt'),q.payload) FROM (
     SELECT id,user_id,instrument,matures_at,expires_at,eligible,policy,payload FROM demo_pending_quotes
     UNION ALL
     SELECT id,user_id,instrument,matures_at,expires_at,eligible,policy,payload FROM demo_quotes
 ) q
 WHERE q.user_id=? AND q.id=? AND q.policy=? AND q.eligible=1 AND q.expires_at>? AND q.matures_at>?
 AND NOT EXISTS(SELECT 1 FROM demo_research_jobs j WHERE j.id=q.id OR (j.user_id=q.user_id AND j.instrument=q.instrument AND j.matures_at=q.matures_at
 AND j.state='ineligible'))
 AND (SELECT count(*) FROM demo_forecasts f WHERE f.user_id=q.user_id AND f.status IN ('held','consumed')
      AND (${trialForecast})=(q.policy='${COPPER_TRIAL_POLICY}'))
 < CASE WHEN q.policy='${COPPER_TRIAL_POLICY}' THEN 1 ELSE ${DEMO_GRANT} END
 AND EXISTS(SELECT 1 FROM demo_accounts a WHERE a.user_id=q.user_id)
 ON CONFLICT DO NOTHING`;
export const reminderSQL = `INSERT OR IGNORE INTO demo_mail(id,forecast_id,kind,created_at,available_at)
 SELECT f.id||':reminder',f.id,'reminder',f.confirmed_at,f.matures_at-86400000 FROM demo_forecasts f
 LEFT JOIN copper_mail_preferences p ON p.user_id=f.user_id
 WHERE f.id=? AND f.user_id=? AND f.status='held' AND ${olderNoticesAllowed}
 AND (f.policy NOT LIKE 'demo-copper-research-v4/%' OR EXISTS(SELECT 1 FROM demo_research_jobs j WHERE j.id=f.id AND j.state='ready'))`;
export const settleSQL = `UPDATE demo_forecasts AS f SET status=CASE WHEN ${trialForecast} THEN 'consumed' ELSE ? END,observed=?,source_url=?,settled_at=?
 WHERE id=? AND status='held' AND matures_at<=?`;
export const researchReadyMailSQL = `INSERT OR IGNORE INTO demo_research_mail(id,forecast_id,available_at)
 SELECT f.id||':ready',f.id,CAST(json_extract(f.payload,'$.issuedAt') AS INTEGER)
 FROM demo_forecasts f JOIN demo_research_jobs j ON j.id=f.id AND j.user_id=f.user_id AND j.state='ready' AND j.delivery='email'
 LEFT JOIN copper_mail_preferences p ON p.user_id=f.user_id
 WHERE f.id=? AND f.status='held' AND ${readyAllowed}`;
export const resultMailSQL = `INSERT OR IGNORE INTO demo_mail(id,forecast_id,kind,created_at,available_at)
 SELECT f.id||':result',f.id,'result',f.settled_at,f.settled_at FROM demo_forecasts f
 LEFT JOIN copper_mail_preferences p ON p.user_id=f.user_id
 WHERE f.id=? AND f.status IN ('refunded','consumed') AND ${resultAllowed}`;
