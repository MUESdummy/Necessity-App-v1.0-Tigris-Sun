import {publishedPhases} from '@/lib/core/lunar-calendar';
import {worldConsensus} from '@/lib/core/public-consensus';
import { withDemoPrediction } from '@/lib/server/demo-preview';
import { HttpError, failure } from '@/lib/server/http';
import { runSky } from '@/lib/server/sky-data';

function skyForSelection(target:'moon'|'sunspots'){
    const now=new Date();
    const phases=target==='moon'?publishedPhases(now):null;
    return phases?{kind:'moon' as const,phases}:runSky(target,now);
}

// Reading selection metadata does not issue a forecast.
export async function GET(request:Request){
    if(new URL(request.url).searchParams.get('window')!=='moon')return Response.json({error:'Choose the Moon calendar.'},{status:400});
    try{
        const result=await skyForSelection('moon');
        if(result.kind!=='moon')throw Error();
        return Response.json({endsAt:Date.parse(result.phases[3].at),refreshAt:Date.parse(result.phases[0].at)},
            {headers:{'Cache-Control':'no-store'}});
    }catch{
        return Response.json({error:'The NASA calendar could not be verified.'},{status:503,headers:{'Cache-Control':'no-store'}});
    }
}

export async function POST(request:Request) {
    const target=new URL(request.url).searchParams.get('target');
    if(target!=='sunspots'&&target!=='moon')return Response.json({error:'Choose sunspot activity or Moon phases.'},{status:400});
    try{
        return await withDemoPrediction(request,async()=>({...await skyForSelection(target),publicConsensus:worldConsensus[target]}),target,'public-outlook');
    }catch(e){
        if(e instanceof HttpError)return failure(e);
        return Response.json({error:'The observatory record could not be verified. Try again later.'},{status:503,headers:{'Cache-Control':'no-store'}});
    }
}
