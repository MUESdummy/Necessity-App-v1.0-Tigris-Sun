import { identity, body, json, failure, HttpError } from '@/lib/server/http';
import { db } from '@/lib/server/db';
import { pinReady, hashPin, verifyPin } from '@/lib/server/pin';
export async function GET() { try {
    const user = await identity();
    const pin = await db().prepare('SELECT user_id FROM transaction_pins WHERE user_id=?').bind(user.userId).first();
    return json({ available: pinReady(), configured: !!pin });
}
catch (e) {
    return failure(e);
} }
export async function POST(request: Request) {
    try {
        const user = await identity(), v = await body(request);
        if (!pinReady())
            throw new HttpError(503, 'Transaction PIN security is not connected yet.');
        if (typeof v.pin !== 'string' || !/^\d{4}$/.test(v.pin) || v.pin !== v.confirm)
            throw new HttpError(400, 'Enter the same four-digit PIN twice.');
        if (!await db().prepare('SELECT user_id FROM accounts WHERE user_id=?').bind(user.userId).first())
            throw new HttpError(409, 'Sign up first.');
        const existing = await db().prepare('SELECT hash FROM transaction_pins WHERE user_id=?').bind(user.userId).first<{
            hash: string;
        }>();
        if (existing)
            await verifyPin(user.userId, typeof v.current === 'string' ? v.current : '');
        const salt = crypto.randomUUID(), hash = await hashPin(user.userId, v.pin, salt);
        const result = existing ? await db().prepare('UPDATE transaction_pins SET salt=?,hash=?,updated_at=? WHERE user_id=? AND hash=?').bind(salt, hash, Date.now(), user.userId, existing.hash).run() : await db().prepare('INSERT OR IGNORE INTO transaction_pins (user_id,salt,hash,attempts,blocked_until,updated_at) VALUES (?,?,?,0,0,?)').bind(user.userId, salt, hash, Date.now()).run();
        if (!result.meta.changes)
            throw new HttpError(409, 'PIN changed in another request. Try again.');
        return json({ saved: true });
    }
    catch (e) {
        return failure(e);
    }
}
