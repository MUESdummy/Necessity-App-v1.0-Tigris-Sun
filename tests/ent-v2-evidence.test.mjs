import assert from 'node:assert/strict';
import test from 'node:test';
import { sha256 } from '../lib/core/analysis.ts';
import { marketLenses } from '../lib/core/market-sources.ts';
import { isListedMarket, VERIFIED_MARKETS } from '../lib/core/forecast-markets.ts';
import { listingReference, listingMaturity } from '../lib/core/listing-sessions.ts';
import { DAY } from '../lib/core/trial.ts';
import { evidenceAudit, spotEvidence } from '../scripts/ent-v2/evidence.mjs';

const date = Date.UTC(2026, 10, 30);
const clock = date + 3000;
const sign = async receipt => ({...receipt, evidenceHash:await sha256(receipt)});

// Synthetic, catalog-derived fixtures. No network calls, account data or stored observations.
async function snapshot(instrument = 'ETH') {
    const listed = isListedMarket(instrument);
    const referenceAt = listed ? listingReference(instrument, date) : date;
    const sources = await Promise.all(marketLenses(instrument).map(async (lens, i) => ({
        ...lens, latest:referenceAt - lens.lag * DAY, count:810, value:10, score:i === 0 ? -1 : 1,
        fingerprint:await sha256([lens.id, date]), retrievedAt:date + 2000, requestUrl:'private-raw-url',
    })));
    return {
        instrument, referenceAt, historyProvider:listed ? 'Yahoo Finance' : 'Kraken',
        issuedAt:clock - 1, maturesAt:listed ? listingMaturity(instrument, referenceAt, 15) : date + 15 * DAY,
        model:'ent-market-regimes-v6', days:15, marketFingerprint:await sha256('market'),
        sources, sourceChecks:sources.map(({id,domain,provider}) => ({id,domain,provider,used:true})),
        research:'private-raw-context',
    };
}

test('Direct observations, alternative signals and proxy substitutions stay distinct', async () => {
    const audit = async name => evidenceAudit(await sign(await snapshot(name)), clock);
    for (const symbol of ['ETH','BTC']) {
        const source = await audit(symbol);
        assert.deepEqual(source.direct, [symbol.toLowerCase() + '-transactions', symbol.toLowerCase() + '-attention']);
        assert.deepEqual(source.proxy, []);
        assert.ok(source.alternative.includes('GPRD') && source.alternative.includes('stablecoins'));
        assert.equal(source.groupCount, 8);
        assert.deepEqual(source.mixedGroups, ['dollar']);
        assert.equal(source.historicalVintagesVerified, false);
        assert.equal(source.availability, 'modeled-lags');
        assert.doesNotMatch(JSON.stringify(source), /private-raw/);
    }
    const qnt = await audit('QNT');
    assert.deepEqual(qnt.proxy, ['btc-market-transactions','btc-market-attention']);
    assert.deepEqual(qnt.direct, []);
    assert.ok(qnt.conflicts.includes('uses-btc-proxy'));
    assert.deepEqual((await audit('SOL')).direct, ['sol-attention']);
    const listed = await audit('SPY');
    assert.deepEqual(listed.proxy, []);
    assert.deepEqual(listed.direct, []);
    assert.equal(listed.referenceAt, date - 2 * DAY);
    assert.equal(listed.groupCount, 6);
});

test('Every supported crypto series is classified from actual catalog metadata', async () => {
    for (const symbol of VERIFIED_MARKETS) {
        const receipt = await sign(await snapshot(symbol));
        const audit = evidenceAudit(receipt, clock);
        for (const lens of receipt.sources.filter(row => row.family === 'crypto-use')) {
            const direct = lens.activityAsset === symbol.toLowerCase() ||
                (lens.attentionArticle && (symbol === 'BTC' || lens.attentionArticle !== 'Bitcoin'));
            assert.equal(audit.direct.includes(lens.id), Boolean(direct));
            assert.equal(audit.proxy.includes(lens.id), !direct);
        }
    }
});

