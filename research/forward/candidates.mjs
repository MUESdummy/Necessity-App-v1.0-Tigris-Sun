// Offline, public-data-only replays. No selection, promotion or confidence adjustment.
import {isDeepStrictEqual} from 'node:util';
import {ENT_MODEL, modelFromPanel} from '../../lib/core/ent-forecast.ts';
import {CROSS_MARKET_LENSES, entState, HORIZON, mean, MIN_DOMAINS} from '../../lib/core/forecast-evidence.ts';
import {isMarket, isListedMarket, listing} from '../../lib/core/forecast-markets.ts';
import {listingMaturity, listingReference, listingSession, shiftListingSession} from '../../lib/core/listing-sessions.ts';
import {withinTwelvePercent} from '../../lib/core/forecast-outcome.ts';
import {DAY} from '../../lib/core/trial.ts';

// Passing the default seed explicitly skips the overlapping diagnostic on research variants.
const seed = 0x4e454e54;
const controls = ['ent', 'standard', 'noChange'];
// Frozen order matters for the seeded family draws. A shorter combination is a different experiment.
const protocol = new Map([
    ['treasury-pressure', ['fiscal', 3, 7, false]],
    ['thermal-pressure', ['climate', 10, 3, false]],
    ['rain-pressure', ['climate', 10, 3, false]],
    ['epa-proposals', ['policy', 3, 3, false]],
    ['policy-funding-cascade', ['interaction', 3, 7, false]],
    ['seismic-control', ['geophysics', 3, 3, true]],
]);
const combinedIds = [...protocol].filter(([, spec]) => !spec[3]).map(([id]) => id);
const stamp = t => Number.isSafeInteger(t) && t > 0 && t <= 8.64e15;
const label = text => typeof text === 'string' && text.trim().length > 0;
const nonnegative = x => Number.isSafeInteger(x) && x >= 0;
const validScore = x => Number.isFinite(x) && Math.abs(x) <= 3;
const estimateOf = ({estimate, lower, upper}) => ({estimate, lower, upper});

function check(ok, message) {
    if (!ok) throw Error(message);
}

function verifyPanel({receipt, rows}) {
    const {instrument, days, model, issuedAt, referenceAt, referencePrice, maturesAt, sources} = receipt;
    check(isMarket(instrument) && days === HORIZON && model === ENT_MODEL, 'Unsupported market or protocol');
    const calendar = isListedMarket(instrument) ? listing(instrument).calendar : null;
    const anchor = Math.floor(issuedAt / DAY) * DAY;
    const target = at => calendar ? listingMaturity(instrument, at, days) : at + days * DAY;
    check(stamp(issuedAt) && referenceAt === (calendar ? listingReference(instrument, anchor) : anchor)
        && issuedAt < maturesAt && target(referenceAt) === maturesAt, 'Invalid issuance cutoff or maturity');
    check(Array.isArray(rows) && rows.length && rows.at(-1)[0] === referenceAt
        && rows.at(-1)[2] === referencePrice, 'Panel does not end on the reference close');
    check(Array.isArray(sources) && sources.length + 1 >= MIN_DOMAINS
        && new Set(sources.map(s => s.id)).size === sources.length
        && new Set(sources.map(s => s.domain)).size === sources.length
        && CROSS_MARKET_LENSES.every(l => sources.some(s => s.id === l.id)), 'Missing or duplicate core evidence');
    sources.forEach((s, j) => {
        const age = referenceAt - s.lag * DAY - s.latest;
        check(label(s.id) && label(s.domain) && label(s.family) && stamp(s.retrievedAt)
            && s.retrievedAt <= issuedAt && stamp(s.latest) && s.latest <= s.retrievedAt
            && nonnegative(s.lag) && nonnegative(s.maxDelay) && age >= 0 && age <= s.maxDelay * DAY
            && s.score === rows.at(-1)[7 + j], 'Inconsistent or stale core source');
    });
    rows.forEach((row, i) => {
        const [at, block, close, scale] = row;
        check(Array.isArray(row) && row.length === 7 + sources.length && row.every(Number.isFinite)
            && stamp(at) && at % DAY === 0 && nonnegative(block) && close > 0 && scale > 0
            && row.slice(4).every(validScore), 'Invalid compact row');
        if (calendar) check(listingSession(calendar, at - DAY), 'Invalid market session');
        if (i === 0) return;
        const [prior, oldBlock, oldClose] = rows[i - 1];
        const expected = calendar ? shiftListingSession(calendar, prior - DAY, 1) + DAY : prior + DAY;
        check(at > prior && block >= oldBlock && (calendar || block === oldBlock), 'Unordered market panel');
        if (block === oldBlock) {
            check(at === expected && Math.abs(Math.log(close / oldClose)) <= Math.log(5),
                'Gap or unit break inside a market block');
        } else check(at > expected, 'Unexplained block boundary');
    });
    return target;
}

