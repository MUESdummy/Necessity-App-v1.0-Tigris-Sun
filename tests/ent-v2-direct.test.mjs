import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { directRequests, loadDirect, directScore } from '../scripts/ent-v2/direct.mjs';
import { VERIFIED_MARKETS } from '../lib/core/forecast-markets.ts';
import { alignLens, ONCHAIN } from '../lib/core/forecast-evidence.ts';

const day = 86400000, origin = Date.parse('2025-01-01');
const at = i => origin + i * day;
const synthetic = Array.from({ length: 161 }, (_, i) =>
    ({ asset: 'link', time: new Date(at(i)).toISOString(), TxCnt: String(100 + (i * 3) % 37) }));
const digest = value => createHash('sha256').update(value).digest('hex');
const { url, identityURL } = directRequests('LINK');
function setup(t) {
    const folder = mkdtempSync(join(tmpdir(), 'ent-direct-test-'));
    t.after(() => rmSync(folder, { recursive: true, force: true }));
    function save(url, json, status = 200, overrides = {}) {
        const body = JSON.stringify(json);
        writeFileSync(join(folder, digest(url) + '.json'),
            JSON.stringify({ url, status, body, sha256: digest(body), ...overrides }));
    }
    save(identityURL, { data: [{ asset: 'link', full_name: 'Chainlink' }] });
    save(url, { data: synthetic });
    return { save, load: () => loadDirect(folder, 'LINK') };
}

test('direct requests cover exactly the verified crypto menu with no credentials', () => {
    const urls = new Set([...VERIFIED_MARKETS].map(symbol => directRequests(symbol).url));
    const assigned = [];
    for (const address of urls) {
        const target = new URL(address);
        assert.equal(target.origin, 'https://community-api.coinmetrics.io');
        assert.equal(target.searchParams.get('metrics'), 'TxCnt');
        assert.equal(target.searchParams.has('api_key'), false);
        const batch = target.searchParams.get('assets').split(',');
        assert.ok(1290 * batch.length <= Number(target.searchParams.get('page_size')));
        assigned.push(...batch.map(s => s.toUpperCase()));
    }
    assert.deepEqual(assigned.sort(), [...VERIFIED_MARKETS].sort());
    assert.throws(() => directRequests('SPY'), /Unknown market/);
});

test('matches v6 when dates are complete, has no future dependence and never carries stale counts', t => {
    const { save, load } = setup(t), series = load();
    const cutoffs = synthetic.map((_, i) => at(i + 3));
    const v6 = alignLens({ lens: ONCHAIN, points: series.points }, cutoffs);
    for (let i = 0; i < cutoffs.length; i++) {
        const score = directScore(series, cutoffs[i]);
        if (i < 92) assert.equal(score, null);
        else assert.ok(score !== null && Math.abs(score - v6.scores[i]) < 1e-10);
    }
    assert.throws(() => directScore(series, at(132) + 1), /UTC midnight/);
    assert.equal(directScore(series, at(164)), null);
    save(url, { data: synthetic.map((row, i) => i >= 136 ? { ...row, TxCnt: '9999' } : row) });
    const altered = load();
    assert.equal(directScore(altered, at(138)), directScore(series, at(138)));
    assert.notEqual(directScore(altered, at(139)), directScore(series, at(139)));
    save(url, { data: synthetic.filter((_, i) => i !== 121) });
    const gap = load();
    assert.equal(directScore(gap, at(124)), null);
    assert.equal(directScore(gap, at(138)), null);
    save(url, { data: synthetic.map((row, i) => i === 121 ? { ...row, TxCnt: '0' } : row) });
    assert.equal(directScore(load(), at(124)), null);
});

test('absence, denied access and ambiguous identity are visible refusals', t => {
    const { save, load } = setup(t);
    save(url, { data: [] });
    assert.equal(load().reason, 'no-observations');
    save(url, { error: { type: 'forbidden' } }, 403);
    assert.equal(load().reason, 'public-access-unavailable');
    save(url, { data: synthetic });
    save(identityURL, { data: [{ asset: 'link', full_name: 'Another asset' }] });
    const mismatch = load();
    assert.equal(mismatch.reason, 'identity-unverified');
    assert.equal(directScore(mismatch, at(140)), null);
    save(identityURL, { data: Array(2).fill({ asset: 'link', full_name: 'Chainlink' }) });
    assert.equal(load().available, false);
});

test('reject malformed, duplicated, truncated or altered direct evidence', t => {
    const { save, load } = setup(t);
    for (const data of [[synthetic[0], synthetic[0]], [synthetic[1], synthetic[0]],
        ...[{ asset: 'unrequested' }, { TxCnt: '-1' }, { TxCnt: '1e10' }, { TxCnt: '9007199254740992' },
            { time: '2025-02-30T00:00:00Z' }, { time: '2025-01-03T00:01:00Z' }, { time: '2026-12-12T00:00:00Z' }]
            .map(row => [{ ...synthetic[0], ...row }])]) {
        save(url, { data });
        assert.throws(load);
    }
    save(url, { data: synthetic, next_page_token: 'unfinished' });
    assert.throws(load, /Incomplete/);
    save(url, { data: synthetic }, 200, { sha256: 'altered' });
    assert.throws(load, /digest mismatch/);
    save(url, { data: synthetic }, 200, { url: 'different' });
    assert.throws(load, /URL mismatch/);
});
