import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { marketApplication } from '../lib/core/financial-evidence-review.ts';
import { ENT_BUNDLE } from '../lib/core/ent-bundle.ts';
import { ENT_REVIEW } from '../lib/core/ent-review.ts';
import { entState } from '../lib/core/forecast-evidence.ts';
import { nullThreshold, persistenceStep } from '../lib/core/ent-forecast.ts';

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

test('the 12 December archive preserves the source editions and equations of the sealed financial model', () => {
    const ENT_REVIEW = {
        reviewedOn:'2026-12-12',revision:'09f96b801ae61922aa3614b0d3f083f04a1d1a6f',
        wikiRevision:'a1a5766c99c834d89c0bc63a013eb7082ac0b01d',
        manifestPath:'/ent-bundle/manifest-2026-12-12.json',
        manifestSha256:'96b6cccba030973e8696d6e18f51e1088dc6b29d644cdaf2c8dd7b50509d39f1',
        marketApplication:{path:'/ent-bundle/market-application-v2.json',sha256:'48beebd89404a0980a777564dde4a4dab4526bd5855a5f19854f5841ebc91421'},
        correctionUrl:ENT_BUNDLE.repository+'/blob/09f96b801ae61922aa3614b0d3f083f04a1d1a6f/docs/ENT_AI_Proxy_Sign_Convention_2026-12-03.md',
    };
    const current = read(ENT_REVIEW.manifestPath);
    const mapping = read(ENT_REVIEW.marketApplication.path);
    assert.equal(sha256(current), ENT_REVIEW.manifestSha256);
    assert.equal(sha256(mapping), ENT_REVIEW.marketApplication.sha256);
    const review = JSON.parse(current);
    const adapted = JSON.parse(mapping);
    const model = JSON.parse(read(ENT_BUNDLE.manifestPath));
    assert.deepEqual(adapted.modelInventory, {path: ENT_BUNDLE.manifestPath, sha256: ENT_BUNDLE.manifestSha256});
    assert.equal(adapted.version, 2);
    assert.equal(adapted.reviewedOn, ENT_REVIEW.reviewedOn);
    assert.equal(adapted.repositoryRevision, ENT_REVIEW.revision);
    assert.equal(adapted.wikiRevision, ENT_REVIEW.wikiRevision);
    assert.equal(review.main.revision, ENT_REVIEW.revision);
    assert.equal(review.wiki.revision, ENT_REVIEW.wikiRevision);
    assert.equal(review.main.files.length, 64);
    assert.equal(review.wiki.files.length, 23);
    assert.deepEqual(review.release, model.release);
    assert.deepEqual(review.archivedManuscript, model.archivedManuscript);
    const sealed = JSON.parse(read(marketApplication.path));
    assert.deepEqual(adapted.constraints, sealed.constraints);
    for (const [key, source] of Object.entries(adapted.sources)) {
        const rows = key === 'axioms' ? review.wiki.files : review.main.files;
        const record = rows.find(row => row.path === source.path);
        assert.equal(record?.sha256, source.sha256);
        assert.equal(record?.url, source.url);
        if (sealed.sources[key]) assert.equal(sealed.sources[key].sha256, source.sha256);
    }
    assert.equal(adapted.sources.correction.url, ENT_REVIEW.correctionUrl);
    assert.equal(adapted.sources.k84.sha256, model.archivedManuscript.sha256);
});

