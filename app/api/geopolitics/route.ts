import { gprRegions, type GprRegion } from '@/lib/core/geopolitics';
import { geopoliticalPublication } from '@/lib/server/geopolitical-publication';
import { regionalContext } from '@/lib/server/gpr-context';

export async function GET(request:Request){
    const region=new URL(request.url).searchParams.get('region');
    if(!region||!Object.hasOwn(gprRegions,region))return Response.json({error:'Choose a listed edition.'},{status:400});
    try{
        const issued=new Date(), id=region as GprRegion;
        const signal=AbortSignal.any([request.signal,AbortSignal.timeout(22000)]);
        const [report,context]=await Promise.all([geopoliticalPublication(id,issued,signal),regionalContext(id,issued,signal)]);
        return Response.json({...report,context},{headers:{'Cache-Control':'no-store'}});
    }catch{return Response.json({error:'The latest complete publication could not be verified. Retry when the source is available.'},{status:503,headers:{'Cache-Control':'no-store'}});}
}
