import {isDeepStrictEqual} from 'node:util';
import {createHash} from 'node:crypto';
import {sha256} from '../../lib/core/analysis.ts';
import {researchEvidenceGate} from '../../lib/core/demo-policy.ts';
import {listingCurrency, marketField} from '../../lib/core/forecast-markets.ts';
import {evaluate} from './candidates.mjs';

export function check(valid, message) {
    if (!valid) throw Error(message);
}
export const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export const hash = object => digest(JSON.stringify(object));
const pick = (row, keys) => Object.fromEntries(keys.split(' ').map(k => [k, row[k]]));

// Only the scheduled validator produces these panels. Check the complete public
// receipt here, then discard unrelated article text, request URLs and metadata.
export async function project({receipt, rows}) {
    const {evidenceHash,...body} = receipt;
    check(evidenceHash === await sha256(body), 'Invalid original receipt hash');
    const core = pick(receipt, 'instrument model days referenceAt referencePrice issuedAt maturesAt historyProvider marketFingerprint estimate lower upper comparison state evidenceHash');
    core.sources = receipt.sources.map(s => pick(s,'id domain family provider lag maxDelay mode sign count latest value score retrievedAt fingerprint'));
    core.backtest = pick(receipt.backtest,'ent standard noChange cases rollingOrigins');
    return {receipt:core,rows};
}

export function freeze(panel, measurement, signals, protocol, cutoff) {
    const r = panel.receipt;
    const {instrument, issuedAt, days, referenceAt, maturesAt, historyProvider:venue, evidenceHash:id} = r;
    const gate = researchEvidenceGate(r.backtest,true);
    const obs = measurement.observation;
    check(issuedAt <= cutoff && cutoff < maturesAt && obs.instrument === instrument &&
        obs.referenceAt === referenceAt && obs.referencePrice === r.referencePrice && obs.checkedAt === issuedAt &&
        obs.venue === venue && obs.ratio===r.state.tau && obs.threshold===r.state.threshold && obs.memory===r.state.persistence &&
        measurement.through===new Date(r.backtest.cases.at(-1).resolvesAt).toISOString().slice(0,10) &&
        measurement.receiptHash === id && measurement.tapeHash === r.marketFingerprint &&
        measurement.horizon === days && measurement.jointHits === gate.jointHits &&
        measurement.cases === gate.cases && measurement.hits === r.backtest.ent.rangeHits &&
        measurement.confidenceScore === gate.confidenceScore && measurement.copperEligible === gate.eligible &&
        isDeepStrictEqual(measurement.rollingOrigins,r.backtest.rollingOrigins), 'Public feed and receipt disagree for '+instrument);
    const trial = evaluate(panel,signals);
    const record = {id, protocol, instrument, currency:listingCurrency(instrument), venue, referenceAt, issuedAt, maturesAt, days,
        confidenceScore:gate.confidenceScore,eligible:gate.eligible,models:trial.models};
    return {record, trial};
}

const mean = (rows, pick) => rows.reduce((total,x)=>total+pick(x),0)/rows.length;
const count = (rows, test) => rows.filter(test).length;

function aggregate(rows) {
    const names = [...new Set(rows.flatMap(x=>Object.keys(x.trial.history)))];
    return Object.fromEntries(names.map(name=>{
        const matched = rows.filter(x=>Object.hasOwn(x.trial.history,name));
        const sample = matched.map(x=>x.trial.history[name]);
        const paired = {};
        for (const benchmark of Object.keys(sample[0].paired)) {
            const d = sample.map(x=>x.paired[benchmark]);
            paired[benchmark] = {
                mapeDelta:mean(d,x=>x.mapeDelta), intervalLossDelta:mean(d,x=>x.intervalLossDelta),
                earlyMapeDelta:mean(d,x=>x.earlyMapeDelta), lateMapeDelta:mean(d,x=>x.lateMapeDelta),
                marketsImproved:count(d,x=>x.mapeDelta<0),
                improvedBothHalves:count(d,x=>x.earlyMapeDelta<0 && x.lateMapeDelta<0),
                improvedEveryDeletion:count(d,x=>x.looMaxMapeDelta<0),
                jointHitDeltaPct:100*mean(sample,x=>x.paired[benchmark].jointHitsDelta/x.count)
            };
        }
        const summary = {markets:sample.length,cases:sample.reduce((n,x)=>n+x.count,0),
            mape:mean(sample,x=>x.mape),width:mean(sample,x=>x.width),intervalLoss:mean(sample,x=>x.intervalLoss),
            rangePct:100*mean(sample,x=>x.rangeHits/x.count),jointPct:100*mean(sample,x=>x.jointHits/x.count),paired};
        if (name.startsWith('add_')) {
            summary.control=matched[0].trial.variants[name].control;
            summary.thresholdFlips=count(matched,x=>{
                const a=x.trial.variants[name].state, b=x.panel.receipt.state;
                return (a.tau>=a.threshold)!==(b.tau>=b.threshold);
            });
            summary.directionDisagreements=count(matched,({record:{models:m}})=>
                (m[name].estimate-m.noChange.estimate)*(m.ent.estimate-m.noChange.estimate)<0);
        }
        return [name,summary];
    }));
}

export function historical(items) {
    return {
        interpretation:'Retrieval-vintage diagnostic only. Equal market weight. Negative error delta favors the named model.',
        markets:items.length, eligibleCore:count(items,x=>x.record.eligible),
        exclusions:items.flatMap(x=>x.trial.exclusions.map(reason=>({instrument:x.record.instrument,...reason}))),
        all:aggregate(items),
        byField:Object.fromEntries(['crypto','etfs','equities'].map(field=>
            [field,aggregate(items.filter(x=>marketField(x.record.instrument)===field))]))
    };
}
