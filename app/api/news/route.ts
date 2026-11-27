import { identity, json, failure, HttpError } from '@/lib/server/http';
import { newsDiscovery } from '@/lib/server/feeds';
import { INSTRUMENTS, type Instrument } from '@/lib/core/research';
export async function GET(request: Request) { try {
    await identity();
    const key = new URL(request.url).searchParams.get('instrument') || 'BTC';
    if (!Object.hasOwn(INSTRUMENTS, key))
        throw new HttpError(400, 'Unknown instrument.');
    return json(await newsDiscovery(key as Instrument));
}
catch (e) {
    return failure(e);
} }
