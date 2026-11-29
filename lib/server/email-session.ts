import { db } from './db';
import { encryptEmail, decryptEmail, emailOwnerKey, emailPrivacyReady } from './email-privacy';
export { emailOwnerKey, emailPrivacyReady };

export const SESSION_COOKIE = '__Host-necessity-session';
export const BROWSER_COOKIE = '__Host-necessity-demo';
export const VIEW_COOKIE = '__Host-necessity-receipt';
export const CHALLENGE_COOKIE = '__Host-necessity-login';
const asHex = (value: Uint8Array) => Array.from(value, byte => byte.toString(16).padStart(2, '0')).join('');
export const randomSecret = () => asHex(crypto.getRandomValues(new Uint8Array(32)));
export async function digest(value: string) {
    return asHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))));
}
export function cookieValue(header: string | null, name: string) {
    const part=(header||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(name+'='));
    const value=part?.slice(name.length+1);
    return value && /^[0-9a-f]{64}$/.test(value) ? value : null;
}
export function setSecretCookie(response: Response, name: string, value: string, maxAge?: number) {
    response.headers.append('Set-Cookie', name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax'+(maxAge===undefined?'':'; Max-Age='+maxAge));
}
export function normalizedEmail(value:unknown):string|null {
    if(typeof value!=='string') return null;
    const email=value.trim().normalize('NFC').toLowerCase();
    return email.length<=254 && /^[^\s@<>(),;:\\"\[\]]+@[^\s@<>(),;:\\"\[\]]+\.[^\s@<>(),;:\\"\[\]]+$/.test(email) &&
        !/[\x00-\x1F\x7F]/.test(email) ? email : null;
}
export async function legacyEmailOwnerKey(email:string) {
    return 'email:'+await digest('necessity-account-v1/'+email);
}

export async function prepareAccountEmail(email:string, userId:string) {
    const [addressKey,ciphertext]=await Promise.all([emailOwnerKey(email),encryptEmail(email,userId)]);
    const contact=db().prepare(`INSERT INTO private_email_contacts(user_id,ciphertext)
        SELECT ?,? WHERE EXISTS(SELECT 1 FROM demo_accounts WHERE user_id=? AND email=?)
        ON CONFLICT(user_id) DO NOTHING`).bind(userId,ciphertext,userId,addressKey);
    return {addressKey,contact};
}

type Contact = {user_id:string; email:string; ciphertext:string|null};
async function readContact(row:Contact) {
    if (row.ciphertext) {
        const email=await decryptEmail(row.ciphertext,row.user_id);
        if (normalizedEmail(email)!==email || await emailOwnerKey(email)!==row.email)
            throw new Error('Invalid account contact');
        return email;
    }
    const email=normalizedEmail(row.email);
    if (!email) throw new Error('Account contact unavailable');
    const {addressKey,contact}=await prepareAccountEmail(email,row.user_id);
    // Both representations change together. Concurrent readers and deletions cannot recreate a wallet.
    await db().batch([
        db().prepare('UPDATE demo_accounts SET email=? WHERE user_id=? AND email=?').bind(addressKey,row.user_id,row.email),
        contact,
    ]);
    return email;
}
const contactQuery='SELECT a.user_id,a.email,c.ciphertext FROM demo_accounts a LEFT JOIN private_email_contacts c ON c.user_id=a.user_id';

export async function accountEmail(userId:string) {
    const row=await db().prepare(contactQuery+' WHERE a.user_id=?').bind(userId).first<Contact>();
    return row ? readContact(row) : null;
}

export async function findEmailAccount(email:string) {
    const tag=await emailOwnerKey(email), d=db();
    const indexed=await d.prepare('SELECT user_id FROM demo_accounts WHERE email=?').bind(tag).first<{user_id:string}>();
    if(indexed)return indexed;
    // Old provider accounts may have arbitrary owner IDs. Read their established identity before granting a wallet.
    const legacy=await d.prepare(contactQuery+' WHERE a.email=?').bind(email).first<Contact>();
    if(legacy)await readContact(legacy);
    // Re-read the tag to cover a concurrent migration of the same legacy row.
    return legacy ? {user_id:legacy.user_id} : d.prepare('SELECT user_id FROM demo_accounts WHERE email=?').bind(tag).first<{user_id:string}>();
}

export async function emailUser(header:string|null) {
    const token=cookieValue(header,SESSION_COOKIE);
    if(!token)return null;
    const tokenHash=await digest('session/'+token), d=db();
    const row=await d.prepare(`SELECT a.user_id,a.email,c.ciphertext,s.email AS old_session_email FROM email_sessions s
        JOIN demo_accounts a ON a.user_id=s.user_id LEFT JOIN private_email_contacts c ON c.user_id=a.user_id
        WHERE s.token_hash=? AND s.expires_at>? AND NOT EXISTS(SELECT 1 FROM closed_accounts x WHERE x.user_id=s.user_id)`)
        .bind(tokenHash,Date.now()).first<Contact & {old_session_email:string}>();
    if(!row)return null;
    const email=await readContact(row);
    if(row.old_session_email) {
        if(normalizedEmail(row.old_session_email)!==email)throw new Error('Legacy session address mismatch');
        await d.prepare("UPDATE email_sessions SET email='' WHERE token_hash=?").bind(tokenHash).run();
    }
    return {userId:row.user_id,email};
}

// The maintenance worker runs this in bounded batches. Counts alone leave the worker.
export async function migrateLegacyEmails(limit=12) {
    if(!emailPrivacyReady())return {accounts:0,sessions:0};
    const size=Math.max(1,Math.min(25,Math.floor(limit))), d=db();
    const rows=await d.prepare(contactQuery+" WHERE instr(a.email,'@')>0 LIMIT ?").bind(size).all<Contact>();
    for(const row of rows.results)await readContact(row);
    const scrubbed=await d.prepare(`UPDATE email_sessions SET email='' WHERE token_hash IN
        (SELECT s.token_hash FROM email_sessions s JOIN private_email_contacts c ON c.user_id=s.user_id WHERE s.email<>'' LIMIT ?)`).bind(size).run();
    return {accounts:rows.results.length,sessions:scrubbed.meta.changes};
}
export async function browserOwner(header:string|null) {
    const token=cookieValue(header,BROWSER_COOKIE);
    return token ? 'browser:'+await digest('guest/'+token) : null;
}
export async function browserViewKey(header:string|null){
    const token=cookieValue(header,VIEW_COOKIE);
    return token ? digest('guest-receipt/'+token) : null;
}
