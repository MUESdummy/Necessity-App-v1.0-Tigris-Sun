import { db } from '@/lib/server/db';
import { identity,json,failure } from '@/lib/server/http';
export async function GET(request:Request){
  try{
    const user=await identity(),id=new URL(request.url).searchParams.get('id');
    const r=await db().prepare('SELECT a.payload FROM analysis_runs a JOIN research r ON r.id=a.research_id WHERE r.user_id=? AND r.id=? ORDER BY a.created_at DESC,a.id DESC LIMIT 1').bind(user.userId,id||'').first<{payload:string}>();
    return json({analysis:r?JSON.parse(r.payload):null});
  }catch(e){return failure(e);}
}
export async function POST() {
    return json({ error: 'This earlier demo is read-only. Open Predict and use the signed-in Copper demo.' }, 410);
}
