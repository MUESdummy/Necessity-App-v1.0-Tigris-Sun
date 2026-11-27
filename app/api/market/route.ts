import { json, failure } from '@/lib/server/http';
import { marketQuotes } from '@/lib/server/feeds';
export async function GET() { try {
    return json({ quotes: await marketQuotes(), checkedAt: new Date().toISOString(), cadenceSeconds: 30, backgroundMonitoring: false });
}
catch (e) {
    return failure(e);
} }
