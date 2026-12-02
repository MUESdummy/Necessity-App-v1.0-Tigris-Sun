import {isCommodity} from '@/lib/core/commodity-model';
import {commodityReport} from '@/lib/server/commodity-data';
import {failure,HttpError,json} from '@/lib/server/http';
import {withDemoPrediction} from '@/lib/server/demo-preview';
export async function GET(request:Request){
    try{
        const q=new URL(request.url).searchParams.get('target');
        if(q!==null)throw new HttpError(405,'Use the forecast button to run this commodity forecast.');
        return json(await commodityReport());
    }catch(e){return failure(e);}
}
export async function POST(request:Request){
    try{
        const id=new URL(request.url).searchParams.get('target');
        if(!isCommodity(id))throw new HttpError(400,'Choose a supported commodity benchmark.');
        return await withDemoPrediction(request,()=>commodityReport(id),id,'public-outlook');
    }catch(e){return failure(e);}
}
