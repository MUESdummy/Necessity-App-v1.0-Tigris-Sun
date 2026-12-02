import { db } from './db';
import { HttpError, json, rateLimit } from './http';
import { browserOwner, browserViewKey, BROWSER_COOKIE, VIEW_COOKIE, cookieValue, digest, emailUser, randomSecret, setSecretCookie } from './email-session';

type PreviewRow={owner_key:string;selection:string;issued_at:number|null;payload:string|null};
type Owner={userId:string|null;key:string;view:string|null};
const unavailableReason='The free forecast has already been used. Its saved result is unavailable in this session.';

export function ensureBrowserCookie(request:Request,response:Response,fresh?:{browser:string;view:string}) {
    if(!cookieValue(request.headers.get('Cookie'),BROWSER_COOKIE))
        setSecretCookie(response,BROWSER_COOKIE,fresh?.browser??randomSecret(),31536000);
    if(!cookieValue(request.headers.get('Cookie'),VIEW_COOKIE))
        setSecretCookie(response,VIEW_COOKIE,fresh?.view??randomSecret());
    return response;
}
export async function anonymousWalletResponse(request:Request,message:string) {
    const header=request.headers.get('Cookie');
    const browser=cookieValue(header,BROWSER_COOKIE)??randomSecret(),view=cookieValue(header,VIEW_COOKIE)??randomSecret();
    // A different browser or receipt session invalidates the cached UI. The
    // public tag cannot serve as either of the cookies required to read a result.
    const guestView=await digest('workspace-guest-view/'+browser+'/'+view);
    return ensureBrowserCookie(request,json({error:message,guestView},401),{browser,view});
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
export async function previewStatus(request:Request) {
    const who=await owner(request);
    if(!who)return {used:false,canOpenPrevious:false};
    const row=who.userId
        ?await db().prepare('SELECT issued_at, payload IS NOT NULL AS readable FROM demo_previews WHERE user_id=?')
            .bind(who.userId).first<{issued_at:number|null;readable:number}>()
        :await db().prepare('SELECT issued_at, (payload IS NOT NULL AND user_id IS NULL AND lease_id=?) AS readable FROM demo_previews WHERE owner_key=?')
            .bind(who.view,who.key).first<{issued_at:number|null;readable:number}>();
    return {used:row?.issued_at!=null,canOpenPrevious:!!row?.readable};
}
export async function previewHistory(request:Request) {
    const who=await owner(request);
    const row=who&&await findPreview(who);
    if(row?.payload)return {preview:{selection:row.selection,issuedAt:row.issued_at,result:JSON.parse(row.payload)}};
    return row?.issued_at!=null?{preview:null,unavailableReason:who?.userId?'Your included forecast was used without saving a copy to this account.':unavailableReason}:{preview:null};
}
export async function previousPreview(request:Request) {
    return (await previewHistory(request)).preview;
}
export async function withDemoPrediction<T>(request:Request,compute:()=>Promise<T>,target?:string,access:'preview'|'public-outlook'='preview') {
    const url=new URL(request.url);
    if(request.method!=='POST'||request.headers.get('origin')!==url.origin||
        request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')
        throw new HttpError(403,'Start your forecast from the Explore page.');
    const who=await owner(request);
    if(access==='public-outlook'&&who?.userId){
        await rateLimit('public-outlook:'+who.userId);
        return json(await compute());
    }
    // A stable selection can replay its stored result. Routes with JSON-only
    // inputs pass their validated target explicitly; unknown selections cannot alias.
    const key=url.pathname+'?'+(target===undefined?url.searchParams.toString():encodeURIComponent(target));
    const replayable=target!==undefined||url.search.length>1;
    function completed(row:PreviewRow){
        if(row.payload&&replayable&&row.selection===key)return json(JSON.parse(row.payload));
        const canOpenPrevious=!!row.payload;
        if(who?.userId)return json({code:'DEMO_USED',canOpenPrevious,error:canOpenPrevious?'Your included forecast is saved in Previous predictions.':'Your included forecast has been used.'},409);
        return json({code:'DEMO_USED',canOpenPrevious,error:canOpenPrevious?'You have used your free forecast. Your result is saved in Previous predictions.':unavailableReason},409);
    }
    const old=who&&await findPreview(who);
    if(old?.issued_at!=null)return completed(old);
    if(!who||(!who.userId&&!who.view))return ensureBrowserCookie(request,json({error:'Your demo is ready. Choose the forecast button again. Allow site cookies to remember your result.'},428));
    const database=db(), lease=randomSecret(),now=Date.now(),ownerKey=old?.owner_key??who.key;
    const acquired=await database.prepare(`INSERT INTO demo_previews(owner_key,user_id,lease_id,lease_until,selection)
        VALUES(?,?,?,?,?)
        ON CONFLICT DO UPDATE SET lease_id=excluded.lease_id,lease_until=excluded.lease_until,selection=excluded.selection
        WHERE demo_previews.issued_at IS NULL AND demo_previews.lease_until<=?
          AND (demo_previews.user_id IS excluded.user_id) RETURNING owner_key`)
        .bind(ownerKey,who.userId,lease,now+120000,key,now).first<{owner_key:string}>();
    if(!acquired){
        const current=await findPreview(who);
        if(current?.issued_at!=null)return completed(current);
        return json({code:'DEMO_BUSY',error:'A forecast is already running. Try again after it finishes.'},409);
    }
    try{
        const result=await compute(), payload=JSON.stringify(result);
        if(payload===undefined||new TextEncoder().encode(payload).length>1_500_000)throw new HttpError(503,'The forecast could not be saved. Your demo is still available.');
        const saved=await database.prepare('UPDATE demo_previews SET issued_at=?,payload=?,lease_until=0,lease_id=? WHERE owner_key=? AND lease_id=? AND issued_at IS NULL')
            .bind(Date.now(),payload,who.view??'',acquired.owner_key,lease).run();
        if(saved.meta.changes!==1)throw new HttpError(409,'The session changed before this forecast was saved. Reopen Explore to check your available forecast.');
        return json(result);
    }catch(error){
        await database.prepare('DELETE FROM demo_previews WHERE owner_key=? AND lease_id=? AND issued_at IS NULL').bind(acquired.owner_key,lease).run();
        throw error;
    }
}
