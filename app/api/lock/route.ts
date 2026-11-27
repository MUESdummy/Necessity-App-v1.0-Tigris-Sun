import { identity, body, json, failure } from '@/lib/server/http';
export async function POST(request: Request) { try {
    await identity();
    await body(request);
    return json({ error: 'Locking is unavailable until evidence, model validation and immutable settlement terms are approved. No tokens were deducted.' }, 409);
}
catch (e) {
    return failure(e);
} }
