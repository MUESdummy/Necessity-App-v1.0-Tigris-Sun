import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ENT_BUNDLE } from '../lib/core/ent-bundle.ts';

const publicRoot = new URL('../public/', import.meta.url);
const read = path => readFileSync(new URL(path.replace(/^\//, ''), publicRoot));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

test('the provenance stamped into new forecasts matches the exact public source inventory', () => {
    const bytes = read(ENT_BUNDLE.manifestPath);
    assert.equal(sha256(bytes), ENT_BUNDLE.manifestSha256);
    const m = JSON.parse(bytes);
    assert.equal(m.main.revision, ENT_BUNDLE.revision);
    assert.equal(m.wiki.revision, ENT_BUNDLE.wikiRevision);
    assert.equal(m.main.files.length, ENT_BUNDLE.mainFiles);
    assert.equal(m.wiki.files.length, ENT_BUNDLE.wikiFiles);
    assert.equal(m.release.assets.length, ENT_BUNDLE.releaseAssets);
    for (const items of [m.main.files, m.wiki.files, m.release.assets]) {
        assert.equal(new Set(items.map(s => s.path)).size, items.length);
        for (const item of items) {
            assert.match(item.sha256, /^[a-f0-9]{64}$/);
            assert.ok(Number.isSafeInteger(item.size) && item.size >= 0);
        }
    }
    const manuscript = m.main.files.find(row => row.path === m.archivedManuscript.pathInMain);
    assert.equal(manuscript.sha256, m.archivedManuscript.sha256);
    for (const entry of m.main.files.filter(row => row.localPath)) {
        const bundled = read(entry.localPath);
        assert.equal(bundled.length, entry.size);
        assert.equal(sha256(bundled), entry.sha256);
    }
});
