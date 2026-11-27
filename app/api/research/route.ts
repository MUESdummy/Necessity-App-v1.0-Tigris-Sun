import { recordsFor } from '@/lib/server/records';
import { identity, json, failure } from '@/lib/server/http';
export async function GET() {
    try {
        const user = await identity();
        return json({ research: await recordsFor(user.userId) });
    }
    catch (e) {
        return failure(e);
    }
}
export async function POST() {
    return json({ error: 'This earlier demo is read-only. Open Predict and use the signed-in Copper demo.' }, 410);
}
