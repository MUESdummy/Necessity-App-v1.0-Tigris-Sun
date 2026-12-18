// Offline scoring only. The operator supplies an independently pinned file digest and
// raw exchange responses. These integrity checks cannot authenticate the collector.
// node scripts/ent-v2/score-forward.mjs FREEZE.json PINNED_SHA256 OUTCOMES.json
// Start with {"observations":[]}. Due rows return the canonical GET URLs. Preserve
// each exact UTF-8 response as raw in an observation, with sourceSha256, sourceUrl,
// retrievedAt (UTC ISO), symbol, currency, venue, target and numeric close.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {readClosingPrice} from '../../lib/core/forecast-outcome.ts';
import {isListedMarket, listing, listingCurrency, VERIFIED_MARKETS} from '../../lib/core/forecast-markets.ts';
import {listingMaturity, listingSession} from '../../lib/core/listing-sessions.ts';
import {DAY} from '../../lib/core/trial.ts';

const methods = ['noChange','standard','ratio','hinge','ent','placebo','dynamics','analog'];
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const hash = s => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
const positive = x => Number.isFinite(x) && x > 0;
const check = (ok, detail) => { if (!ok) throw new Error(detail); };
const isoDay = ms => new Date(ms).toISOString().slice(0,10);
function day(s) {
    const ms = Date.parse(s);
    check(Number.isSafeInteger(ms) && s === isoDay(ms), 'Expected a valid UTC date');
    return ms;
}
function validateForecast(f, now) {
    const {symbol, venue, unit, currency, panelHash, prices} = f;
    const listed = isListedMarket(symbol);
    check(listed || VERIFIED_MARKETS.has(symbol), 'Unknown product');
    check(currency === listingCurrency(symbol) && hash(panelHash), 'Invalid currency or panel fingerprint');
    check(listed ? venue === 'Yahoo Finance' && unit === 'trading sessions'
        : ['Kraken','Coinbase Exchange'].includes(venue) && unit === 'calendar days', 'Invalid venue or unit');
    const start = day(f.asOf);
    check(start <= now && (!listed || listingSession(listing(symbol).calendar, start - DAY)), 'Invalid reference session');
    const expected = listed ? listingMaturity(symbol, start, 15) : start + 15 * DAY;
    check(day(f.target) === expected, 'Invalid target cutoff');
    check(prices && Object.keys(prices).length === methods.length && methods.every(k => positive(prices[k])),
        'Invalid frozen prices');
}

// Keep the production daily bucket, share split, venue and live-candle exclusions.
// Every callback is local. No fetch, session, account or production action exists here.
async function requests(f, now) {
    const urls = [];
    await readClosingPrice(f.symbol, f.venue, day(f.target), now,
        async url => { urls.push(url); throw new Error('List only'); }, 15);
    return [...new Set(urls)];
}
async function verifyClose(f, row, now) {
    const target = day(f.target);
    check(now >= target, 'Observation supplied before maturity');
    check(row.target === f.target && row.currency === f.currency && row.venue === f.venue,
        'Observation contract mismatch');
    const retrieved = Date.parse(row.retrievedAt);
    check(Number.isSafeInteger(retrieved) && typeof row.retrievedAt === 'string' &&
        [new Date(retrieved).toISOString(),new Date(retrieved).toISOString().replace('.000Z','Z')].includes(row.retrievedAt)
        && retrieved >= target && retrieved <= now, 'Invalid observation timestamp');
    check(positive(row.close) && typeof row.raw === 'string' && typeof row.sourceUrl === 'string'
        && hash(row.sourceSha256) && digest(row.raw) === row.sourceSha256, 'Invalid observation or raw response digest');
    const payload = JSON.parse(row.raw);
    let requested = retrieved;
    if (isListedMarket(f.symbol)) {
        // Chart URLs end at the original request time, potentially before retrieval.
        requested = Number(new URL(row.sourceUrl).searchParams.get('period2')) * 1000;
        check(Number.isSafeInteger(requested) && requested >= target && requested <= Math.ceil(retrieved/1000)*1000,
            'Invalid chart request time');
        const series = payload?.chart?.result?.[0];
        const calendar = new Intl.DateTimeFormat('sv-SE', {timeZone:listing(f.symbol).zone});
        check(Array.isArray(series?.timestamp) && series.timestamp.filter(t =>
            calendar.format(t * 1000) === isoDay(target - DAY)).length === 1, 'Non-unique target session');
    }
    const read = await readClosingPrice(f.symbol, f.venue, target, requested, async url => {
        check(url === row.sourceUrl, 'Unrecognized request');
        return payload;
    }, 15);
    check(read.status === 'observed' && read.sourceUrl === row.sourceUrl && read.close === row.close,
        'Source does not verify this exact product, window and close');
}

// The timestamp parameter is only for deterministic tests. The CLI always uses wall time.
export async function scoreForward(bytes, pin, input, now = Date.now()) {
    check(hash(pin) && digest(bytes) === pin, 'Frozen file digest differs from external pin');
    const freeze = JSON.parse(bytes);
    check(Number.isSafeInteger(now) && freeze.protocol === 'ent-v2-shadow-1' && Array.isArray(freeze.forecasts)
        && freeze.forecasts.length > 0 && Array.isArray(input?.observations), 'Invalid scoring batch');
    const forecasts = new Map();
    for (const f of freeze.forecasts) {
        validateForecast(f,now);
        check(!forecasts.has(f.symbol), 'Duplicate frozen instrument');
        forecasts.set(f.symbol,f);
    }
    const observed = new Map(), bodies = new Set();
    for (const row of input.observations) {
        const f = forecasts.get(row.symbol);
        check(f && !observed.has(row.symbol) && !bodies.has(row.sourceSha256), 'Unmatched or duplicate observation');
        await verifyClose(f,row,now);
        observed.set(f.symbol,row);
        bodies.add(row.sourceSha256);
    }
    const results = [], pending = [];
    for (const f of forecasts.values()) {
        const {symbol, venue, currency, target} = f;
        const row = observed.get(symbol);
        if (!row) {
            const due = now >= day(target);
            pending.push({symbol, venue, currency, target, due, sourceUrls:due ? await requests(f,now) : []});
            continue;
        }
        const errorPercent = Object.fromEntries(methods.map(key => {
            const error = Math.abs(f.prices[key] - row.close) / row.close * 100;
            check(Number.isFinite(error), 'Invalid absolute percentage error');
            return [key,error];
        }));
        const {close,sourceSha256,sourceUrl,retrievedAt} = row;
        results.push({symbol, venue, currency, target, close, sourceSha256, sourceUrl, retrievedAt, errorPercent});
    }
    const report = {freezeSha256:pin, complete:pending.length === 0, results, pending};
    if (report.complete) {
        report.mapePercent = Object.fromEntries(methods.map(k => {
            const mean = results.reduce((a,r) => a + r.errorPercent[k] / results.length,0);
            check(Number.isFinite(mean), 'Unrepresentable average error');
            return [k,mean];
        }));
    }
    return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const [freeze, pin, outcomes] = process.argv.slice(2);
    check(process.argv.length === 5, 'Expected FREEZE.json PINNED_SHA256 OUTCOMES.json');
    console.log(JSON.stringify(await scoreForward(readFileSync(freeze),pin,JSON.parse(readFileSync(outcomes))),null,2));
}
