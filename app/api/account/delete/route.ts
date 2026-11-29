import { getEmailUser } from '@/app/email-auth';
import { body, failure, HttpError, identity, json } from '@/lib/server/http';
import { db } from '@/lib/server/db';
import { mailReady, sendMail } from '@/lib/server/mail';
import { accountEmail, digest, emailOwnerKey, legacyEmailOwnerKey, randomSecret,
    SESSION_COOKIE, VIEW_COOKIE, CHALLENGE_COOKIE, setSecretCookie } from '@/lib/server/email-session';

const lifetime = 10 * 60_000;
const invalidLink = () => new HttpError(400, 'This deletion link is invalid, has expired or has already been used. Request a new link in Settings.');

async function requestLink(request: Request, understood: unknown) {
    const user = await identity();
    if (understood !== true) throw new HttpError(400, 'Confirm that you want a deletion email.');
    if (!mailReady()) throw new HttpError(503, 'Deletion email is temporarily unavailable. Your account is still active. Please try again later.');
    const database = db(), now = Date.now(), reservation = 'delete-email:' + user.userId, until = now + 60_000;
    const exists = await database.prepare('SELECT 1 FROM accounts WHERE user_id=?').bind(user.userId).first();
    if (!exists) throw new HttpError(404, 'This account has already been closed.');
    const acquired = await database.prepare(`INSERT INTO request_limits(key,until)
        SELECT ?,? WHERE EXISTS(SELECT 1 FROM accounts WHERE user_id=?)
        ON CONFLICT(key) DO UPDATE SET until=excluded.until WHERE request_limits.until<=? RETURNING key`)
        .bind(reservation, until, user.userId, now).first();
    if (!acquired) throw new HttpError(429, 'Please wait a minute before requesting another deletion email.');

    try {
        const token = randomSecret(), hash = await digest('account-deletion/' + token);
        const link = new URL('/delete-account', request.url);
        link.hash = 'confirm=' + token;
        await sendMail(user.email, 'Confirm deletion of your Necessity wallet',
            'You requested deletion of your Necessity account. Open the link to review the account and decide whether to delete it.\n\n' +
            link.href + '\n\nThe link expires in ten minutes. Confirming on the page permanently removes your private predictions and remaining copper. If you want to keep your account, ignore this email.',
            crypto.randomUUID(), { actionLabel: 'Review account deletion', actionUrl: link.href });
        // Keep a previously accepted link usable until the provider accepts its replacement.
        const sentAt = Date.now();
        const activated = await database.prepare(`INSERT INTO deletion_challenges(user_id,challenge_id,code_hash,expires_at,attempts,sent_at)
            SELECT ?,'link-v1',?,?,0,? WHERE EXISTS(SELECT 1 FROM request_limits WHERE key=? AND until=? AND until>?)
            AND EXISTS(SELECT 1 FROM accounts WHERE user_id=?)
            ON CONFLICT(user_id) DO UPDATE SET challenge_id=excluded.challenge_id,code_hash=excluded.code_hash,
                expires_at=excluded.expires_at,attempts=0,sent_at=excluded.sent_at`)
            .bind(user.userId, hash, sentAt + lifetime, sentAt, reservation, until, sentAt, user.userId).run();
        if (!activated.meta.changes) throw new HttpError(409, 'This deletion request is no longer active. Check your account in Settings.');
        return json({ sent: true, expiresInSeconds: lifetime / 1000 });
    } catch (error) {
        await database.prepare('DELETE FROM request_limits WHERE key=? AND until=?').bind(reservation, until).run();
        throw error;
    }
}

async function readLink(token: unknown) {
    if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) throw invalidLink();
    const hash = await digest('account-deletion/' + token);
    const row = await db().prepare(`SELECT user_id FROM deletion_challenges
        WHERE challenge_id='link-v1' AND code_hash=? AND expires_at>?`).bind(hash, Date.now()).first<{ user_id: string }>();
    if (!row) throw invalidLink();
    const [email, signedIn] = await Promise.all([accountEmail(row.user_id), getEmailUser()]);
    if (!email) throw invalidLink();
    if (signedIn && signedIn.userId !== row.user_id)
        throw new HttpError(409, 'A different account is signed in here. To delete the account that received this email, open its link in a private window or sign out first.');
    return { userId: row.user_id, email, hash, signedIn };
}

export async function POST(request: Request) {
    try {
        const input = await body(request);
        if (input.action !== 'confirm-link' && input.action !== 'inspect-link') {
            if (input.action === 'request') return await requestLink(request, input.understood);
            await identity();
            throw new HttpError(400, 'Request a new deletion email in Settings.');
        }
        const link = await readLink(input.token);
        if (input.action === 'inspect-link') return json({ email: link.email });
        if (input.understood !== true) throw new HttpError(400, 'Confirm permanent deletion of this account.');
        const { userId, email, hash } = link, database = db();
        const [addressKey, legacyKey] = await Promise.all([emailOwnerKey(email), legacyEmailOwnerKey(email)]);
        const now = Date.now(), args = [userId, hash, now];
        const valid = "EXISTS (SELECT 1 FROM deletion_challenges WHERE user_id=? AND challenge_id='link-v1' AND code_hash=? AND expires_at>?)";
        // D1 batches are transactional. The final account delete cascades to its challenge, consuming the link.
        const result = await database.batch([
            database.prepare(`INSERT OR IGNORE INTO closed_accounts (user_id,closed_at) SELECT ?,? WHERE ${valid}`).bind(userId, now, ...args),
            database.prepare(`INSERT OR IGNORE INTO closed_accounts (user_id,closed_at) SELECT ?,? WHERE ${valid}`).bind(addressKey, now, ...args),
            database.prepare(`DELETE FROM email_challenges WHERE address_key IN (?,?,?) AND ${valid}`).bind(addressKey, legacyKey, 'sending/' + addressKey, ...args),
            database.prepare(`DELETE FROM demo_previews WHERE user_id=? AND ${valid}`).bind(userId, ...args),
            database.prepare(`DELETE FROM email_sessions WHERE user_id=? AND ${valid}`).bind(userId, ...args),
            database.prepare(`DELETE FROM research WHERE user_id=? AND ${valid}`).bind(userId, ...args),
            database.prepare(`DELETE FROM audits WHERE user_id=? AND ${valid}`).bind(userId, ...args),
            database.prepare(`DELETE FROM request_limits WHERE key IN (?,?,?,?) AND ${valid}`).bind('research:' + userId, 'research:demo:' + userId, 'forecast-email:' + userId, 'delete-email:' + userId, ...args),
            database.prepare(`DELETE FROM accounts WHERE user_id=? AND ${valid}`).bind(userId, ...args),
        ]);
        if (!result[result.length - 1].meta.changes) throw invalidLink();
        const response = json({ deleted: true });
        if (link.signedIn) {
            for (const name of [VIEW_COOKIE, SESSION_COOKIE, CHALLENGE_COOKIE]) setSecretCookie(response, name, '', 0);
        }
        return response;
    } catch (error) { return failure(error); }
}
