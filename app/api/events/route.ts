import {worldConsensus} from '@/lib/core/public-consensus';
import { eventTargets, type EventTarget } from '@/lib/core/event-count';
import { runEventForecast } from '@/lib/server/event-data';
import { withDemoPrediction } from '@/lib/server/demo-preview';
import { failure, HttpError } from '@/lib/server/http';

const json = (value:unknown, status = 200) => Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:Request) {
    const target = new URL(request.url).searchParams.get('target');
    if (!target || !Object.hasOwn(eventTargets,target)) return json({error:'Select a listed event series.'},400);
    try {
        return await withDemoPrediction(request,async()=>({...await runEventForecast(target as EventTarget),publicConsensus:worldConsensus.event}),target,'public-outlook');
    } catch (error) {
        if(error instanceof HttpError)return failure(error);
        return json({error:'The source returned incomplete, unavailable or insufficient recent records. No estimate was issued. Try again later.'},503);
    }
}
