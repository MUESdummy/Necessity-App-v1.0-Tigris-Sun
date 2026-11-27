import { env } from 'cloudflare:workers';
import { db } from './db';
import { HttpError } from './http';
export function pinReady() { return ((env as unknown as {
    TRANSACTION_PIN_SECRET?: string;
}).TRANSACTION_PIN_SECRET?.length ?? 0) >= 32; }
const secret = () => (env as unknown as {
    TRANSACTION_PIN_SECRET: string;
}).TRANSACTION_PIN_SECRET;
export async function hashPin(user: string, pin: string, salt: string) {
    if (!pinReady())
        throw new HttpError(503, 'Transaction PIN security is not connected yet.');
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const peppered = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(JSON.stringify([user, pin])));
    const material = await crypto.subtle.importKey('raw', peppered, 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100000 }, material, 256);
    return Array.from(new Uint8Array(bits)).map(n => n.toString(16).padStart(2, '0')).join('');
}
export async function verifyPin(user: string, pin: string) {
    if (!/^\d{4}$/.test(pin))
        throw new HttpError(400, 'Enter your four-digit transaction PIN.');
    // Atomically reserve each attempt before hashing. Five attempts per 15-minute window.
    const now = Date.now();
    const row = await db().prepare('UPDATE transaction_pins SET attempts=CASE WHEN blocked_until<=? THEN 1 ELSE attempts+1 END,blocked_until=CASE WHEN blocked_until<=? THEN ? ELSE blocked_until END WHERE user_id=? AND (attempts<5 OR blocked_until<=?) RETURNING salt,hash').bind(now, now, now + 900000, user, now).first<{
        salt: string;
        hash: string;
    }>();
    if (!row)
        throw new HttpError(429, 'PIN is not configured, or attempts are exhausted. Wait 15 minutes before retrying.');
    const given = await hashPin(user, pin, row.salt);
    let different = 0;
    for (let i = 0; i < given.length; i++)
        different |= given.charCodeAt(i) ^ row.hash.charCodeAt(i);
    if (different)
        throw new HttpError(403, 'Incorrect transaction PIN.');
    return true;
}
