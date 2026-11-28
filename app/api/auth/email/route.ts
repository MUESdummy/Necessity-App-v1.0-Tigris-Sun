import { DEMO_POLICY } from '@/lib/core/demo-policy';
import { body, failure, HttpError, json } from '@/lib/server/http';
import { db } from '@/lib/server/db';
import { mailReady, sendMail } from '@/lib/server/mail';
import { browserOwner, browserViewKey, cookieValue, CHALLENGE_COOKIE, SESSION_COOKIE, VIEW_COOKIE, digest,
    emailOwnerKey, normalizedEmail, randomSecret, setSecretCookie } from '@/lib/server/email-session';

export async function GET() {
    return json({configured:mailReady()});
}
export async function POST(request:Request) {
    try {
        const input=await body(request), cookies=request.headers.get('Cookie'), database=db(), now=Date.now();
        if(input.action==='logout'){
            const session=cookieValue(cookies,SESSION_COOKIE);
            if(session)await database.prepare('DELETE FROM email_sessions WHERE token_hash=?').bind(await digest('session/'+session)).run();
            const result=json({signedOut:true});
            for(const name of [SESSION_COOKIE,CHALLENGE_COOKIE,VIEW_COOKIE])setSecretCookie(result,name,'',0);
            return result;
        }
        const email=normalizedEmail(input.email);
        if(!email)throw new HttpError(400,'Enter a valid email address.');
        const addressKey=await emailOwnerKey(email), savePreview=input.savePreview===true;
        if(input.action==='request'){
            if(!mailReady())throw new HttpError(503,'Email sign-in is temporarily unavailable. You can still try the free forecast in this browser.');
            const nonce=randomSecret();
            // Rejection sampling gives each possible eight-digit code equal probability.
            let sample:number;
            do{sample=crypto.getRandomValues(new Uint32Array(1))[0];}while(sample>=4200000000);
            const code=String(sample%100000000).padStart(8,'0');
            const browser=await digest('challenge/'+nonce);
            const proof=await digest(JSON.stringify([nonce,addressKey,code,savePreview]));
            await database.batch([
                database.prepare('DELETE FROM email_challenges WHERE expires_at<=?').bind(now),
                database.prepare('DELETE FROM email_sessions WHERE expires_at<=?').bind(now),
            ]);
            const permitted=await database.prepare(`INSERT INTO email_challenges(address_key,browser_key,proof,sent_at,expires_at,attempts)
                SELECT ?,?,?,?,?,0 WHERE (SELECT count(*) FROM email_challenges WHERE sent_at>?)<60
                ON CONFLICT(address_key) DO UPDATE SET browser_key=excluded.browser_key,proof=excluded.proof,
                sent_at=excluded.sent_at,expires_at=excluded.expires_at,attempts=0 WHERE email_challenges.sent_at<=?
                RETURNING address_key`).bind(addressKey,browser,proof,now,now+600000,now-600000,now-60000).first();
            if(!permitted)throw new HttpError(429,'Please wait a minute before requesting another sign-in code.');
            try{await sendMail(email,'Your Necessity sign-in code','Enter '+code+' in the same browser to sign in to Necessity. It expires in ten minutes. If you did not request this code you can ignore this message.',crypto.randomUUID());}
            catch(error){await database.prepare('DELETE FROM email_challenges WHERE address_key=? AND browser_key=?').bind(addressKey,browser).run();throw error;}
            const result=json({sent:true});setSecretCookie(result,CHALLENGE_COOKIE,nonce,600);return result;
        }
        if(input.action!=='verify')throw new HttpError(400,'Choose a supported sign-in action.');
        const nonce=cookieValue(cookies,CHALLENGE_COOKIE);
        if(!nonce||typeof input.code!=='string'||!/^\d{8}$/.test(input.code))throw new HttpError(400,'Enter the eight-digit code in the browser where you requested it.');
        const browser=await digest('challenge/'+nonce),proof=await digest(JSON.stringify([nonce,addressKey,input.code,savePreview]));
        const attempt=await database.prepare('UPDATE email_challenges SET attempts=attempts+1 WHERE address_key=? AND browser_key=? AND expires_at>? AND attempts<5 RETURNING proof')
            .bind(addressKey,browser,now).first<{proof:string}>();
        if(!attempt||proof!==attempt.proof)throw new HttpError(400,'The code did not match or has expired. Request a new code if needed.');
        const consumed=await database.prepare('DELETE FROM email_challenges WHERE address_key=? AND browser_key=? AND proof=? AND expires_at>? RETURNING address_key')
            .bind(addressKey,browser,proof,now).first();
        if(!consumed)throw new HttpError(400,'This code has expired or has already been used.');
        const existing=await database.prepare('SELECT user_id FROM demo_accounts WHERE email=?').bind(email).first<{user_id:string}>();
        const userId=existing?.user_id??addressKey;
        const previousSession=cookieValue(cookies,SESSION_COOKIE), guest=await browserOwner(cookies), view=await browserViewKey(cookies);
        const token=randomSecret(),sessionHash=await digest('session/'+token);
        const changes=[
            database.prepare(`INSERT INTO email_sessions(token_hash,user_id,email,expires_at)
                SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM closed_accounts WHERE user_id IN (?,?))`)
                .bind(sessionHash,userId,email,now+7*86400000,userId,addressKey),
            database.prepare(`INSERT OR IGNORE INTO accounts(user_id,trial_copper,accepted_version,created_at)
                SELECT ?,0,'email-sign-in-v1',? WHERE EXISTS(SELECT 1 FROM email_sessions WHERE token_hash=?)`)
                .bind(userId,now,sessionHash),
            database.prepare(`INSERT INTO demo_accounts(user_id,email,policy,created_at)
                SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM email_sessions WHERE token_hash=?)
                ON CONFLICT(user_id) DO NOTHING`)
                .bind(userId,email,DEMO_POLICY,now,sessionHash),
        ];
        if(previousSession)changes.push(database.prepare('DELETE FROM email_sessions WHERE token_hash=?').bind(await digest('session/'+previousSession)));
        const attach=!!(savePreview&&guest&&view);
        if(attach)changes.push(database.prepare(`UPDATE OR IGNORE demo_previews SET user_id=?,lease_id='' WHERE owner_key=? AND user_id IS NULL
            AND issued_at IS NOT NULL AND lease_id=? AND EXISTS(SELECT 1 FROM email_sessions WHERE token_hash=?)`)
            .bind(userId,guest,view,sessionHash));
        const signed=await database.batch(changes);
        if(!signed[0].meta.changes)throw new HttpError(403,'This Necessity account has been closed.');
        let guestCopy:unknown=null;
        if(attach&&!signed[signed.length-1].meta.changes){
            const untouched=await database.prepare('SELECT issued_at,selection,payload FROM demo_previews WHERE owner_key=? AND user_id IS NULL AND lease_id=? AND issued_at IS NOT NULL')
                .bind(guest,view).first<{issued_at:number;selection:string;payload:string}>();
            if(untouched)guestCopy={issuedAt:untouched.issued_at,selection:untouched.selection,result:JSON.parse(untouched.payload)};
        }
        const result=json({signedIn:true,guestCopy});setSecretCookie(result,SESSION_COOKIE,token);setSecretCookie(result,CHALLENGE_COOKIE,'',0);
        return result;
    }catch(error){return failure(error);}
}
