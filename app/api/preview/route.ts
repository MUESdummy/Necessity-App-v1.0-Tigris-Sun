import { analyze } from '@/lib/server/analysis';
import { cacheRead } from '@/lib/server/feeds';
import { INSTRUMENTS, type Instrument } from '@/lib/core/research';
import { json, failure, HttpError } from '@/lib/server/http';
/** Read-only, shared evidence; no questions, identifiers, tokens or wallet keys. */
export async function GET(request:Request){
  try{
    const p=new URL(request.url).searchParams,instrument=p.get('instrument')||'BTC',days=Number(p.get('days')||12),count=Number(p.get('scenarios')||6);
    if(!Object.hasOwn(INSTRUMENTS,instrument)||![12,28,84].includes(days)||!Number.isInteger(count)||count<4||count>8)throw new HttpError(400,'Choose a supported target, horizon and 4–8 scenarios.');
    const run=await cacheRead(`analysis-v3.1:${instrument}:${days}:${count}`,30000,()=>analyze(instrument as Instrument,days,count));
    if(!run)throw new HttpError(503,'Sources are being checked. Please try again shortly.');
    return json({analysis:run,stale:Date.now()-Date.parse(run.completedAt)>90000});
  }catch(e){return failure(e);}
}
