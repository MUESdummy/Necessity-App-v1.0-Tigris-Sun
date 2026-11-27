import { json, failure, HttpError } from '@/lib/server/http';
import { getEmailUser } from '@/app/email-auth';
import { session } from '@/lib/server/trial';
import { trialRun } from '@/lib/server/ent-trial';
/** Preserve old receipts. Never create a guest wallet or issue a new guest credit. */
export async function GET(request: Request) {
    const empty = { copper:0, forecast:null, saved:false, progress:null, previous:null, previousSaved:false };
    try {
        const user=await getEmailUser();
        if(!user)return json(empty);
        const {row}=await session(request,false);
        const run=await trialRun(row.token_hash);
        return json({...empty,forecast:run?.user_id===user.userId && run.payload?JSON.parse(run.payload):null,saved:run?.user_id===user.userId,
            previous:row.user_id===user.userId && row.payload?JSON.parse(row.payload):null,previousSaved:row.user_id===user.userId});
    } catch(e) { return e instanceof HttpError && e.status===409 ? json(empty) : failure(e); }
}
export async function POST(){return json({error:'Open Explore to try one demo forecast.'},410);}
