import { env } from 'cloudflare:workers';
import { env as processEnv } from 'node:process';

type EmailSetting = 'RESEND_API_KEY' | 'MAIL_FROM' | 'EMAIL_PRIVACY_KEY';

export function emailSetting(name: EmailSetting): string | undefined {
    const value = (env as Partial<Record<EmailSetting, unknown>>)[name];
    if (typeof value === 'string' && value.length > 0) return value;
    return processEnv[name] || undefined;
}

let lastMissingState: string | undefined;

// Report only availability to the site operator. Never log credentials or addresses.
export function reportMissingEmailSettings() {
    const providerKey = !!emailSetting('RESEND_API_KEY');
    const sender = !!emailSetting('MAIL_FROM');
    const privacyKeyValid = /^[0-9a-f]{64}$/i.test(emailSetting('EMAIL_PRIVACY_KEY') ?? '');
    const state = JSON.stringify({ providerKey, sender, privacyKeyValid });
    if (state !== lastMissingState) console.warn('Necessity email configuration ' + state);
    lastMissingState = state;
}