test('19 December crosswalk binds every source to ENT, wiki or SERI without relabelling v6',()=>{
    const inventory=read(ENT_REVIEW.manifestPath),mapping=read(ENT_REVIEW.marketApplication.path);
    assert.equal(sha256(inventory),ENT_REVIEW.manifestSha256);
    assert.equal(sha256(mapping),ENT_REVIEW.marketApplication.sha256);
    const m=JSON.parse(inventory),v=JSON.parse(mapping),model=JSON.parse(read(ENT_BUNDLE.manifestPath));
    assert.equal(v.version,3);
    assert.equal(v.reviewedOn,ENT_REVIEW.reviewedOn);
    assert.equal(m.reviewedOn,v.reviewedOn);
    assert.deepEqual(v.modelInventory,{path:ENT_BUNDLE.manifestPath,sha256:ENT_BUNDLE.manifestSha256});
    assert.deepEqual(v.reviewInventory,{path:ENT_REVIEW.manifestPath,sha256:ENT_REVIEW.manifestSha256});
    assert.deepEqual(m.archivedManuscript,model.archivedManuscript);
    assert.deepEqual(m.release,model.release);
    for(const [group,revision,count] of [['main',ENT_REVIEW.revision,229],['wiki',ENT_REVIEW.wikiRevision,23],['seri',ENT_REVIEW.seriRevision,57]]){
        assert.equal(m[group].revision,revision);
        assert.equal(new Set(m[group].files.map(x=>x.path)).size,count);
        for(const row of m[group].files){
            assert.ok(row.url.includes(revision));
            if(row.localPath)assert.equal(sha256(read(row.localPath)),row.sha256);
        }
    }
    assert.deepEqual([v.repositoryRevision,v.wikiRevision,v.seriRevision],[m.main.revision,m.wiki.revision,m.seri.revision]);
    for(const source of Object.values(v.sources)){
        const item=m[source.group].files.find(x=>x.path===source.path);
        assert.equal(item.sha256,source.sha256);
        assert.equal(item.url,source.url);
    }
    assert.equal(ENT_REVIEW.correctionUrl,v.sources.correction.url);
    assert.ok(m.seri.files.some(x=>x.url===ENT_REVIEW.seriStudyUrl));
    assert.equal(v.sources.k84.sha256,model.archivedManuscript.sha256);
    assert.equal(v.sources.practical.sha256,JSON.parse(read(marketApplication.path)).sources.practical.sha256);
    assert.deepEqual(v.axioms.map(a=>a.id),['A1','A2','A3']);
    assert.equal(v.k84Hypotheses.length,4);
    assert.equal(v.constraints.length,7);
    assert.equal(v.measurementLimits.quantumIntegrityPause,true);
    assert.equal(v.measurementLimits.incrementalForecastSkillEstablished,false);
    assert.equal(v.measurementLimits.seriOperatingCutoff,null);
    const {panama,seri,s1,boundary}=v.findings;
    assert.equal(panama.wins+panama.losses+panama.ties,panama.weeks);
    assert.ok(Math.abs(100*(1-panama.slotMae/panama.fourWeekMae)-panama.relativeGainPct)<1e-10);
    assert.ok(boundary.balancedAccuracy.geometric>boundary.balancedAccuracy.composite);
    assert.equal(seri.positive+seri.negative,seri.neutralCorrect);
    assert.equal(seri.positiveWrong+seri.negativeWrong,123);
    assert.ok(seri.followUp.every(x=>x.four_cell_auroc===null));
    assert.ok(s1.full>s1.baseline&&s1.baseline>s1.twoCodes&&!s1.deploymentValidated);
});

test('constant market inputs reproduce the practical ratio, null maximum and signed memory in closed form', () => {
    // A single possible block makes the 95% quantile of simulated maxima analytically known.
    for (const level of [-1, 0, 1]) {
        const row = {block: 1, trend: level, x: [level, level], stress: 0, scores: [level]};
        const state = entState(row.trend, row.x[1], row.stress, row.scores, ['rates']);
        const ratio = (0.2 + Math.max(0, level) / 3) / (0.25 + Math.max(0, -level) / 3);
        assert.ok(Math.abs(state.tau - ratio) < 1e-14);
        const threshold = nullThreshold(Array(15).fill(row), ['rates'], 712, 15);
        assert.ok(threshold > 1);
        assert.ok(Math.abs(threshold - Math.max(1 + Number.EPSILON, ratio)) < 1e-14);
        for (const delta of [-0.4, 0, 0.4]) {
            let memory = 0.35;
            for (let step = 1; step <= 28; step++) {
                memory = persistenceStep(memory, threshold + delta, threshold);
                const decay = 2 ** (-step / 7);
                const expected = 0.35 * decay + Math.tanh(delta) * (1 - decay);
                assert.ok(Math.abs(memory - expected) < 1e-14);
            }
        }
    }
});
