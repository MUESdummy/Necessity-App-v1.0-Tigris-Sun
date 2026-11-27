import { db } from './db';
/** A recent authenticated invocation is observable; job configuration belongs to the hosting platform. */
export async function workerStatus() {
    const row=await db().prepare('SELECT last_run FROM demo_ticks WHERE id=1').first<{last_run:number}>();
    const lastAttemptAt=row?.last_run||null;
    return {lastAttemptAt,recent:lastAttemptAt!==null && lastAttemptAt<=Date.now() && Date.now()-lastAttemptAt<=3*3600000};
}
