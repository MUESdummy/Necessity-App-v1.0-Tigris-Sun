// Public provider responses only. This process never connects to a Site.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { context, publicReplay } from '../qa/isolated-runtime.mjs';
import { evidenceAudit } from './evidence.mjs';
const { gatherCopperPanel } = await import('../../lib/server/ent-trial.ts');
const [capture, dest] = process.argv.slice(2);
assert(capture && dest, 'Supply the December 12 capture directory and a new empty output directory');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const bytes = readFileSync('public/validation/threshold-comparisons-2026-12-12.json');
assert.equal(sha(bytes), 'a65a14d58b00cab8d78ac8fa8709bd6789a725ab94406bce65c10f3f342c0548');
assert.equal(sha(readFileSync('public/ent-bundle/market-application-v2.json')), '48beebd89404a0980a777564dde4a4dab4526bd5855a5f19854f5841ebc91421');
const baseline = JSON.parse(bytes);
const manifest = readdirSync(capture).filter(name => name.endsWith('.json')).sort().map(name => {
    const {url,status,sha256} = JSON.parse(readFileSync(join(capture,name)));
    assert.equal(name, sha(url)+'.json');
    assert.equal(sha(readFileSync(join(capture,sha(url)))),sha256);
    return [url,status,sha256];
});
assert.equal(sha(JSON.stringify(manifest)), baseline.sources.combinedCapture.sha256);
const feeds = publicReplay(capture);
feeds.seal();
// A deterministic replay clock aligns the original public GETs. It is not a release date.
const now = Date.parse(baseline.date+'T00:00:00Z');
mkdirSync(dest);
const save = (name,data) => writeFileSync(join(dest,name+'.json'), JSON.stringify(data), {flag:'wx'});
const decisions = [];
for (const ref of baseline.rows) {
    const symbol = ref.symbol;
    assert.match(symbol, /^[A-Z0-9.]+$/);
    let panel;
    try { panel = await context.run({now}, () => gatherCopperPanel(symbol)); }
    catch (e) {
        if (![422,503].includes(e.status) || e.status !== ref.status) throw e;
        assert(e.status!==422 || /median daily traded notional/.test(e.message));
        decisions.push({symbol,status:e.status});
        continue;
    }
    assert.equal(ref.status,200);
    const r = panel.receipt;
    evidenceAudit(r, now);
    assert.equal(r.historyProvider,ref.provider);
    assert.equal(r.instrument,symbol);
    assert.equal(r.referenceAt,Date.parse(ref.referenceUTC));
    assert.equal(r.backtest.cases.length,ref.cases);
    for(const name of ['ent','standard','noChange']) {
        assert(Math.abs(r.backtest[name].mape-ref.mapePercent[name])<1e-7, symbol+' changed price error');
        assert.equal(r.backtest[name].rangeHits,ref.rangeHits[name]);
    }
    decisions.push({symbol,status:200,panelHash:sha(JSON.stringify(panel.rows))});
    save(symbol,panel);
    console.log(symbol, r.backtest.cases.length, 'baseline cases matched');
}
assert.equal(new Set(decisions.map(d=>d.symbol)).size,75);
assert.equal(decisions.filter(d=>d.status===200).length,35);
save('decisions',decisions);
console.log('All decisions matched.',feeds.stats());

