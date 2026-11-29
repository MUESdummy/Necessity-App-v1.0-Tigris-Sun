import { env } from 'cloudflare:workers';
import { db } from './db';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const toHex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex: string) => Uint8Array.from(hex.match(/../g) || [], pair => parseInt(pair, 16));

function keyMaterial() {
    return (env as unknown as { EMAIL_PRIVACY_KEY?: string }).EMAIL_PRIVACY_KEY;
}
export function emailPrivacyReady() {
    return /^[0-9a-f]{64}$/i.test(keyMaterial() ?? '');
}
async function deriveKeys(material: string) {
    const root = await crypto.subtle.importKey('raw', fromHex(material), 'HKDF', false, ['deriveKey']);
    const parameters = (purpose: string) => ({
        name: 'HKDF', hash: 'SHA-256', salt: encoder.encode('eNecessity email v1'), info: encoder.encode(purpose),
    });
    const [lookup, cipher] = await Promise.all([
        crypto.subtle.deriveKey(parameters('lookup'), root, {name:'HMAC', hash:'SHA-256', length:256}, false, ['sign']),
        crypto.subtle.deriveKey(parameters('contact'), root, {name:'AES-GCM', length:256}, false, ['encrypt', 'decrypt']),
    ]);
    // Persist a key verifier so a misconfigured replacement key cannot create a second wallet.
    const verifier = toHex(new Uint8Array(await crypto.subtle.sign('HMAC', lookup, encoder.encode('key check'))));
    const d = db();
    let stored = await d.prepare("SELECT verifier FROM email_privacy_keys WHERE name='v1'").first<{verifier:string}>();
    if (!stored) {
        await d.prepare("INSERT OR IGNORE INTO email_privacy_keys(name,verifier) VALUES('v1',?)").bind(verifier).run();
        stored = await d.prepare("SELECT verifier FROM email_privacy_keys WHERE name='v1'").first<{verifier:string}>();
    }
    if (stored?.verifier !== verifier) throw new Error('Email privacy key does not match');
    return { lookup, cipher };
}
let cached: { material: string; database: D1Database; keys: ReturnType<typeof deriveKeys> } | undefined;
function keys() {
    const material = keyMaterial(), database = db();
    if (!material || !emailPrivacyReady()) throw new Error('Email privacy key unavailable');
    if (!cached || cached.material !== material || cached.database !== database) {
        const promise = deriveKeys(material);
        cached = { material, database, keys: promise };
        promise.catch(() => { if (cached?.keys === promise) cached = undefined; });
    }
    return cached.keys;
}
export async function emailOwnerKey(email: string) {
    const { lookup } = await keys();
    return 'mail-v1:' + toHex(new Uint8Array(await crypto.subtle.sign('HMAC', lookup, encoder.encode('address/' + email))));
}
const context = (userId:string) => encoder.encode('eNecessity/contact/v1/' + userId);
export async function encryptEmail(email: string, userId: string) {
    const { cipher } = await keys(), iv = crypto.getRandomValues(new Uint8Array(12));
    const sealed = await crypto.subtle.encrypt({name:'AES-GCM', iv, additionalData:context(userId)}, cipher, encoder.encode(email));
    return 'v1.' + toHex(iv) + '.' + toHex(new Uint8Array(sealed));
}
export async function decryptEmail(envelope: string, userId: string) {
    const match = /^v1\.([0-9a-f]{24})\.((?:[0-9a-f]{2}){17,1100})$/.exec(envelope);
    if (!match) throw new Error('Invalid email ciphertext');
    const { cipher } = await keys();
    const clear = await crypto.subtle.decrypt({name:'AES-GCM', iv:fromHex(match[1]), additionalData:context(userId)}, cipher, fromHex(match[2]));
    return decoder.decode(clear);
}
