// Atomic conditional issuance: available is always two minus held and
// consumed records. There is no separately mutable balance to double-debit.
export const issueSQL = `INSERT INTO demo_forecasts(id,user_id,instrument,matures_at,confirmed_at,policy,payload)
 SELECT q.id,q.user_id,q.instrument,q.matures_at,?,q.policy || '/' || ?,q.payload FROM demo_quotes q
 WHERE q.user_id=? AND q.id=? AND q.policy=? AND q.eligible=1 AND q.expires_at>? AND q.matures_at>?
 AND (SELECT count(*) FROM demo_forecasts f WHERE f.user_id=q.user_id AND f.status IN ('held','consumed'))<2
 ON CONFLICT DO NOTHING`;
export const reminderSQL = `INSERT OR IGNORE INTO demo_mail(id,forecast_id,kind,created_at,available_at)
 SELECT id||':reminder',id,'reminder',confirmed_at,matures_at-86400000 FROM demo_forecasts
 WHERE id=? AND user_id=? AND status='held' AND (policy='demo-copper-2026-11-27' OR policy LIKE '%/email')`;
export const settleSQL = `UPDATE demo_forecasts SET status=?,observed=?,source_url=?,settled_at=?
 WHERE id=? AND status='held' AND matures_at<=?`;
export const resultMailSQL = `INSERT OR IGNORE INTO demo_mail(id,forecast_id,kind,created_at,available_at)
 SELECT id||':result',id,'result',settled_at,settled_at FROM demo_forecasts
 WHERE id=? AND status IN ('refunded','consumed') AND (policy='demo-copper-2026-11-27' OR policy LIKE '%/email')`;