function align(signal, {receipt, rows}) {
    const {points, capturedAt, maxAgeDays, family} = signal;
    const spec = protocol.get(signal.id);
    if (spec && !isDeepStrictEqual(spec, [family, signal.lagDays, maxAgeDays, signal.control]))
        return {reason:'signal-protocol-mismatch'};
    if (!stamp(capturedAt) || capturedAt > receipt.issuedAt) return {reason:'missing-or-late-capture'};
    if (!label(family) || family === 'spot' || !nonnegative(maxAgeDays) || !Array.isArray(points))
        return {reason:'invalid-signal-metadata'};
    let previous = 0;
    for (const p of points) {
        if (!Array.isArray(p) || p.length !== 2 || !stamp(p[0]) || !validScore(p[1]) || p[0] <= previous)
            return {reason:'invalid-or-unordered-point'};
        previous = p[0];
    }
    let j = -1;
    const values = [];
    // Modeled availability may exceed neither the row cutoff nor the snapshot capture.
    for (const [at] of rows) {
        const cutoff = Math.min(at, capturedAt);
        while (j + 1 < points.length && points[j + 1][0] <= cutoff) j++;
        if (j < 0) return {reason:'insufficient-history'};
        if (at - points[j][0] > maxAgeDays * DAY) return {reason:'stale-or-interrupted-history'};
        values.push(points[j][1]);
    }
    if (values.every(v => v === values[0])) return {reason:'constant-series'};
    return {id:signal.id, family, control:signal.control, values};
}

function replay({receipt, rows}, extras) {
    const used = [...receipt.sources, ...extras.map(({id, family}) => ({id, family}))];
    const families = used.map(s => s.family);
    const expanded = rows.map(([at, block, close, scale, trend, volume, stress, ...base], i) => {
        const scores = base.concat(extras.map(s => s.values[i]));
        return {at, block, close, scale, trend, stress, scores, x:[trend, volume, stress, ...scores],
            ...entState(trend, volume, stress, scores, families)};
    });
    const verifyRolling = !extras.length && Object.hasOwn(receipt.backtest, 'rollingOrigins');
    return modelFromPanel({rows:expanded, used, families, excluded:[]}, verifyRolling ? undefined : seed, receipt.days);
}

function validateReplay(base, panel, target) {
    const {receipt, rows} = panel;
    check(isDeepStrictEqual(estimateOf(base), estimateOf(receipt))
        && isDeepStrictEqual(base.comparison, receipt.comparison) && isDeepStrictEqual(base.state, receipt.state)
        && [...controls, 'cases', 'rollingOrigins'].every(k => isDeepStrictEqual(base.backtest[k], receipt.backtest[k])),
        'Core replay does not reproduce the frozen receipt');
    const prices = new Map(rows.map(([at, , close]) => [at, close]));
    const cases = base.backtest.cases;
    return cases.map((c, i) => {
        check(c.trainingThrough === c.at && target(c.at) === c.resolvesAt && c.resolvesAt <= receipt.referenceAt
            && c.actual === prices.get(c.resolvesAt) && c.reference === prices.get(c.at)
            && (!i || cases[i - 1].resolvesAt <= c.at), 'Invalid or overlapping evaluation window');
        return [c.at, c.resolvesAt];
    });
}

function losses(cases, key) {
    return cases.map(c => {
        const {estimate, lower, upper} = c[key];
        const error = Math.abs(estimate - c.actual);
        const range = lower <= c.actual && c.actual <= upper;
        const tolerance = withinTwelvePercent(estimate, c.actual);
        const miss = Math.max(0, lower - c.actual) + Math.max(0, c.actual - upper);
        return {error, ape:error / c.actual, width:(upper - lower) / c.reference,
            intervalLoss:(upper - lower + 10 * miss) / c.reference, range, tolerance, joint:range && tolerance};
    });
}

