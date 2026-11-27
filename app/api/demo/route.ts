import { DEMO_POLICY } from '@/lib/core/demo-policy';
import { enroll, wallet, quote, confirm } from '@/lib/server/demo-wallet';
import { body, identity, json, failure, HttpError } from '@/lib/server/http';

export async function GET(){
    try{return json(await wallet(await identity()));}catch(e){return failure(e);}
}
export async function POST(req:Request){
    try{
        const user=await identity(),input=await body(req);
        if(input.action==='quote')return json(await quote(user,input.instrument));
        if(input.action!=='enroll'&&input.action!=='confirm')throw new HttpError(400,'Choose a supported demo action.');
        if(input.accepted!==true||input.policyVersion!==DEMO_POLICY)throw new HttpError(400,'Read the current copper terms and confirm explicitly.');
        if(input.action==='enroll')await enroll(user);
        else await confirm(user,input.id,input.delivery);
        return json(await wallet(user));
    }catch(e){return failure(e);}
}
