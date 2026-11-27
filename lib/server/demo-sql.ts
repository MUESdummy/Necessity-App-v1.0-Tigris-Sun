// Earlier wallets keep their original two credits. New wallets share a single
// welcome allowance with the public research preview, including active leases.
export const issueSQL = `INSERT INTO demo_forecasts(id,user_id,instrument,matures_at,confirmed_at,policy,payload)
 SELECT q.id,q.user_id,q.instrument,q.matures_at,?,q.policy || '/' || ?,q.payload FROM demo_quotes q
 WHERE q.user_id=? AND q.id=? AND q.policy=? AND q.eligible=1 AND q.expires_at>? AND q.matures_at>?
 AND (SELECT count(*) FROM demo_forecasts f WHERE f.user_id=q.user_id AND f.status IN ('held','consumed'))
 <(SELECT CASE WHEN a.policy='demo-copper-single-v3' THEN 1-EXISTS(SELECT 1 FROM demo_previews p WHERE p.user_id=q.user_id
 AND (p.issued_at IS NOT NULL OR p.lease_until>?)) ELSE 2 END FROM demo_accounts a WHERE a.user_id=q.user_id)
 ON CONFLICT DO NOTHING`;
export const reminderSQL = `INSERT OR IGNORE INTO demo_mail(id,forecast_id,kind,created_at,available_at)
 SELECT id||':reminder',id,'reminder',confirmed_at,matures_at-86400000 FROM demo_forecasts
 WHERE id=? AND user_id=? AND status='held' AND (policy='demo-copper-2026-11-27' OR policy LIKE '%/email')`;
export const settleSQL = `UPDATE demo_forecasts SET status=?,observed=?,source_url=?,settled_at=?
 WHERE id=? AND status='held' AND matures_at<=?`;
export const resultMailSQL = `INSERT OR IGNORE INTO demo_mail(id,forecast_id,kind,created_at,available_at)
 SELECT id||':result',id,'result',settled_at,settled_at FROM demo_forecasts
 WHERE id=? AND status IN ('refunded','consumed') AND (policy='demo-copper-2026-11-27' OR policy LIKE '%/email')`;
