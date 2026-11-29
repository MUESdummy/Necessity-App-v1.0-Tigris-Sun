import { verifyNoticeWorkflow } from '@/lib/server/notice-workflow';
import { deliverDue, nextNoticeWake } from '@/lib/server/demo-notifications';
import { mailReady } from '@/lib/server/mail';

const respond=(data:object,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:Request){
    const mode=new URL(request.url).searchParams.get('mode');
    const match=/^Bearer ([\w.-]{1,16000})$/.exec(request.headers.get('authorization')??'');
    if(!match || !await verifyNoticeWorkflow(match[1],undefined,mode==='check').catch(()=>false))return respond({error:'Unauthorized'},401);
    if(mode==='check')return respond({authorized:true,configured:mailReady()});
    if(mode!==null)return respond({error:'Unknown mode'},400);
    try{
        const delivery=await deliverDue(50,20_000);
        return respond({...delivery,nextWake:await nextNoticeWake(6*60*1000)});
    }catch{return respond({error:'Dispatch temporarily unavailable'},503);}
}
