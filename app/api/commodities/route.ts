import {isCommodity} from '@/lib/core/commodity-model';
import {commodityReport} from '@/lib/server/commodity-data';
import {failure,HttpError,json} from '@/lib/server/http';
export async function GET(request:Request){
    try{
        const q=new URL(request.url).searchParams.get('target');
        if(q!==null&&!isCommodity(q))throw new HttpError(400,'Choose a supported commodity benchmark.');
        return json(await commodityReport(q??undefined));
    }catch(e){return failure(e);}
}
