import { body, failure, identity, json } from '@/lib/server/http';
import { noticePreferences, setNoticePreference } from '@/lib/server/notice-preferences';

export async function GET(){
    try{return json(await noticePreferences((await identity()).userId));}catch(error){return failure(error);}
}
export async function POST(request:Request){
    try{
        const user=await identity(),choice=await body(request);
        return json(await setNoticePreference(user.userId,choice.kind,choice.enabled));
    }catch(error){return failure(error);}
}
