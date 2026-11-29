import { DEMO_POLICY } from '@/lib/core/demo-policy';
import { body, failure, HttpError, json } from '@/lib/server/http';
import { db } from '@/lib/server/db';
import { encryptEmail, decryptEmail } from '@/lib/server/email-privacy';
import { mailReady, sendMail } from '@/lib/server/mail';
import { reportMissingEmailSettings } from '@/lib/server/email-settings';
import { browserOwner, browserViewKey, cookieValue, CHALLENGE_COOKIE, SESSION_COOKIE, VIEW_COOKIE, digest,
    emailOwnerKey, emailPrivacyReady, legacyEmailOwnerKey, findEmailAccount, prepareAccountEmail,
    emailUser, normalizedEmail, randomSecret, setSecretCookie } from '@/lib/server/email-session';

const lifetime=10*60000;
type LinkProof = { code?:string; link:string; contact:string; savePreview:boolean; guest:string|null; view:string|null };
type Challenge = { address_key:string; browser_key:string; proof:string };
function linkProof(proof:string):LinkProof|null {
    return proof.startsWith('{') ? JSON.parse(proof) : null;
}
async function readLink(input:unknown,now:number) {
    const invalid=()=>new HttpError(400,'This sign-in link has expired or has already been used. Request a new email to continue.');
    if(typeof input!=='string'||!/^[0-9a-f]{64}$/.test(input))throw invalid();
    const hash=await digest('sign-in-link/'+input);
    // Search only live challenges. Older rows may contain a raw code digest rather than JSON.
    const row=await db().prepare(`SELECT address_key,browser_key,proof FROM email_challenges
        WHERE expires_at>? AND attempts<5 AND CASE WHEN json_valid(proof) THEN json_extract(proof,'$.link') END=?`)
        .bind(now,hash).first<Challenge>();
    const saved=row&&linkProof(row.proof);
    if(!row||!saved)throw invalid();
    const email=await decryptEmail(saved.contact,'challenge/'+row.browser_key);
    if(normalizedEmail(email)!==email || await emailOwnerKey(email)!==row.address_key)throw invalid();
    return {row,saved,email};
}
export async function GET(request?:Request) {
    try {
        const configured=mailReady()&&emailPrivacyReady(), nonce=cookieValue(request?.headers.get('cookie')??null,CHALLENGE_COOKIE);
        if (!configured) reportMissingEmailSettings();
        if(!nonce)return json({configured});
        const pending=await db().prepare('SELECT 1 FROM email_challenges WHERE browser_key=? AND expires_at>? AND attempts<5')
            .bind(await digest('challenge/'+nonce),Date.now()).first();
        return json({configured,pending:!!pending});
    }catch(error){return failure(error);}
}
export async function POST(request:Request) {
    try {
        const input=await body(request), cookies=request.headers.get('Cookie'), database=db(), now=Date.now();
        if(input.action==='logout'){
            const session=cookieValue(cookies,SESSION_COOKIE), nonce=cookieValue(cookies,CHALLENGE_COOKIE);
            if(session)await database.prepare('DELETE FROM email_sessions WHERE token_hash=?').bind(await digest('session/'+session)).run();
            if(nonce)await database.prepare('DELETE FROM email_challenges WHERE browser_key=?').bind(await digest('challenge/'+nonce)).run();
            const result=json({signedOut:true});
            for(const name of [SESSION_COOKIE,CHALLENGE_COOKIE,VIEW_COOKIE])setSecretCookie(result,name,'',0);
            return result;
        }
        if(!emailPrivacyReady() || (input.action==='request' && !mailReady())) {
            reportMissingEmailSettings();
            throw new HttpError(503,'Email sign-in is temporarily unavailable. You can still try a free forecast.');
        }
        const usingLink=input.action==='inspect-link'||input.action==='confirm-link';
        const checked=usingLink?await readLink(input.token,now):null;
        const current=usingLink||input.action==='verify'?await emailUser(cookies):null;
        if(input.action==='inspect-link'&&checked)return json({email:checked.email,
            ...(current&&current.email!==checked.email?{currentEmail:current.email}:{})});
        const switching=!!(current&&checked&&current.email!==checked.email);
        if(checked&&(switching?input.switchFrom!==current?.email:input.switchFrom!==undefined))
            throw new HttpError(409,'The account open in this browser has changed. Review the addresses and confirm your choice.');
        const email=checked?.email??normalizedEmail(input.email);
        if(!email)throw new HttpError(400,'Enter a valid email address.');
        const [addressKey,legacyKey]=await Promise.all([emailOwnerKey(email),legacyEmailOwnerKey(email)]);
        const savePreview=checked?checked.saved.savePreview:input.savePreview===true;
        if(input.action==='request'){
            const nonce=randomSecret(), token=randomSecret(), browser=await digest('challenge/'+nonce);
            const [linkHash,contact,guest,view]=await Promise.all([
                digest('sign-in-link/'+token),
                encryptEmail(email,'challenge/'+browser),browserOwner(cookies),browserViewKey(cookies),
            ]);
            const proof=JSON.stringify({link:linkHash,contact,savePreview,guest,view} satisfies LinkProof);
            // Reserve a send without disturbing the currently usable link.
            const reservation='sending/'+addressKey, reservationOwner='sending/'+browser;
            const reserved=await database.batch([
                database.prepare('DELETE FROM email_challenges WHERE expires_at<=?').bind(now),
                database.prepare('DELETE FROM email_sessions WHERE expires_at<=?').bind(now),
                database.prepare(`INSERT INTO email_challenges(address_key,browser_key,proof,sent_at,expires_at,attempts)
                    SELECT ?,?,'',?,?,0 WHERE (SELECT count(DISTINCT replace(address_key,'sending/',''))
                        FROM email_challenges WHERE sent_at>?)<60
                    AND NOT EXISTS(SELECT 1 FROM email_challenges WHERE address_key IN (?,?,?) AND sent_at>?)`)
                    .bind(reservation,reservationOwner,now,now+60000,now-lifetime,addressKey,legacyKey,reservation,now-60000),
            ]);
            if(!reserved[2].meta.changes)throw new HttpError(429,'Another email was not sent. Check your inbox for a recent link or wait a minute before trying again.');
            try{
                const actionUrl=new URL('/sign-in',request.url);
                if(input.view==='settings')actionUrl.searchParams.set('view','settings');
                actionUrl.hash='confirm='+token;
                await sendMail(email,'Your Necessity sign-in link',
                    'Open the link, then confirm the email address to sign in to eNecessity on that device.\n\n'+actionUrl.href+
                    '\n\nThis link can be used once and expires in ten minutes. If you did not request it, you can ignore this message.',
                    crypto.randomUUID(),{actionLabel:'Sign in to eNecessity',actionUrl:actionUrl.href});
            }catch(error){
                await database.prepare('DELETE FROM email_challenges WHERE address_key=? AND browser_key=?').bind(reservation,reservationOwner).run();
                throw error;
            }
            // A late response can only promote its own reservation. The active link
            // and any legacy challenge are replaced together after provider acceptance.
            const acceptedAt=Date.now();
            const activated=await database.batch([
                database.prepare(`UPDATE OR REPLACE email_challenges SET address_key=?,browser_key=?,proof=?,sent_at=?,expires_at=?
                    WHERE address_key=? AND browser_key=? AND expires_at>?`)
                    .bind(addressKey,browser,proof,acceptedAt,acceptedAt+lifetime,reservation,reservationOwner,acceptedAt),
                database.prepare(`DELETE FROM email_challenges WHERE address_key=?
                    AND EXISTS(SELECT 1 FROM email_challenges WHERE address_key=? AND browser_key=?)`)
                    .bind(legacyKey,addressKey,browser),
            ]);
            if(!activated[0].meta.changes)throw new HttpError(409,'This sign-in request has expired. Please request a new email.');
            const result=json({sent:true});setSecretCookie(result,CHALLENGE_COOKIE,nonce,600);return result;
        }
        let challenge:Challenge, browser:string;
        if(checked) {
            challenge=checked.row;browser=challenge.browser_key;
        } else {
            if(current&&current.email!==email)throw new HttpError(409,'Sign out or request a new sign-in link to switch accounts.');
            if(input.action!=='verify')throw new HttpError(400,'Choose a supported sign-in action.');
            const nonce=cookieValue(cookies,CHALLENGE_COOKIE),code=typeof input.code==='string'?input.code.trim().toUpperCase():'';
            const legacy=/^\d{8}$/.test(code);
            if(!nonce||(!legacy&&!/^[A-Z0-9]{5}$/.test(code)))throw new HttpError(400,'Enter the code from your email in the browser where you requested it.');
            const challengeKey=legacy?legacyKey:addressKey;
            browser=await digest('challenge/'+nonce);
            const codeHash=await digest(JSON.stringify([nonce,challengeKey,code,savePreview]));
            const attempt=await database.prepare(`UPDATE email_challenges SET attempts=attempts+1 WHERE address_key IN (?,?) AND browser_key=?
                AND expires_at>? AND attempts<5 AND CASE WHEN substr(proof,1,1)='{' THEN json_type(proof,'$.code')='text' ELSE 1 END
                RETURNING address_key,browser_key,proof`)
                .bind(addressKey,legacyKey,browser,now).first<Challenge>();
            if(!attempt||attempt.address_key!==challengeKey||(linkProof(attempt.proof)?.code??attempt.proof)!==codeHash)
                throw new HttpError(400,'The code did not match or has expired. Request a new sign-in link.');
            challenge=attempt;
        }
        const {address_key:challengeKey,proof}=challenge;
        const existing=await findEmailAccount(email),userId=existing?.user_id??addressKey;
        const {contact}=await prepareAccountEmail(email,userId);
        const previousSession=cookieValue(cookies,SESSION_COOKIE),guest=await browserOwner(cookies),view=await browserViewKey(cookies);
        const previousHash=previousSession?await digest('session/'+previousSession):null;
        const token=randomSecret(),sessionHash=await digest('session/'+token),verifiedAt=Date.now();
        const changes=[
            database.prepare(`INSERT INTO email_sessions(token_hash,user_id,email,expires_at)
                SELECT ?,?,'',? WHERE EXISTS(SELECT 1 FROM email_challenges WHERE address_key=? AND browser_key=? AND proof=? AND expires_at>?)
                AND NOT EXISTS(SELECT 1 FROM closed_accounts WHERE user_id IN (?,?,?))
                AND (? IS NULL OR EXISTS(SELECT 1 FROM email_sessions WHERE token_hash=? AND user_id=? AND expires_at>?))`)
                .bind(sessionHash,userId,verifiedAt+7*86400000,challengeKey,browser,proof,verifiedAt,userId,addressKey,legacyKey,
                    current?previousHash:null,previousHash,current?.userId??null,verifiedAt),
            database.prepare(`INSERT OR IGNORE INTO accounts(user_id,trial_copper,accepted_version,created_at)
                SELECT ?,0,'email-sign-in-v1',? WHERE EXISTS(SELECT 1 FROM email_sessions WHERE token_hash=?)`)
                .bind(userId,now,sessionHash),
            database.prepare(`INSERT INTO demo_accounts(user_id,email,policy,created_at)
                SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM email_sessions WHERE token_hash=?)
                ON CONFLICT(user_id) DO NOTHING`).bind(userId,addressKey,DEMO_POLICY,now,sessionHash),
            contact,
            database.prepare(`DELETE FROM email_challenges WHERE address_key=? AND browser_key=? AND proof=?
                AND EXISTS(SELECT 1 FROM email_sessions WHERE token_hash=?)`).bind(challengeKey,browser,proof,sessionHash),
        ];
        if(previousHash)changes.push(database.prepare(`DELETE FROM email_sessions WHERE token_hash=?
            AND EXISTS(SELECT 1 FROM email_sessions WHERE token_hash=?)`).bind(previousHash,sessionHash));
        const bound=linkProof(proof);
        const attach=!!(savePreview&&guest&&view&&(!bound||(bound.guest===guest&&bound.view===view)));
        if(attach){
            // A later explicit save can replace the usage marker with the guest's receipt.
            changes.push(database.prepare(`DELETE FROM demo_previews WHERE user_id=? AND selection='' AND payload IS NULL
                AND EXISTS(SELECT 1 FROM demo_previews WHERE owner_key=? AND user_id IS NULL AND issued_at IS NOT NULL AND lease_id=?)
                AND EXISTS(SELECT 1 FROM email_sessions WHERE token_hash=?)`).bind(userId,guest,view,sessionHash));
            changes.push(database.prepare(`UPDATE OR IGNORE demo_previews SET user_id=?,lease_id='' WHERE owner_key=? AND user_id IS NULL
                AND issued_at IS NOT NULL AND lease_id=? AND EXISTS(SELECT 1 FROM email_sessions WHERE token_hash=?)`)
                .bind(userId,guest,view,sessionHash));
        }
        const attachIndex=changes.length-1;
        // Another browser can request a link for this address. Only carry usage
        // from the confirming browser, and never copy its result without consent.
        const originatingGuest=guest&&(!bound||bound.guest===guest)?guest:null;
        if(originatingGuest){
            // If a guest request is still computing in another tab, switch to the
            // account before it can publish a second, independent entitlement.
            changes.push(database.prepare(`DELETE FROM demo_previews WHERE owner_key=? AND user_id IS NULL AND issued_at IS NULL
                AND EXISTS(SELECT 1 FROM email_sessions WHERE token_hash=?)`).bind(originatingGuest,sessionHash));
            changes.push(database.prepare(`INSERT OR IGNORE INTO demo_previews(owner_key,user_id,lease_id,lease_until,selection,issued_at,payload)
                SELECT ?,?,'',0,'',?,NULL FROM demo_previews WHERE owner_key=? AND issued_at IS NOT NULL AND user_id IS NULL
                AND EXISTS(SELECT 1 FROM email_sessions WHERE token_hash=?)`).bind('account:'+userId,userId,now,originatingGuest,sessionHash));
        }
        const signed=await database.batch(changes);
        if(!signed[0].meta.changes){
            if(await database.prepare('SELECT 1 FROM closed_accounts WHERE user_id IN (?,?,?)').bind(userId,addressKey,legacyKey).first())
                throw new HttpError(403,'This account was permanently closed. Its welcome copper cannot be claimed again with this email. You can use a different verified email to create an account on this same network.');
            if(current&&!await emailUser(cookies))throw new HttpError(409,'The account open in this browser has changed. Review the addresses and confirm your choice.');
            throw new HttpError(400,'This sign-in request has expired or has already been used.');
        }
        let guestCopy:unknown=null;
        if(attach&&!signed[attachIndex].meta.changes){
            const untouched=await database.prepare('SELECT issued_at,selection,payload FROM demo_previews WHERE owner_key=? AND user_id IS NULL AND lease_id=? AND issued_at IS NOT NULL')
                .bind(guest,view).first<{issued_at:number;selection:string;payload:string}>();
            if(untouched)guestCopy={issuedAt:untouched.issued_at,selection:untouched.selection,result:JSON.parse(untouched.payload)};
        }
        const result=json({signedIn:true,email,guestCopy});setSecretCookie(result,SESSION_COOKIE,token);
        const pendingNonce=cookieValue(cookies,CHALLENGE_COOKIE);
        if(pendingNonce&&await digest('challenge/'+pendingNonce)===browser)setSecretCookie(result,CHALLENGE_COOKIE,'',0);
        return result;
    }catch(error){return failure(error);}
}
