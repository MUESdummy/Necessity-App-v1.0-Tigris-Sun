import { identity, json, failure } from '@/lib/server/http';
import { workerStatus } from '@/lib/server/demo-worker-status';
import { mailReady, deletionReady } from '@/lib/server/mail';
export async function GET() {
    try {
        const user = await identity();
        return json({ email: user.email, emailDeliveryConnected: mailReady(), deletionConnected: deletionReady(), maintenance: await workerStatus(), mfa: 'identity_provider_managed' });
    }
    catch (e) {
        return failure(e);
    }
}
export async function POST() {
    return json({ error:'Choose your interests for each visit. This demo only saves your wallet and its receipts.' },410);
}
