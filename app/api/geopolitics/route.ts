import {outlookQuestions,type PolicyQuestion} from '@/lib/core/policy-outlook';
import {policyReport} from '@/lib/server/policy-monitor';
import {globalStressOutlook} from '@/lib/server/global-stress-outlook';
import {worldConsensus} from '@/lib/core/public-consensus';
import {shippingRoutes,type ShippingRoute} from '@/lib/core/shipping';
import {shippingReport} from '@/lib/server/shipping-context';
import {withDemoPrediction} from '@/lib/server/demo-preview';
import {failure,HttpError} from '@/lib/server/http';

export async function POST(request:Request){
    const route=new URL(request.url).searchParams.get('route');
    if(!route || !Object.hasOwn(shippingRoutes,route))return Response.json({error:'Choose a listed shipping route.'},{status:400});
    try{
        return await withDemoPrediction(request,async()=>({...await shippingReport(route as ShippingRoute,request.signal),publicConsensus:worldConsensus.shipping}),route,'public-outlook');
    }catch(error){
        if(error instanceof HttpError)return failure(error);
        return Response.json({error:'A complete, recent shipping record could not be verified for this route. Please try again later.'},{status:503,headers:{'Cache-Control':'no-store'}});
    }
}

// Public outlooks do not reserve copper or consume the shared quick preview.
export async function GET(request:Request) {
    const question=new URL(request.url).searchParams.get('question');
    if(!question||!Object.hasOwn(outlookQuestions,question))
        return Response.json({error:'Choose one of the available outlook questions.'},{status:400});
    try{
        const now=Date.now();
        const outlook=question==='global'||question==='stress'
            ? {kind:'indicators',data:await globalStressOutlook(now)}
            : {kind:'policy',data:await policyReport(question as PolicyQuestion,now)};
        return Response.json({question,...outlook},{headers:{'Cache-Control':'public, max-age=0, s-maxage=300'}});
    }catch{
        return Response.json({error:'This outlook has insufficient current evidence. Try again later.'},{status:503,headers:{'Cache-Control':'no-store'}});
    }
}
