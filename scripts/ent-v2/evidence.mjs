// Research-only. Audit the public numerical panel at issuance, never a user's wallet.
// The availability checks enforce the production lag convention. A revised series can
// pass these checks. An exact vintage requires the original releases at each origin.
import { createHash } from 'node:crypto';
import { canonical } from '../../lib/core/analysis.ts';
import { CROSS_MARKET_LENSES, MIN_DOMAINS } from '../../lib/core/forecast-evidence.ts';
import { isListedMarket, VERIFIED_MARKETS } from '../../lib/core/forecast-markets.ts';
import { listingReference, listingMaturity } from '../../lib/core/listing-sessions.ts';
import { marketLenses } from '../../lib/core/market-sources.ts';
import { DAY } from '../../lib/core/trial.ts';

const HORIZON = 15;
const proxyIds = new Set(['btc-market-transactions', 'btc-market-attention']);
const alternativeFamilies = new Set(['crypto-use', 'crypto-liquidity', 'geopolitics']);
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const timestamp = value => Number.isSafeInteger(value) && value > 0 && value <= 8.64e15;
const utcDay = value => timestamp(value) && value % DAY === 0;

function requireEvidence(ok, message) {
    if (!ok) throw new Error(message);
}

// Only the documented fallback suppliers may replace the catalog provider.
function knownProvider(lens, provider) {
    if (provider === lens.provider) return true;
    if (lens.id === 'VIXCLS') return provider === 'Cboe (direct)';
    if (lens.id === 'btc-transactions') return provider === 'Blockchain.com (BTC)';
    return lens.id === 'btc-market-transactions' && provider === 'Blockchain.com (BTC market proxy)';
}

export function evidenceAudit(receipt, asOf = Date.now()) {
    const {instrument, referenceAt, issuedAt, maturesAt, sourceChecks, sources: panel,
        marketFingerprint, historyProvider, model, days} = receipt;
    const listed = isListedMarket(instrument);
    requireEvidence(model === 'ent-market-regimes-v6' && days === HORIZON &&
        (listed || VERIFIED_MARKETS.has(instrument)), 'Unexpected market or model');
    requireEvidence(timestamp(asOf) && timestamp(issuedAt) && issuedAt <= asOf &&
        utcDay(referenceAt) && referenceAt <= issuedAt && utcDay(maturesAt), 'Invalid receipt time');
    const anchor = Math.floor(issuedAt / DAY) * DAY;
    requireEvidence(referenceAt === (listed ? listingReference(instrument, anchor) : anchor) &&
        maturesAt === (listed ? listingMaturity(instrument, referenceAt, days) : referenceAt + days * DAY),
    'Wrong reference or target window');
    requireEvidence(digest(marketFingerprint) && (listed ? historyProvider === 'Yahoo Finance' :
        ['Kraken', 'Coinbase Exchange'].includes(historyProvider)), 'Invalid market provenance');

    const catalog = marketLenses(instrument);
    requireEvidence(Array.isArray(sourceChecks) && sourceChecks.length === catalog.length &&
        Array.isArray(panel) && panel.length + 1 >= MIN_DOMAINS, 'Incomplete source inventory');
    const direct = [], proxy = [], alternative = [], excluded = [], conflicts = [], sources = [];
    const fingerprints = new Set([marketFingerprint]);
    const signs = new Map();
    // The source order is part of the contract with the columns of the frozen panel.
    for (const [index, lens] of catalog.entries()) {
        const {id, family, domain, lag, maxDelay} = lens;
        const check = sourceChecks[index];
        requireEvidence(check?.id === id && check.domain === domain && typeof check.used === 'boolean' &&
            knownProvider(lens, check.provider), 'Invalid catalog entry');
        if (!check.used) {
            requireEvidence(!CROSS_MARKET_LENSES.some(required => required.id === id), 'Missing mandatory source');
            excluded.push(id);
            continue;
        }
        const source = panel[sources.length];
        requireEvidence(source?.id === id && source.domain === domain && source.family === family &&
            source.provider === check.provider && source.lag === lag && source.maxDelay === maxDelay &&
            source.mode === lens.mode && source.sign === lens.sign &&
            source.activityAsset === lens.activityAsset && source.attentionArticle === lens.attentionArticle,
            'Source identity or alignment mismatch');
        const {provider, latest, retrievedAt, fingerprint, count, value, score} = source;
        requireEvidence(utcDay(latest) && timestamp(retrievedAt) && latest <= retrievedAt &&
            retrievedAt <= issuedAt && latest + lag * DAY <= referenceAt &&
            referenceAt <= latest + (lag + maxDelay) * DAY, 'Future, stale or malformed source time');
        requireEvidence(digest(fingerprint) && !fingerprints.has(fingerprint), 'Duplicate or invalid fingerprint');
        const minimum = id === 'ICSA' ? 90 : id === 'EU-CONSUMER' ? 46 : 300;
        requireEvidence(Number.isSafeInteger(count) && count >= minimum && Number.isFinite(value) &&
            (family !== 'crypto-use' || Number.isSafeInteger(value)) &&
            (lens.mode !== 'log' || value > 0) && Number.isFinite(score) && Math.abs(score) <= 3,
            'Invalid source measurement');
        fingerprints.add(fingerprint);
        if (proxyIds.has(id)) proxy.push(id);
        else if (lens.activityAsset || lens.attentionArticle) direct.push(id);
        if (alternativeFamilies.has(family) || id === 'EU-CONSUMER') alternative.push(id);
        if (!signs.has(family)) signs.set(family, new Set());
        if (score !== 0) signs.get(family).add(Math.sign(score));
        sources.push({id, provider, group:family, observationAt:latest, lagDays:lag, fingerprint});
    }
    requireEvidence(sources.length === panel.length, 'Unexpected extra source');
    // Integrity relative to the receipt only. The digest is not a signature or independent
    // corroboration. Raw response verification belongs to the separate capture stage.
    const {evidenceHash, ...original} = receipt;
    requireEvidence(digest(evidenceHash) &&
        createHash('sha256').update(canonical(original)).digest('hex') === evidenceHash,
    'Receipt digest mismatch');

    // A topic's page views measure attention, never the position or intent of its readers.
    // Direct, proxy and alternative are overlapping tags, not counts of independent votes.
    if (!direct.length) conflicts.push('no-direct-external-series');
    if (proxy.length) conflicts.push('uses-btc-proxy');
    if (excluded.length) conflicts.push('incomplete-panel');
    const mixedGroups = [...signs.keys()].filter(group => signs.get(group).size > 1);
    if (mixedGroups.length) conflicts.push('opposing-scores-within-group');
    return {
        instrument, referenceAt, historyProvider, marketFingerprint, sources, direct, proxy,
        alternative, excluded, conflicts, mixedGroups, groupCount:signs.size,
        availability:'modeled-lags', historicalVintagesVerified:false,
    };
}

