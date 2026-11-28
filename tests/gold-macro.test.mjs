import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {goldMacroFingerprint, parseGoldMacro, selectGoldMacro} from '../lib/core/gold-macro.ts';

const archive = JSON.parse(readFileSync(new URL('../public/validation/gold-monthly-macro.json', import.meta.url), 'utf8'));
const issued = Date.parse(archive.retrievedAt) + 1;
const oct = 2026 * 12 + 9;
test('archived FRED bytes reproduce the release and change of units', async () => {
    assert.equal(await goldMacroFingerprint(archive.csv), archive.sha256);
    const rows = parseGoldMacro(archive.csv, oct);
    assert.equal(rows[0].month, 2006 * 12 + 1);
    assert.equal(rows.length, 249);
    assert.equal(rows.at(-1).month, oct);
    const [real, dollar, funds] = rows.at(-1).features;
    assert.ok(Math.abs(real - 0.14) < 1e-10);
    assert.ok(Math.abs(dollar - Math.log(121.4781 / 119.2152)) < 1e-10);
    assert.ok(Math.abs(funds - 0.13) < 1e-10);
});
test('late-month issue uses last complete observation and matching calibrated lag', async () => {
    const {panel, evidence} = await selectGoldMacro(issued, null, archive);
    assert.equal(evidence.through, '2026-10');
    assert.equal(panel.rows.at(-1).month, oct);
    assert.equal(panel.lagMonths, 0);
    assert.equal(evidence.status, 'archived-publication');
    assert.equal(evidence.drivers.length, 3);
});
test('early-month issue waits a fortnight, archive expires and future retrieval is rejected', async () => {
    const earlyDecember = await selectGoldMacro(Date.UTC(2026, 11, 5), null, archive);
    assert.equal(earlyDecember.panel.lagMonths, 1);
    assert.equal(earlyDecember.evidence.through, '2026-10');
    assert.equal((await selectGoldMacro(Date.UTC(2027, 0, 20), null, archive)).panel, null);
    assert.equal((await selectGoldMacro(issued-10, null, archive)).panel, null);
});
test('tampering, gaps, reordered observations and missing values do not enter model', async () => {
    const altered = {...archive, csv: archive.csv.replace('121.4781', '100.0000')};
    assert.equal((await selectGoldMacro(issued, null, altered)).evidence.status, 'unavailable');
    const trim = archive.csv.replace(/^2026-09-01,.*\n/m, '');
    assert.throws(() => parseGoldMacro(trim, oct), /Incomplete/);
    assert.throws(() => parseGoldMacro(archive.csv.replace('2026-09-01', '2026-08-01'), oct), /not increasing/);
    assert.throws(() => parseGoldMacro(archive.csv.replace('121.4781', '.'), oct), /Missing/);
});
test('prefers later verified archive over lagging feed, then fresh provider on ties', async () => {
    const csv = archive.csv.replace(/^2026-10-01,.*\n/m, '');
    const lagging = {...archive, csv, sha256: await goldMacroFingerprint(csv)};
    assert.equal((await selectGoldMacro(issued, lagging, archive)).evidence.status, 'archived-publication');
    assert.equal((await selectGoldMacro(issued, archive, archive)).evidence.status, 'provider');
    assert.equal((await selectGoldMacro(issued, lagging, null)).evidence.lagMonths, 1);
});
test('frozen FRED evidence and the actual model use the same observation month and sources', async () => {
    const {precisionForecast} = await import('../lib/core/commodity-precision.ts');
    const {panel, evidence} = await selectGoldMacro(issued, null, archive);
    const benchmarks = JSON.parse(readFileSync(new URL('../public/validation/commodity-pink-sheet-2026-10.json', import.meta.url), 'utf8'));
    const forecast = precisionForecast(benchmarks.rows, 'gold', issued, panel);
    assert.equal(forecast.macroReferenceMonth, evidence.through);
    assert.deepEqual(forecast.macroDrivers, evidence.drivers);
    const noMacro = precisionForecast(benchmarks.rows, 'gold', issued, null);
    assert.equal(noMacro.macroReferenceMonth, null);
    assert.notEqual(forecast.estimate, noMacro.estimate);
});
