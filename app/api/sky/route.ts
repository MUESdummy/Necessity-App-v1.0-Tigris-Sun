import {worldConsensus} from '@/lib/core/public-consensus';
import { withDemoPrediction } from '@/lib/server/demo-preview';
import { HttpError, failure } from '@/lib/server/http';
import { runSky } from '@/lib/server/sky-data';

export async function POST(request:Request) {
    const target=new URL(request.url).searchParams.get('target');
    if(target!=='sunspots'&&target!=='moon')return Response.json({error:'Choose sunspot activity or Moon phases.'},{status:400});
    try{
        return await withDemoPrediction(request,async()=>({...await runSky(target),publicConsensus:worldConsensus[target]}),target);
    }catch(e){
        if(e instanceof HttpError)return failure(e);
        return Response.json({error:'The observatory record could not be verified. Try again later.'},{status:503,headers:{'Cache-Control':'no-store'}});
    }
}
