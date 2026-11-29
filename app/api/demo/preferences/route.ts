import { body, failure, identity, json } from '@/lib/server/http';
import { noticePreferences, setNoticePreference, setProgressTime } from '@/lib/server/notice-preferences';

export async function GET(){
    try{return json(await noticePreferences((await identity()).userId));}catch(error){return failure(error);}
}
export async function POST(request:Request){
    try{
        const user=await identity(),choice=await body(request);
        if(choice.kind==='progressTime')return json(await setProgressTime(user.userId,choice.time,choice.zone));
        return json(await setNoticePreference(user.userId,choice.kind,choice.enabled));
    }catch(error){return failure(error);}
}