test('A source exclusion is visible and no longer counts as direct evidence', async () => {
    const receipt = await snapshot();
    receipt.sources.pop();
    receipt.sourceChecks.at(-1).used = false;
    const audit = evidenceAudit(await sign(receipt), clock);
    assert.deepEqual(audit.excluded, ['eth-attention']);
    assert.deepEqual(audit.direct, ['eth-transactions']);
    assert.ok(audit.conflicts.includes('incomplete-panel'));
    receipt.sources.shift();
    receipt.sourceChecks[0].used = false;
    assert.throws(() => evidenceAudit(receipt, clock), /mandatory/);
});

test('Catalog substitution, repeated input, observation delay and revision corruption stop replay', async () => {
    const template = await snapshot();
    for (const change of [
        r => r.issuedAt = clock + 1,
        r => r.referenceAt += 1,
        r => r.maturesAt -= DAY,
        r => r.sources[0].latest += DAY,
        r => r.sources[0].latest -= 13 * DAY,
        r => r.sources[0].latest -= 1,
        r => r.sources[0].retrievedAt = date + 4000,
        r => r.sources[0].retrievedAt = date - 100 * DAY,
        r => r.sources[0].lag -= 1,
        r => r.sources[0].count = 0,
        r => r.sources.at(-1).attentionArticle = 'Bitcoin',
        r => r.sources.at(-3).activityAsset = 'btc',
        r => r.sources[0].score = 4,
        r => r.sources[0].fingerprint = r.sources[1].fingerprint,
        r => r.sources[0].fingerprint = 'unknown',
        r => r.sources[0].family = 'unrelated',
        r => r.sources.push(r.sources[0]),
        r => r.sourceChecks[0].provider = r.sources[0].provider = 'arbitrary-provider',
        r => r.sourceChecks.reverse(),
    ]) {
        const copy = structuredClone(template);
        change(copy);
        const signed = await sign(copy);
        assert.throws(() => evidenceAudit(signed, clock), /time|window|fingerprint|identity|catalog|extra|measurement/);
    }
    const tampered = await sign(template);
    tampered.sources[0].score = 0;
    assert.throws(() => evidenceAudit(tampered, clock), /digest/);
});

test('Documented Cboe and BTC substitutions keep their true provenance', async () => {
    const receipt = await snapshot('QNT');
    for (const [id, provider] of [['VIXCLS','Cboe (direct)'],['btc-market-transactions','Blockchain.com (BTC market proxy)']]) {
        for (const rows of [receipt.sources,receipt.sourceChecks]) rows.find(s => s.id === id).provider = provider;
    }
    const {sources,proxy} = evidenceAudit(await sign(receipt), clock);
    assert.ok(proxy.includes('btc-market-transactions'));
    assert.ok(sources.some(source => source.provider === 'Cboe (direct)'));
});

const closes = values => values.map((close,i) => ({close, at:date + i * DAY, block:0}));
test('Observed downturn and recovery diagnostics are scale invariant and limited to 15 returns', () => {
    const values = [200, ...Array(10).fill(50), 100, 50, 100, 80, 80, 64];
    const result = spotEvidence(closes(values));
    assert.equal(result.throughAt, date + 16 * DAY);
    assert.equal(result.observations, 15);
    assert.ok(Math.abs(result.netReturn - .28) < 1e-12);
    assert.equal(result.maxDrawdown, .5);
    assert.equal(result.drawdown, .36);
    assert.equal(result.lossStreak, 1);
    assert.equal(result.lossCount, 3);
    assert.equal(result.observationsSinceHigh, 3);
    const expected = Math.sqrt((Math.log(.5)**2 + 2 * Math.log(.8)**2) / 15);
    assert.ok(Math.abs(result.downsideRms - expected) < 1e-12);
    const scaled = spotEvidence(closes(values.map(x => 2 * x)));
    for (const k of Object.keys(result)) assert.ok(Math.abs(result[k] - scaled[k]) < 1e-12);
});

test('A spot window rejects nonpositive or unordered observations and discontinuous segments', () => {
    const history = closes(Array(16).fill(42));
    assert.equal(spotEvidence(history).lossCount, 0);
    assert.throws(() => spotEvidence(history.slice(1)), /16 closes/);
    assert.throws(() => spotEvidence(history, history.at(-1).at - 1), /cutoff/);
    for (const bad of [{block:1}, {at:date}, {at:date + 1}, {close:0}, {close:Infinity}]) {
        assert.throws(() => spotEvidence([...history.slice(0,-1), {...history.at(-1), ...bad}]), /prefix/);
    }
});
