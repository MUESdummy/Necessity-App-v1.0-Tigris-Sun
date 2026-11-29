import { ensureBrowserCookie, previewHistory, previewStatus } from '@/lib/server/demo-preview';
import { json, failure } from '@/lib/server/http';
export async function GET(request:Request){
    try{
        const statusOnly=new URL(request.url).searchParams.get('status')==='1';
        return ensureBrowserCookie(request,json(statusOnly?await previewStatus(request):await previewHistory(request)));
    }
    catch(e){return failure(e);}
}
