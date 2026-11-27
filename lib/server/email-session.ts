import { db } from './db';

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
export async function emailUser(header:string|null) {
    const token=cookieValue(header,SESSION_COOKIE);
    if(!token)return null;
    return db().prepare(`SELECT s.user_id AS userId,s.email FROM email_sessions s
        WHERE s.token_hash=? AND s.expires_at>? AND NOT EXISTS(SELECT 1 FROM closed_accounts c WHERE c.user_id=s.user_id)`)
        .bind(await digest('session/'+token),Date.now()).first<{userId:string;email:string}>();
}
export async function emailOwnerKey(email:string) {
    return 'email:'+await digest('necessity-account-v1/'+email);
}
export async function browserOwner(header:string|null) {
    const token=cookieValue(header,BROWSER_COOKIE);
    return token ? 'browser:'+await digest('guest/'+token) : null;
}
export async function browserViewKey(header:string|null){
    const token=cookieValue(header,VIEW_COOKIE);
    return token ? digest('guest-receipt/'+token) : null;
}
