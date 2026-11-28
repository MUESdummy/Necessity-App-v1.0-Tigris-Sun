import {worldConsensus} from '@/lib/core/public-consensus';
import {shippingRoutes,type ShippingRoute} from '@/lib/core/shipping';
import {shippingReport} from '@/lib/server/shipping-context';
import {withDemoPrediction} from '@/lib/server/demo-preview';
import {failure,HttpError} from '@/lib/server/http';

export async function POST(request:Request){
    const route=new URL(request.url).searchParams.get('route');
    if(!route || !Object.hasOwn(shippingRoutes,route))return Response.json({error:'Choose a listed shipping route.'},{status:400});
    try{
        return await withDemoPrediction(request,async()=>({...await shippingReport(route as ShippingRoute,request.signal),publicConsensus:worldConsensus.shipping}),route);
    }catch(error){
        if(error instanceof HttpError)return failure(error);
        return Response.json({error:'A complete, recent shipping record could not be verified for this route. Please try again later.'},{status:503,headers:{'Cache-Control':'no-store'}});
    }
}