// Only a single contiguous prefix ending at the decision point is admitted. Distances
// are measured in observations (trading sessions or calendar days), never wall time.
// Downside RMS divides the squared negative log returns by ALL 15 observations.
// A zero return breaks the loss streak. Equal highs reset the age of the latest peak.
export function spotEvidence(history, asOf = history?.at?.(-1)?.at) {
    requireEvidence(Array.isArray(history) && history.length > HORIZON, 'Need 16 closes for 15 returns');
    requireEvidence(timestamp(asOf) && history.at(-1)?.at <= asOf, 'Spot prefix exceeds cutoff');
    let previous = 0;
    for (const row of history) {
        requireEvidence(utcDay(row?.at) && row.at > previous && row.block === history[0].block &&
            (row.block === undefined || (Number.isSafeInteger(row.block) && row.block >= 0)) &&
            Number.isFinite(row.close) && row.close > 0, 'Invalid historical prefix');
        previous = row.at;
    }
    const prices = history.slice(-HORIZON - 1).map(row => row.close);
    let high = prices[0], peak = 0, maxDrawdown = 0, squares = 0, lossCount = 0, lossStreak = 0;
    for (let i = 1; i <= HORIZON; i++) {
        const price = prices[i];
        if (price >= high) { high = price; peak = i; }
        maxDrawdown = Math.max(maxDrawdown, 1 - price / high);
        if (price < prices[i-1]) {
            squares += (Math.log(price) - Math.log(prices[i-1])) ** 2;
            lossCount++;
            lossStreak++;
        } else lossStreak = 0;
    }
    const netReturn = prices.at(-1) / prices[0] - 1;
    requireEvidence(Number.isFinite(netReturn), 'Nonfinite price change');
    return {throughAt:previous, observations:HORIZON, netReturn, drawdown:1 - prices.at(-1) / high,
        maxDrawdown, downsideRms:Math.sqrt(squares / HORIZON), lossCount, lossStreak,
        observationsSinceHigh:HORIZON - peak};
}
