import { ensureBrowserCookie, previousPreview } from '@/lib/server/demo-preview';
import { json, failure } from '@/lib/server/http';
export async function GET(request:Request){
    try{return ensureBrowserCookie(request,json({preview:await previousPreview(request)}));}
    catch(e){return failure(e);}
}
