import { ensureBrowserCookie, previewHistory } from '@/lib/server/demo-preview';
import { json, failure } from '@/lib/server/http';
export async function GET(request:Request){
    try{return ensureBrowserCookie(request,json(await previewHistory(request)));}
    catch(e){return failure(e);}
}
