import { db } from './db';
import { HttpError, json } from './http';
import { browserOwner, browserViewKey, BROWSER_COOKIE, VIEW_COOKIE, cookieValue, emailUser, randomSecret, setSecretCookie } from './email-session';

type PreviewRow={owner_key:string;selection:string;issued_at:number|null;payload:string|null};
type Owner={userId:string|null;key:string;view:string|null};

export function ensureBrowserCookie(request:Request,response:Response) {
    if(!cookieValue(request.headers.get('Cookie'),BROWSER_COOKIE))
        setSecretCookie(response,BROWSER_COOKIE,randomSecret(),31536000);
    if(!cookieValue(request.headers.get('Cookie'),VIEW_COOKIE))
        setSecretCookie(response,VIEW_COOKIE,randomSecret());
    return response;
}
async function owner(request:Request):Promise<Owner|null> {
    const header=request.headers.get('cookie'), user=await emailUser(header);
    if(user)return {key:'account:'+user.userId,userId:user.userId,view:null};
    const key=await browserOwner(header);
    return key?{key,userId:null,view:await browserViewKey(header)}:null;
}
async function findPreview(who:Owner) {
    return who.userId?
        db().prepare('SELECT owner_key,selection,issued_at,payload FROM demo_previews WHERE user_id=?').bind(who.userId).first<PreviewRow>():
        db().prepare('SELECT owner_key,selection,issued_at,CASE WHEN lease_id=? AND user_id IS NULL THEN payload END AS payload FROM demo_previews WHERE owner_key=?').bind(who.view,who.key).first<PreviewRow>();
}
export async function previousPreview(request:Request) {
    const who=await owner(request);
    const row=who&&await findPreview(who);
    return row?.payload?{selection:row.selection,issuedAt:row.issued_at,result:JSON.parse(row.payload)}:null;
}
export async function withDemoPrediction<T>(request:Request,compute:()=>Promise<T>,target?:string) {
    const url=new URL(request.url);
    if(request.method!=='POST'||request.headers.get('origin')!==url.origin||
        request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')
        throw new HttpError(403,'Start your forecast from the Explore page.');
    const who=await owner(request);
    if(!who||(!who.userId&&!who.view))return ensureBrowserCookie(request,json({error:'Your demo is ready. Choose the forecast button again. Allow site cookies to remember your result.'},428));
    // A stable selection can replay its stored result. Routes with JSON-only
    // inputs pass their validated target explicitly; unknown selections cannot alias.
    const key=url.pathname+'?'+(target===undefined?url.searchParams.toString():encodeURIComponent(target));
    const replayable=target!==undefined||url.search.length>1;
    const old=await findPreview(who);
    const used=()=>json({code:'DEMO_USED',error:'You have used your free forecast. Open Previous predictions to see your result.'},409);
    if(old?.issued_at!=null)return replayable&&old.selection===key&&old.payload?json(JSON.parse(old.payload)):used();
    const database=db(), lease=randomSecret(),now=Date.now(),ownerKey=old?.owner_key??who.key;
    const acquired=await database.prepare(`INSERT INTO demo_previews(owner_key,user_id,lease_id,lease_until,selection)
        SELECT ?,?,?,?,? WHERE NOT EXISTS(
          SELECT 1 FROM demo_forecasts f JOIN demo_accounts a ON a.user_id=f.user_id
          WHERE f.user_id=? AND a.policy='demo-copper-single-v3')
        ON CONFLICT DO UPDATE SET lease_id=excluded.lease_id,lease_until=excluded.lease_until,selection=excluded.selection
        WHERE demo_previews.issued_at IS NULL AND demo_previews.lease_until<=?
          AND (demo_previews.user_id IS excluded.user_id) RETURNING owner_key`)
        .bind(ownerKey,who.userId,lease,now+120000,key,who.userId,now).first<{owner_key:string}>();
    if(!acquired){
        const current=await findPreview(who);
        if(current?.issued_at!=null)return replayable&&current.selection===key&&current.payload?json(JSON.parse(current.payload)):used();
        if(who.userId && !current)return used();
        return json({code:'DEMO_BUSY',error:'A forecast is already running. Open Previous predictions when it finishes.'},409);
    }
    try{
        const result=await compute(), payload=JSON.stringify(result);
        if(payload===undefined||new TextEncoder().encode(payload).length>1_500_000)throw new HttpError(503,'The forecast could not be saved. Your demo is still available.');
        const saved=await database.prepare('UPDATE demo_previews SET issued_at=?,payload=?,lease_until=0,lease_id=? WHERE owner_key=? AND lease_id=? AND issued_at IS NULL')
            .bind(Date.now(),payload,who.view??'',acquired.owner_key,lease).run();
        if(saved.meta.changes!==1)throw new HttpError(409,'The forecast session changed. Open Previous predictions to check your result.');
        return json(result);
    }catch(error){
        await database.prepare('DELETE FROM demo_previews WHERE owner_key=? AND lease_id=? AND issued_at IS NULL').bind(acquired.owner_key,lease).run();
        throw error;
    }
}
