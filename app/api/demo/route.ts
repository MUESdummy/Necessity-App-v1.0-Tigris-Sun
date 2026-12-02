import { HORIZON } from '@/lib/core/market-horizon';
import { DEMO_POLICY, COPPER_RESEARCH_POLICY } from '@/lib/core/demo-policy';
import { COPPER_TRIAL_POLICY } from '@/lib/core/copper-funding';
import { enroll, wallet, quote, confirm, settleDue } from '@/lib/server/demo-wallet';
import { body, identity, json, failure, HttpError } from '@/lib/server/http';
import { advanceCopperResearch } from '@/lib/server/demo-research';
import { anonymousWalletResponse, ensureBrowserCookie } from '@/lib/server/demo-preview';

export async function GET(request:Request){
    let response:Response;
    try{
        const user=await identity(),params=new URL(request.url).searchParams;
        response=json(params.get('identity')==='1'?{email:user.email}:await wallet(user,Number(params.get('page')??0)));
    }catch(e){
        if(e instanceof HttpError&&e.status===401)return anonymousWalletResponse(request,e.message);
        response=failure(e);
    }
    return ensureBrowserCookie(request,response);
}
export async function POST(req:Request){
    try{
        const user=await identity(),input=await body(req);
        if(input.action==='settle'){await settleDue(2,user.userId);return json(await wallet(user));}
        if(input.action==='advance'){await advanceCopperResearch(user.userId);return json(await wallet(user));}
        const funding=input.funding===undefined?'regular':input.funding;
        if(funding!=='regular'&&funding!=='trial')throw new HttpError(400,'Choose trial or regular copper.');
        if(input.action==='quote'){
            if(input.days!==HORIZON)throw new HttpError(400,'Select the 15-period date window for this market before checking copper.');
            return json(await quote(user,input.instrument,funding));
        }
        if(input.action!=='enroll'&&input.action!=='confirm')throw new HttpError(400,'Choose a supported demo action.');
        const terms=funding==='trial'?COPPER_TRIAL_POLICY:COPPER_RESEARCH_POLICY;
        if(input.accepted!==true||input.policyVersion!==(input.action==='confirm'?terms:DEMO_POLICY))throw new HttpError(400,'Read the current copper terms and confirm explicitly.');
        if(input.action==='enroll')await enroll(user);
        else await confirm(user,input.id,input.delivery,funding);
        return json(await wallet(user));
    }catch(e){return failure(e);}
}
