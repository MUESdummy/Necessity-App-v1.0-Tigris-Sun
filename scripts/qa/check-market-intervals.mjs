// Recalculate from the published case evidence, with no network or database:
// node scripts/qa/check-market-intervals.mjs verify <sealed-market-report> [publication-directory]
// Replay the original market method offline against a directory of checksummed public GET recordings:
// node scripts/qa/check-market-intervals.mjs replay <sealed-market-report> <dated-recording-directory> [publication-directory]
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [mode, reportPath, inputDirectory, outputDirectory] = process.argv.slice(2);
if (!reportPath || !['verify', 'replay'].includes(mode) || (mode === 'replay' && !inputDirectory)) {
    throw Error('Use verify <sealed-market-report> [publication-directory] or replay <sealed-market-report> <dated-recording-directory> [publication-directory].');
}
const root = fileURLToPath(new URL('../../', import.meta.url));
const inputBytes = readFileSync(reportPath);
const report = JSON.parse(inputBytes);
const directory = (mode === 'replay' ? outputDirectory : inputDirectory) ?? dirname(reportPath);
assert.match(report.checkedOn, /^\d{4}-\d{2}-\d{2}$/);
const edition = join(directory, 'market-intervals-' + report.checkedOn);
const casePath = edition + '-cases.json', summaryPath = edition + '.json';
const models = ['ent', 'standard', 'noChange'];
const measured = Object.keys(report.options).filter(id => report.options[id].metric === 'range-coverage').sort();
assert.ok(measured.length, 'The selected publication has no measured markets.');
const target = 0.8;
const hash = data => createHash('sha256').update(data).digest('hex');
const near = (a, b) => Math.abs(a - b) <= 1e-10 * Math.max(1, Math.abs(a), Math.abs(b));
const date = t => new Date(t).toISOString().slice(0, 10);
const total = values => values.reduce((a, b) => a + b, 0);
const mean = values => total(values) / values.length;
const rounded = x => Number(x.toFixed(8));

async function replay() {
    assert.ok(statSync(inputDirectory).isDirectory());
    const manifest = createHash('sha256');
    for (const path of report.financeFiles) manifest.update(path + '\0').update(readFileSync(resolve(root, path))).update('\0');
    assert.equal(manifest.digest('hex'), report.financeCodeHash, 'Use the model revision named by the sealed report.');
    const { publicReplay, context } = await import('./isolated-runtime.mjs');
    const feeds = publicReplay(inputDirectory);
    feeds.seal();
    const { computeEntForecast } = await import('../../lib/server/ent-trial.ts');
    const rows = [];
    for (const id of measured) {
        const frozen = report.options[id];
        const f = await context.run({now: frozen.observation.checkedAt}, () => computeEntForecast(id, async () => {}));
        assert.equal(f.instrument, id);
        assert.equal(f.model, report.financeModel);
        assert.equal(f.theoryRevision, report.theoryRevision);
        assert.equal(f.confidence.target, target * 100);
        assert.equal(f.marketFingerprint, frozen.tapeHash, 'Market tape differs for ' + id);
        const cases = f.backtest.cases;
        assert.equal(cases.length, frozen.cases);
        const lines = cases.map((c, i) => {
            assert.ok(c.at < c.resolvesAt && c.resolvesAt <= f.referenceAt && c.reference > 0 && c.actual > 0);
            assert.ok(!i || cases[i - 1].resolvesAt <= c.at, 'Overlapping cases for ' + id);
            const line = {instrument: id, targetDate: date(c.resolvesAt)};
            for (const model of models) {
                const {lower, upper, estimate} = c[model];
                assert.ok([lower, upper, estimate].every(Number.isFinite) && 0 < lower && lower <= estimate && estimate <= upper);
                const miss = Math.max(0, lower - c.actual, c.actual - upper);
                line[model] = [(upper - lower) / c.reference, miss / c.reference, Math.abs(estimate - c.actual) / c.actual];
            }
            return line;
        });
        for (const model of models) {
            const calculated = metrics(lines, model), issued = f.backtest[model];
            assert.equal(issued.count, lines.length);
            assert.equal(issued.rangeHits, calculated.hits);
            assert.ok(near(issued.intervalLoss, calculated.intervalScore) && near(issued.mape, calculated.pointMapePercent));
        }
        rows.push(...lines);
    }
    assert.equal(feeds.stats().attemptsOutsideRecording, 0);
    return '[\n' + rows.map(row => '  ' + JSON.stringify(row)).join(',\n') + '\n]\n';
}

function metrics(rows, model) {
    const triples = rows.map(r => r[model]);
    for (const t of triples) assert.ok(t.length === 3 && t.every(x => Number.isFinite(x) && x >= 0) && t[0] > 0);
    const hits = triples.filter(t => t[1] === 0).length;
    return {hits, coveragePercent: 100 * hits / rows.length, meanWidthPercent: 100 * mean(triples.map(t => t[0])),
        intervalScore: mean(triples.map(t => t[0] + (2 / (1 - target)) * t[1])), pointMapePercent: 100 * mean(triples.map(t => t[2]))};
}

