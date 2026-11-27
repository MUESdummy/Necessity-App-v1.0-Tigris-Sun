import { identity, json, failure } from '@/lib/server/http';
import { recordsFor } from '@/lib/server/records';
import { exportRecord } from '@/lib/core/predictions';
export async function GET(request: Request) {
    try {
        const user = await identity();
        const records = await recordsFor(user.userId, new URL(request.url).searchParams);
        return json({ exportedAt: new Date().toISOString(), timezone: 'Asia/Riyadh', method: 'Each record preserves its declared accuracyMetric; scores are not probability calibration.', records: records.map(exportRecord) });
    }
    catch (e) {
        return failure(e);
    }
}
