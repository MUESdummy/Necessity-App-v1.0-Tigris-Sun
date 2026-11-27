import { json, failure, HttpError } from '@/lib/server/http';
import { getChatGPTUser } from '@/app/chatgpt-auth';
import { session } from '@/lib/server/trial';
import { trialRun } from '@/lib/server/ent-trial';
/** Preserve old receipts. Never create a guest wallet or issue a new guest credit. */
export async function GET(request: Request) {
    const empty = { copper:0, forecast:null, saved:false, progress:null, previous:null, previousSaved:false };
    try {
        const user=await getChatGPTUser();
        if(!user)return json(empty);
        const {row}=await session(request,false);
        const run=await trialRun(row.token_hash);
        return json({...empty,forecast:run?.user_id===user.userId && run.payload?JSON.parse(run.payload):null,saved:run?.user_id===user.userId,
            previous:row.user_id===user.userId && row.payload?JSON.parse(row.payload):null,previousSaved:row.user_id===user.userId});
    } catch(e) { return e instanceof HttpError && e.status===409 ? json(empty) : failure(e); }
}
export async function POST(){return json({error:'Guest forecasting has ended. Sign in to claim two free demo copper.'},410);}
