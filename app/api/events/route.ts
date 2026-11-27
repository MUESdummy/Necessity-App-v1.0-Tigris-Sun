import { eventTargets, type EventTarget } from '@/lib/core/event-count';
import { runEventForecast } from '@/lib/server/event-data';

const json = (value:unknown, status = 200) => Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(request:Request) {
    const target = new URL(request.url).searchParams.get('target');
    if (!target || !Object.hasOwn(eventTargets,target)) return json({error:'Select a listed event series.'},400);
    try {
        return json(await runEventForecast(target as EventTarget));
    } catch {
        return json({error:'The source returned incomplete, unavailable or insufficient recent records. No estimate was issued. Try again later.'},503);
    }
}
