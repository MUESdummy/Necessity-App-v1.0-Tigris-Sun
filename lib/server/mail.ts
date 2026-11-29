import { env } from 'cloudflare:workers';
import { HttpError } from './http';
import { brandedMail, type MailAction } from './mail-template';
type MailEnv = {
    RESEND_API_KEY?: string;
    MAIL_FROM?: string;
    DELETE_CODE_SECRET?: string;
};
export function mailConfig() { return env as unknown as MailEnv; }
export function mailReady() { const e = mailConfig(); return !!(e.RESEND_API_KEY && e.MAIL_FROM); }
export function deletionReady() { return mailReady() && (mailConfig().DELETE_CODE_SECRET?.length ?? 0) >= 32; }
export async function sendMail(to: string, subject: string, text: string, key: string, action?:MailAction) {
    if (!mailReady())
        throw new HttpError(503, 'Email delivery is not connected yet. No email has been sent.');
    const e = mailConfig();
    const response = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${e.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': key }, body: JSON.stringify({ from: e.MAIL_FROM, to: [to], subject, text, html: brandedMail(subject,text,action) }), signal: AbortSignal.timeout(10000) });
    if (!response.ok)
        throw new HttpError(503, 'Email delivery failed. Please try again later.');
}
export async function codeHash(user: string, id: string, code: string) {
    if (!deletionReady())
        throw new HttpError(503, 'Email confirmation for deletion is not connected yet. Your account is unchanged.');
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(mailConfig().DELETE_CODE_SECRET!), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(JSON.stringify([user, id, code]))))).map(v => v.toString(16).padStart(2, '0')).join('');
}