function summarize(values) {
    const hits = key => values.filter(v => v[key]).length;
    const summary = {count:values.length, mae:mean(values.map(v => v.error)), mape:100 * mean(values.map(v => v.ape)),
        width:mean(values.map(v => v.width)), intervalLoss:mean(values.map(v => v.intervalLoss)),
        rangeHits:hits('range'), toleranceHits:hits('tolerance'), jointHits:hits('joint')};
    check(Object.values(summary).every(Number.isFinite), 'Non-finite historical metric');
    return summary;
}

function pair(a, b, x, y) {
    const d = x.map((v, i) => 100 * (v.ape - y[i].ape));
    const half = Math.floor(d.length / 2);
    const loo = d.map((_, i) => mean(d.filter((_, j) => i !== j)));
    return {maeDelta:a.mae - b.mae, mapeDelta:a.mape - b.mape, intervalLossDelta:a.intervalLoss - b.intervalLoss,
        widthDelta:a.width - b.width, jointHitsDelta:a.jointHits - b.jointHits,
        earlyMapeDelta:mean(d.slice(0, half)), lateMapeDelta:mean(d.slice(half)),
        looMinMapeDelta:Math.min(...loo), looMaxMapeDelta:Math.max(...loo),
        wins:d.filter(v => v < 0).length, ties:d.filter(v => v === 0).length, losses:d.filter(v => v > 0).length};
}

export function evaluate(panel, signals) {
    const target = verifyPanel(panel);
    const base = replay(panel, []);
    const origins = validateReplay(base, panel, target);
    const models = {ent:estimateOf(base), ...base.comparison};
    const variants = {}, exclusions = [], groups = [], eligible = new Map();
    const byModel = Object.fromEntries(controls.map(k => [k, losses(base.backtest.cases, k)]));
    const ids = new Set(['all', ...panel.receipt.sources.map(s => s.id)]);
    check(Array.isArray(signals), 'Expected signal array');
    for (const s of signals) {
        check(label(s.id) && /^[a-zA-Z0-9_.-]+$/.test(s.id) && !ids.has(s.id)
            && typeof s.control === 'boolean', 'Invalid or duplicate signal identity');
        ids.add(s.id);
        const aligned = align(s, panel);
        if (aligned.reason) exclusions.push({id:s.id, reason:aligned.reason});
        else {
            groups.push([s.id, [aligned]]);
            if (!s.control) eligible.set(s.id, aligned);
        }
    }
    if (combinedIds.every(id => eligible.has(id))) groups.push(['all', combinedIds.map(id => eligible.get(id))]);
    else if (signals.length) exclusions.push({id:'all', reason:'incomplete-combination'});
    for (const [id, extra] of groups) {
        const result = replay(panel, extra);
        const cases = result.backtest.cases;
        check(cases.length === origins.length && cases.every((c, i) => {
            const b = base.backtest.cases[i];
            return ['at','resolvesAt','reference','actual','trainingThrough','calibrationFrom'].every(k => c[k] === b[k])
                && isDeepStrictEqual(c.noChange, b.noChange);
        }) && isDeepStrictEqual(result.comparison.noChange, models.noChange), 'Unmatched challenger origins');
        for (const [prefix, key] of [['add_', 'ent'], ['linear_', 'standard']]) {
            const name = prefix + id;
            models[name] = key === 'ent' ? estimateOf(result) : result.comparison.standard;
            variants[name] = {signals:extra.map(s => s.id), control:extra[0].control, method:key};
            if (key === 'ent') variants[name].state = result.state;
            byModel[name] = losses(cases, key);
        }
    }
    const history = Object.fromEntries(Object.entries(byModel).map(([k, v]) => [k, summarize(v)]));
    for (const [k, summary] of Object.entries(history)) {
        const benchmarks = k.startsWith('add_') ? [...controls, 'linear_' + k.slice(4)] : controls;
        summary.paired = Object.fromEntries(benchmarks.filter(b => b !== k)
            .map(b => [b, pair(summary, history[b], byModel[k], byModel[b])]));
    }
    return {models, history, exclusions, origins, variants, evidence:'retrieval-vintage-replay-only'};
}
