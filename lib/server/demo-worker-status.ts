import { db } from './db';
const expectedIntervalMs = 12 * 60 * 60 * 1000;
const schedulingAllowanceMs = 30 * 60 * 1000;

/** Last authenticated full run. The two daily wake-ups are configured on the host. */
export async function workerStatus() {
    const row=await db().prepare('SELECT last_run FROM demo_ticks WHERE id=1').first<{last_run:number}>();
    const lastAttemptAt=row?.last_run||null;
    const age=lastAttemptAt===null?Infinity:Date.now()-lastAttemptAt;
    return {lastAttemptAt,expectedIntervalMs,recent:age>=0 && age<=expectedIntervalMs+schedulingAllowanceMs};
}
