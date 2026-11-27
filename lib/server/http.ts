import { getChatGPTUser } from '@/app/chatgpt-auth';
import { db } from './db';
export class HttpError extends Error {
    constructor(public status: number, message: string) { super(message); }
}
export async function identity() {
    const user = await getChatGPTUser();
    if (!user)
        throw new HttpError(401, 'Sign in with your verified email account to use the demo.');
    return user;
}
export function json(data: unknown, status = 200) {
    return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' } });
}
export function failure(error: unknown) {
    if (error instanceof HttpError)
        return json({ error: error.message }, error.status);
    console.error('Request failed', error instanceof Error ? error.name : 'Unknown');
    return json({ error: 'This service is temporarily unavailable. Please retry. A failed forecast does not use your copper.' }, 503);
}
export async function body(request: Request) {
    const origin = request.headers.get('origin');
    if (!origin || origin !== new URL(request.url).origin)
        throw new HttpError(403, 'Request origin was rejected.');
    if (!request.headers.get('content-type')?.startsWith('application/json'))
        throw new HttpError(415, 'JSON is required.');
    const reader = request.body?.getReader();
    if (!reader)
        throw new HttpError(400, 'A request body is required.');
    let length = 0;
    const chunks: Uint8Array[] = [];
    for (;;) {
        const { done, value } = await reader.read();
        if (done)
            break;
        length += value.byteLength;
        if (length > 8192) {
            await reader.cancel();
            throw new HttpError(413, 'Request is too large.');
        }
        chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
    }
    try {
        const value = JSON.parse(new TextDecoder().decode(bytes));
        if (!value || typeof value !== 'object' || Array.isArray(value))
            throw new Error();
        return value;
    }
    catch {
        throw new HttpError(400, 'Invalid JSON.');
    }
}
export async function rateLimit(userId: string) {
    const now = Date.now();
    const row = await db().prepare('INSERT INTO request_limits (key,until) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET until=excluded.until WHERE request_limits.until <= ? RETURNING key').bind('research:' + userId, now + 5000, now).first();
    if (!row)
        throw new HttpError(429, 'Please wait a few seconds before submitting another question.');
}
