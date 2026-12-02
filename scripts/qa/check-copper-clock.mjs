// Run from the checkout with Node 22.13+ and a current directory of public
// provider recordings. Add --capture to fetch missing public inputs for the quote.
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {publicReplay} from './isolated-runtime.mjs';

const [, , folder, symbol, ...flags] = process.argv;
if (!folder || !symbol || flags.some(flag => !['--capture','--trial'].includes(flag))) {
    throw Error('Usage: node --use-env-proxy scripts/qa/check-copper-clock.mjs RECORDINGS_DIRECTORY SYMBOL [--capture] [--trial]');
}
const trial = flags.includes('--trial');
const funding = trial ? 'trial' : 'regular';
const replay = publicReplay(folder);
if (!flags.includes('--capture')) replay.seal();

const {enroll, quote, confirm, wallet, settleDue} = await import('../../lib/server/demo-wallet.ts');
const {advanceCopperResearch} = await import('../../lib/server/demo-research.ts');
const {MIN_COPPER_RESEARCH_MS} = await import('../../lib/core/copper-research.ts');
const {sha256} = await import('../../lib/core/analysis.ts');
const visitor = {userId:'isolated-clock-check', email:'clock-check@example.invalid'};
await enroll(visitor);
const selected = await quote(visitor, symbol, funding);
replay.seal();
console.log(JSON.stringify({symbol, funding, jointHits:selected.jointHits, cases:selected.cases, eligible:selected.eligible}));
assert.equal(selected.funding, funding);
assert.ok(selected.eligible, 'Select a market that meets the current evidence minimum to exercise paid research.');
assert.ok(selected.confidenceScore > 70 && selected.studyCount >= 200 && 100 * selected.studyHits > 70 * selected.studyCount);
assert.equal((await wallet(visitor)).available, 2);
const start = performance.now();
await confirm(visitor, selected.id, 'wallet', funding);
const reserved = await wallet(visitor);
function checkHeld(state) {
    assert.deepEqual([state.available, state.held], trial ? [2,0] : [1,1]);
    assert.deepEqual([state.trialCopper.available,state.trialCopper.held,state.trialCopper.used], trial ? [0,1,0] : [1,0,0]);
}
checkHeld(reserved);
assert.deepEqual([reserved.forecasts.length, reserved.jobs[0].activeResearchMs, reserved.jobs[0].funding], [0, 0, funding]);

let terminal = false;
let lastMinute = -1;
while (performance.now() - start < 15 * 60_000) {
    const step = await advanceCopperResearch(visitor.userId);
    const state = await wallet(visitor);
    const elapsedMs = Math.round(performance.now() - start);
    const receipt = state.forecasts[0]?.forecast;
    const activeMs = receipt?.copperResearch?.activeResearchMs ?? state.jobs[0]?.activeResearchMs;
    const checks = receipt?.copperResearch?.completedChecks ?? state.jobs[0]?.completedChecks;
    const minute = Math.floor(elapsedMs / 60_000);
    if (minute !== lastMinute || step.issued || step.released) {
        console.log(JSON.stringify({symbol, elapsedMs, activeMs, checks, issued:step.issued, released:step.released}));
        lastMinute = minute;
    }
    if (step.issued) {
        assert.ok(elapsedMs >= MIN_COPPER_RESEARCH_MS && activeMs >= MIN_COPPER_RESEARCH_MS);
        assert.equal(receipt.referenceAt, selected.referenceAt);
        assert.equal(receipt.maturesAt, selected.maturesAt);
        assert.equal(receipt.id, selected.id);
        checkHeld(state);
        assert.deepEqual([state.jobs.length, state.forecasts.length, state.forecasts[0].funding], [0,1,funding]);
        const audit=receipt.copperResearch.audit;
        assert.equal(audit?.status,'pass');
        assert.equal(audit.lock.sourceHash,receipt.copperResearch.sourceEvidenceHash);
        const {evidenceHash,...signedFields}=receipt;
        assert.equal(await sha256(signedFields),evidenceHash);
        assert.deepEqual(audit.stages.map(stage=>[stage.stage,stage.status]),[
            ['sources','pass'],['structure','pass'],['stress','pass'],['validation','pass'],
        ]);
        console.log(JSON.stringify({symbol,audit,sourceEvidenceHash:receipt.copperResearch.sourceEvidenceHash}));
        assert.equal(receipt.copperResearch.groups.reduce((n, group) => n + group.runs, 0), checks);
        const full = receipt.copperResearch.groups.find(group => group.family === null);
        assert.ok(full && 100 * full.lowJointHits >= 70 * full.cases);
        assert.deepEqual(await settleDue(1, visitor.userId), {checked:0, verified:0, deferred:0});
        terminal = true;
        break;
    }
    if (step.released) {
        assert.deepEqual([state.available, state.held, state.returnedBeforeIssue, state.forecasts.length], [2,0,trial ? 0 : 1,0]);
        assert.deepEqual([state.trialCopper.available,state.trialCopper.held,state.trialCopper.used], [1,0,0]);
        assert.equal(state.jobs[0].status, 'released');
        console.log(JSON.stringify({reason:state.jobs[0].reason,audit:state.jobs[0].audit}));
        terminal = true;
        break;
    }
    checkHeld(state);
    assert.equal(state.forecasts.length, 0);
    assert.ok(step.runnable > 0 && step.advanced > 0, 'Expected unfinished research to make progress.');
}
assert.ok(terminal, 'Real-clock research did not reach issuance or release within the test budget.');
