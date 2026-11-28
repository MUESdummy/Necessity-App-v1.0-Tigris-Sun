import { identity, json, failure } from '@/lib/server/http';
import { walletBalance } from '@/lib/server/demo-wallet';
import { db } from '@/lib/server/db';
import { POLICY } from '@/lib/core/economy';
export async function GET() {
    try {
        const user = await identity();
        // trial_copper is the retired trial counter kept for older clients.
        const account = await db().prepare('SELECT trial_copper,accepted_version,created_at FROM accounts WHERE user_id=?').bind(user.userId).first();
        const closed=!!await db().prepare('SELECT user_id FROM closed_accounts WHERE user_id=?').bind(user.userId).first();
        return json({ signedIn: true, closed, account, demoBalance: await walletBalance(user), emailVerified: true, policy: POLICY, productionBalance: { copper: 0, silver: 0, gold: 0 }, verification: 'not_verified' });
    }
    catch (e) {
        return failure(e);
    }
}
export async function POST() {
    return json({ error: 'This earlier demo is read-only. Open Predict and use the signed-in Copper demo.' }, 410);
}
