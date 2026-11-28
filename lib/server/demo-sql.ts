import { DEMO_GRANT } from '../core/demo-policy.ts';

// The same atomic insert checks available copper for both new and existing wallets.
export const issueSQL = `INSERT INTO demo_forecasts(id,user_id,instrument,matures_at,confirmed_at,policy,payload)
 SELECT q.id,q.user_id,q.instrument,q.matures_at,?,q.policy || '/' || ?,q.payload FROM (
     SELECT id,user_id,instrument,matures_at,expires_at,eligible,policy,payload FROM demo_pending_quotes
     UNION ALL
     SELECT id,user_id,instrument,matures_at,expires_at,eligible,policy,payload FROM demo_quotes
 ) q
 WHERE q.user_id=? AND q.id=? AND q.policy=? AND q.eligible=1 AND q.expires_at>? AND q.matures_at>?
 AND NOT EXISTS(SELECT 1 FROM demo_research_jobs j WHERE j.id=q.id OR (j.user_id=q.user_id AND j.instrument=q.instrument AND j.matures_at=q.matures_at
 AND j.state='ineligible'))
 AND (SELECT count(*) FROM demo_forecasts f WHERE f.user_id=q.user_id AND f.status IN ('held','consumed'))
 <${DEMO_GRANT} AND EXISTS(SELECT 1 FROM demo_accounts a WHERE a.user_id=q.user_id)
 ON CONFLICT DO NOTHING`;
export const reminderSQL = `INSERT OR IGNORE INTO demo_mail(id,forecast_id,kind,created_at,available_at)
 SELECT id||':reminder',id,'reminder',confirmed_at,matures_at-86400000 FROM demo_forecasts
 WHERE id=? AND user_id=? AND status='held' AND (policy='demo-copper-2026-11-27' OR policy LIKE '%/email')
 AND (policy NOT LIKE 'demo-copper-research-v4/%' OR EXISTS(SELECT 1 FROM demo_research_jobs j WHERE j.id=demo_forecasts.id AND j.state='ready'))`;
export const settleSQL = `UPDATE demo_forecasts SET status=?,observed=?,source_url=?,settled_at=?
 WHERE id=? AND status='held' AND matures_at<=?`;
export const researchReadyMailSQL = `INSERT OR IGNORE INTO demo_research_mail(id,forecast_id,available_at)
 SELECT f.id||':ready',f.id,CAST(json_extract(f.payload,'$.issuedAt') AS INTEGER)
 FROM demo_forecasts f JOIN demo_research_jobs j ON j.id=f.id AND j.state='ready'
 WHERE f.id=? AND f.status='held' AND f.policy='demo-copper-research-v4/email'`;
export const resultMailSQL = `INSERT OR IGNORE INTO demo_mail(id,forecast_id,kind,created_at,available_at)
 SELECT id||':result',id,'result',settled_at,settled_at FROM demo_forecasts
 WHERE id=? AND status IN ('refunded','consumed') AND (policy='demo-copper-2026-11-27' OR policy LIKE '%/email')`;
