import { isMarket, isListedMarket } from '@/lib/core/forecast-markets';
import { readClosingPrice } from '@/lib/core/forecast-outcome';
import { DAY } from '@/lib/core/trial';
import { json } from '@/lib/server/http';
import { getJSON } from '@/lib/server/ent-data';

export async function GET(request: Request) {
    const query = new URL(request.url).searchParams;
    const symbol = query.get('instrument'), venue = query.get('venue'), target = query.get('closesAt');
    const closesAt = Number(target);
    if (!isMarket(symbol) || (venue !== 'Kraken' && venue !== 'Coinbase Exchange' && venue !== 'Yahoo Finance') || isListedMarket(symbol)!==(venue==='Yahoo Finance') ||
        !target || !/^\d{13}$/.test(target) || closesAt % DAY !== 0 || closesAt > Date.now() + (isListedMarket(symbol)?30:13) * DAY)
        return json({error:'Choose a known market, original exchange and UTC daily close.'}, 400);
    return json(await readClosingPrice(symbol, venue, closesAt, Date.now(), getJSON));
}
