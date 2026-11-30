import {HttpError,identity,json} from '@/lib/server/http';
import {readTicker} from '@/lib/server/ticker-evidence';

export const dynamic='force-dynamic';
export async function GET(request:Request){
    try{
        await identity();
        return json(await readTicker(new URL(request.url).searchParams));
    }catch(error){
        return error instanceof HttpError?json({error:error.message},error.status):
            json({error:'Current source readings are unavailable. Try the next check.'},503);
    }
}