function summarize(caseText) {
    const cases = JSON.parse(caseText);
    const byMarket = Map.groupBy(cases, c => c.instrument);
    assert.deepEqual([...byMarket.keys()].sort(), measured);
    const rows = measured.map(instrument => {
        const group = byMarket.get(instrument);
        for (const [i, row] of group.entries()) {
            assert.match(row.targetDate, /^\d{4}-\d{2}-\d{2}$/);
            assert.ok(!i || group[i - 1].targetDate < row.targetDate);
        }
        const frozen = report.options[instrument];
        assert.equal(group.length, frozen.cases);
        assert.equal(group.at(-1).targetDate, frozen.through);
        const row = {instrument, cases: group.length, firstTarget: group[0].targetDate, lastTarget: group.at(-1).targetDate};
        for (const model of models) row[model] = metrics(group, model);
        assert.equal(row.ent.hits, frozen.hits);
        [frozen.pointMapePercent, frozen.matchedMapePercent, frozen.noChangeMapePercent].forEach((value, i) => {
            assert.ok(near(row[models[i]].pointMapePercent, value), 'Published point error differs for ' + instrument);
        });
        return row;
    });
    const averages = {};
    for (const model of models) {
        const values = rows.map(row => row[model]);
        averages[model] = {pooledHits: total(values.map(v => v.hits))};
        for (const key of ['coveragePercent', 'meanWidthPercent', 'intervalScore', 'pointMapePercent']) {
            averages[model][key] = rounded(mean(values.map(v => v[key])));
        }
    }
    function compare(row, key, controls) {
        const a = row.ent[key], b = Math.min(...controls.map(model => row[model][key]));
        return near(a, b) ? 0 : Math.sign(a - b);
    }
    const intervalComparisons = {};
    for (const [label, controls] of Object.entries({matched: ['standard'], unchanged: ['noChange'], bestOfBoth: ['standard', 'noChange']})) {
        const votes = rows.map(row => compare(row, 'intervalScore', controls));
        intervalComparisons[label] = {lower: votes.filter(x => x < 0).length, tied: votes.filter(x => x === 0).length,
            higher: votes.filter(x => x > 0).length};
    }
    const beatsBoth = (row, key) => compare(row, key, ['standard', 'noChange']) < 0;
    const publishedRows = rows.map(row => {
        const published = {...row};
        for (const model of models) {
            published[model] = Object.fromEntries(Object.entries(row[model]).map(([key, value]) => [key, rounded(value)]));
        }
        return published;
    });
    return {schema: 1, sourceDate: report.checkedOn, financeModel: report.financeModel, financeCodeHash: report.financeCodeHash,
        sourceReport: basename(reportPath), sourceReportSha256: hash(inputBytes), theoryRevision: report.theoryRevision,
        sealedReportSourceCaptureThrough: report.replay?.sourceCaptureThrough ?? null,
        caseEvidence: basename(casePath), caseEvidenceSha256: hash(caseText), nominalCoveragePercent: target * 100,
        method: 'Each case records one instrument and resolved target date. Each model triple contains interval width divided by the reference price, distance of the outcome outside the interval divided by the same reference price (zero for a hit), and absolute point error divided by the realized price. The 80% interval score is width plus 10 times the miss distance in those normalized units. Lower scores are better.',
        controls: {standard: 'Regression with the ENT terms removed', noChange: 'Unchanged reference close'},
        aggregation: 'Average within each instrument first, then weight instruments equally. Counts of wins and ties compare unrounded scores. The best-of-both comparison uses the lower loss of the two controls for each instrument.',
        limitation: 'These are retrospective replays. Instruments share closing dates and market shocks. Neither instrument-windows nor distinct closing dates can be assumed independent.',
        offered: Object.keys(report.options).length, scored: rows.length, pairedInstrumentWindows: cases.length,
        distinctClosingDates: new Set(cases.map(c => c.targetDate)).size, averages, intervalComparisons,
        lowerIntervalScoreThanBoth: rows.filter(row => beatsBoth(row, 'intervalScore')).map(row => row.instrument),
        lowerPointAndIntervalLossThanBoth: rows.filter(row => beatsBoth(row, 'pointMapePercent') && beatsBoth(row, 'intervalScore')).map(row => row.instrument),
        instruments: publishedRows};
}

const caseText = mode === 'replay' ? await replay() : readFileSync(casePath, 'utf8');
const summary = summarize(caseText);
if (mode === 'replay') {
    writeFileSync(casePath, caseText);
    writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + '\n');
} else {
    assert.deepEqual(JSON.parse(readFileSync(summaryPath, 'utf8')), summary, 'Published interval results differ from case evidence.');
}
console.log('Verified', summary.scored, 'markets,', summary.pairedInstrumentWindows, 'paired windows and', summary.distinctClosingDates, 'closing dates.');
