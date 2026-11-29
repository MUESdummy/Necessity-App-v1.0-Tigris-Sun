import { identity, body, json, failure, HttpError } from '@/lib/server/http';
import { db } from '@/lib/server/db';
import { sendMail, codeHash, deletionReady } from '@/lib/server/mail';
import { emailOwnerKey, legacyEmailOwnerKey, normalizedEmail, VIEW_COOKIE, SESSION_COOKIE, CHALLENGE_COOKIE, setSecretCookie } from '@/lib/server/email-session';

async function sessionHash(userId: string, id: string, token: string) {
    const bytes = new TextEncoder().encode(JSON.stringify(['delete-wallet', userId, id, token]));
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function POST(request: Request) {
    try {
        const user = await identity(), input = await body(request), database = db(), now = Date.now();
        if (input.understood !== true)
            throw new HttpError(400, 'Confirm that deleting your private receipts and demo balance is permanent.');
        if (!await database.prepare('SELECT user_id FROM accounts WHERE user_id=?').bind(user.userId).first())
            throw new HttpError(404, 'No Necessity wallet exists for this sign-in.');

        if (input.action === 'request') {
            const mail = deletionReady(), id = (mail ? 'mail-' : 'session-') + crypto.randomUUID();
            let token: string, hash: string;
            if (mail) {
                let n: number;
                do { n = crypto.getRandomValues(new Uint32Array(1))[0]; } while (n >= 4294000000);
                token = String(n % 1000000).padStart(6, '0');
                hash = await codeHash(user.userId, id, token);
            } else {
                token = crypto.randomUUID() + crypto.randomUUID();
                hash = await sessionHash(user.userId, id, token);
            }
            const expires = mail ? 600000 : 300000;
            const acquired = await database.prepare('INSERT INTO deletion_challenges (user_id,challenge_id,code_hash,expires_at,attempts,sent_at) VALUES (?,?,?,?,0,?) ON CONFLICT(user_id) DO UPDATE SET challenge_id=excluded.challenge_id,code_hash=excluded.code_hash,expires_at=excluded.expires_at,attempts=0,sent_at=excluded.sent_at WHERE deletion_challenges.sent_at<=? RETURNING challenge_id').bind(user.userId, id, hash, now+expires, now, now-(mail?60000:3000)).first();
            if (!acquired) throw new HttpError(429, mail ? 'Wait one minute before requesting another code.' : 'Wait a few seconds before starting again.');
            if (!mail) return json({ mode:'session', challenge:token, expiresInSeconds:expires/1000 });
            await sendMail(user.email, 'Confirm deletion of your Necessity wallet', 'Your deletion code is '+token+'. It expires in 10 minutes. Entering this code in Necessity deletes your private receipts and remaining demo copper. If you did not request this, do not enter the code.', id);
            return json({ mode:'email', sent:true, expiresInSeconds:expires/1000 });
        }
        if (input.action !== 'confirm') throw new HttpError(400, 'Choose a supported deletion action.');
        const c = await database.prepare('UPDATE deletion_challenges SET attempts=attempts+1 WHERE user_id=? AND attempts<5 AND expires_at>? RETURNING challenge_id,code_hash').bind(user.userId, now).first<{ challenge_id:string; code_hash:string }>();
        if (!c) throw new HttpError(400, 'Confirmation expired or attempts exhausted. Start again.');
        let hash: string;
        if (c.challenge_id.startsWith('session-')) {
            if (typeof input.challenge !== 'string' || input.challenge.length !== 72 || input.phrase !== 'DELETE' ||
                typeof input.email !== 'string' || input.email.trim().normalize('NFC').toLowerCase() !== user.email.trim().normalize('NFC').toLowerCase())
                throw new HttpError(400, 'Type your verified email and DELETE, then confirm again.');
            hash = await sessionHash(user.userId, c.challenge_id, input.challenge);
        } else {
            if (typeof input.code !== 'string' || !/^\d{6}$/.test(input.code))
                throw new HttpError(400, 'Enter the six-digit code from your email.');
            hash = await codeHash(user.userId,c.challenge_id,input.code);
        }
        if (hash !== c.code_hash) throw new HttpError(400, 'The confirmation did not match. Start again if it has expired.');

        const predicate = 'EXISTS (SELECT 1 FROM deletion_challenges WHERE user_id=? AND challenge_id=? AND code_hash=? AND expires_at>?)';
        const email = normalizedEmail(user.email)!;
        const [addressKey, legacyKey] = await Promise.all([emailOwnerKey(email), legacyEmailOwnerKey(email)]);
        const args = [user.userId, c.challenge_id, hash, Date.now()];
        const result = await database.batch([
            database.prepare(`INSERT OR IGNORE INTO closed_accounts (user_id,closed_at) SELECT ?,? WHERE ${predicate}`).bind(user.userId, now, ...args),
            database.prepare(`INSERT OR IGNORE INTO closed_accounts (user_id,closed_at) SELECT ?,? WHERE ${predicate}`).bind(addressKey, now, ...args),
            database.prepare(`DELETE FROM email_challenges WHERE address_key IN (?,?,?) AND ${predicate}`).bind(addressKey, legacyKey, 'sending/'+addressKey, ...args),
            database.prepare(`DELETE FROM demo_previews WHERE user_id=? AND ${predicate}`).bind(user.userId,...args),
            database.prepare(`DELETE FROM email_sessions WHERE user_id=? AND ${predicate}`).bind(user.userId,...args),
            database.prepare(`DELETE FROM research WHERE user_id=? AND ${predicate}`).bind(user.userId, ...args),
            database.prepare(`DELETE FROM audits WHERE user_id=? AND ${predicate}`).bind(user.userId, ...args),
            database.prepare(`DELETE FROM request_limits WHERE key IN (?,?,?) AND ${predicate}`).bind('research:'+user.userId, 'research:demo:'+user.userId, 'forecast-email:'+user.userId, ...args),
            database.prepare(`DELETE FROM accounts WHERE user_id=? AND ${predicate}`).bind(user.userId, ...args),
        ]);
        if (!result[result.length-1].meta.changes) throw new HttpError(409, 'The confirmation expired or was already used.');
        const response=json({deleted:true});
        for(const name of [VIEW_COOKIE,SESSION_COOKIE,CHALLENGE_COOKIE])setSecretCookie(response,name,'',0);
        return response;
    } catch (e) { return failure(e); }
}
