import { DAY } from '../core/trial.ts';
import { currentEmailPolicy } from './notice-policies.ts';

const WEEK=7*DAY;

// The job survives a pre-issue release, while its temporary forecast is erased.
export const releaseMailSQL=`INSERT OR IGNORE INTO copper_job_mail
    (id,job_id,kind,report_at,checks,active_ms,job_state,available_at)
    SELECT j.id||':release',j.id,'release',j.released_at,j.checks,j.active_ms,j.state,j.released_at
    FROM demo_research_jobs j JOIN demo_forecasts f ON f.id=j.id AND f.user_id=j.user_id
    JOIN copper_mail_preferences p ON p.user_id=j.user_id AND p.refund=1
    WHERE j.id=? AND j.delivery='email' AND f.policy='${currentEmailPolicy}'
    AND j.state IN ('released','ineligible') AND j.released_at IS NOT NULL`;

// Pick the current completed week only. Historical slots missed during downtime
// are never replayed. An opt-in made after confirmation starts its own clock.
export const enqueueWeeklySQL=`WITH active AS (
    SELECT j.*,MAX(j.started_at,p.weekly_since) AS anchor
    FROM copper_mail_preferences p JOIN demo_research_jobs j ON j.user_id=p.user_id
    JOIN demo_forecasts f ON f.id=j.id AND f.user_id=j.user_id AND f.status='held'
    WHERE p.weekly=1 AND p.progress_time IS NULL AND j.delivery='email' AND j.state IN ('researching','ready') AND j.matures_at>?1
), due AS (
    SELECT *,anchor+CAST((?1-anchor)/${WEEK} AS INTEGER)*${WEEK} AS period_at FROM active WHERE anchor+${WEEK}<=?1
)
INSERT OR IGNORE INTO copper_job_mail(id,job_id,kind,report_at,checks,active_ms,job_state,available_at,expires_at)
SELECT id||':weekly:'||period_at,id,'weekly',?1,checks,active_ms,state,?1,MIN(matures_at,period_at+${WEEK})
FROM due WHERE NOT EXISTS(SELECT 1 FROM copper_job_mail m WHERE m.id=due.id||':weekly:'||due.period_at)
ORDER BY period_at,id LIMIT ?2`;
