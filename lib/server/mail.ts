import { HttpError } from './http';
import { brandedMail, type MailAction } from './mail-template';
import { emailSetting } from './email-settings';
function mailConfig() {
    return {
        RESEND_API_KEY: emailSetting('RESEND_API_KEY'),
        MAIL_FROM: emailSetting('MAIL_FROM'),
    };
}
export function mailReady() { const e = mailConfig(); return !!(e.RESEND_API_KEY && e.MAIL_FROM); }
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
            redirect: 'manual',
            headers: { Authorization: `Bearer ${e.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': key },
            body: JSON.stringify(message),
            signal: AbortSignal.timeout(10000),
        });
    } catch {
        console.error('Resend mail request did not complete');
        throw unconfirmed();
    }
    // workerd supports manual redirect handling. A mail POST, including its address and
    // authorization, must stay on the configured provider endpoint.
    if (response.status >= 300 && response.status < 400) {
        console.error('Resend returned an unexpected redirect', { status: response.status });
        throw unconfirmed();
    }
    if (!response.ok) {
        console.error('Resend rejected a mail request', { status: response.status });
        const error=unconfirmed();
        // A connection loss, timeout, 5xx or idempotency conflict can follow acceptance.
        // Only an explicit rejection can release a newly claimed account delivery slot.
        if ([400,401,403,404,405,413,415,422,429].includes(response.status)) {
            const value=response.headers.get('retry-after');
            const seconds=value && /^\d+$/.test(value)?Number(value):null;
            const waitMs=seconds!==null?seconds*1000:value?Date.parse(value)-Date.now():0;
            throw Object.assign(error,{definitelyRejected:true,retryAfterMs:Number.isFinite(waitMs)?Math.max(0,waitMs):0});
        }
        throw error;
    }
    const receipt = await response.json().catch(() => null) as { id?: unknown } | null;
    if (typeof receipt?.id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(receipt.id)) {
        console.error('Resend returned no valid mail receipt', { status: response.status });
        throw unconfirmed();
    }
    // A valid provider receipt confirms handoff. The outbox owns the delivery status.
}
