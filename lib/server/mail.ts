import { env } from 'cloudflare:workers';
import { HttpError } from './http';
import { brandedMail, type MailAction } from './mail-template';
import { emailSetting } from './email-settings';
type MailEnv = {
    RESEND_API_KEY?: string;
    MAIL_FROM?: string;
    DELETE_CODE_SECRET?: string;
};
export function mailConfig(): MailEnv {
    return {
        RESEND_API_KEY: emailSetting('RESEND_API_KEY'),
        MAIL_FROM: emailSetting('MAIL_FROM'),
        DELETE_CODE_SECRET: (env as unknown as MailEnv).DELETE_CODE_SECRET,
    };
}
export function mailReady() { const e = mailConfig(); return !!(e.RESEND_API_KEY && e.MAIL_FROM); }
export function deletionReady() { return mailReady() && (mailConfig().DELETE_CODE_SECRET?.length ?? 0) >= 32; }
export async function sendMail(to: string, subject: string, text: string, key: string, action?:MailAction) {
    if (!mailReady())
        throw new HttpError(503, 'Email delivery is not connected yet. No email has been sent.');
    const e = mailConfig();
    const unconfirmed = () => new HttpError(503, 'Email delivery could not be confirmed. Please try again.');
    const message = { from: e.MAIL_FROM, to: [to], subject, text, html: brandedMail(subject,text,action) };
    let response: Response;
    try {
        response = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: { Authorization: `Bearer ${e.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': key },
            body: JSON.stringify(message),
            signal: AbortSignal.timeout(10000),
        });
    } catch {
        console.error('Resend mail request did not complete');
        throw unconfirmed();
    }
    if (!response.ok) {
        console.error('Resend rejected a mail request', { status: response.status });
        throw unconfirmed();
    }
    const receipt = await response.json().catch(() => null) as { id?: unknown } | null;
    if (typeof receipt?.id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(receipt.id)) {
        console.error('Resend returned no valid mail receipt', { status: response.status });
        throw unconfirmed();
    }
    console.info('Resend accepted email ' + receipt.id);
}
export async function codeHash(user: string, id: string, code: string) {
    if (!deletionReady())
        throw new HttpError(503, 'Email confirmation for deletion is not connected yet. Your account is unchanged.');
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(mailConfig().DELETE_CODE_SECRET!), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(JSON.stringify([user, id, code]))))).map(v => v.toString(16).padStart(2, '0')).join('');
}
