import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { marketApplication } from '../lib/core/financial-evidence-review.ts';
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

test('the receipt identifies the exact axiom and constraint mapping and its source revisions', () => {
    const manifest = JSON.parse(read(ENT_BUNDLE.manifestPath));
    const bytes = read(marketApplication.path);
    assert.equal(sha256(bytes), marketApplication.sha256);
    const mapping = JSON.parse(bytes);
    assert.equal(mapping.repositoryRevision, manifest.main.revision);
    assert.equal(mapping.wikiRevision, manifest.wiki.revision);
    for (const source of Object.values(mapping.sources)) {
        const item = [...manifest.main.files, ...manifest.wiki.files].find(entry => entry.url === source.url);
        assert.equal(item?.path, source.path);
        assert.equal(item?.sha256, source.sha256);
    }
    assert.deepEqual(mapping.axioms.map(row => row.id), ['A1', 'A2', 'A3']);
    assert.equal(new Set(mapping.constraints.map(row => row.name)).size, 7);
    assert.deepEqual(mapping.constraints.filter(row => row.status === 'unmeasured').map(row => row.name),
        ['Recursion rate', 'Contradiction entropy', 'Syntactic energy']);
});
