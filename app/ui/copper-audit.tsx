import type {CopperAudit} from '@/lib/core/copper-audit';

const titles={sources:'Source and time integrity',structure:'Structural threshold and memory',stress:'Cross-field stress tests',validation:'Chronological validation and controls'};
const statusLabel={pass:'Passed',abstain:'Withheld', 'not-run':'Not completed'};
const metrics:Record<string,string>={
    priceObservations:'Price observations',alignedRows:'Aligned input dates',domains:'Evidence domains including price',externalFamilies:'External signal families',excludedSources:'Excluded sources',
    support:'Support indicator',disruption:'Disruption indicator',ratio:'Support/disruption ratio',threshold:'Calibrated threshold',memory:'Persistence state',memoryHalfLifeObservations:'Memory half-life (observations)',
    familiesNeutralized:'Families tested separately',conditionalPaths:'Lagged association paths',lowestPerturbedEstimate:'Lowest perturbed estimate',highestPerturbedEstimate:'Highest perturbed estimate',
    heldOutCloses:'Held-out closes',heldOutRangeHits:'Closes within the range',heldOutToleranceHits:'Closes within 12% of the estimate',jointHits:'Closes meeting both criteria',lowestFullReplayJointHits:'Minimum joint hits in full-data replays',
    entPriceErrorPct:'ENT mean absolute percentage error (%)',matchedPriceErrorPct:'Model without ENT error (%)',unchangedPriceErrorPct:'Unchanged close error (%)',
};
export function CopperAuditResult({audit}:{audit:CopperAudit}){
    return <section aria-label="Four-stage ENT research audit">
        <h3>Four-stage ENT research audit</h3>
        {!audit.stages.some(s=>s.detail===audit.reason)&&<p>{audit.reason}</p>}
        <ol>{audit.stages.map(stage=><li key={stage.stage}><strong>{titles[stage.stage]} · {statusLabel[stage.status]}</strong>
            <p>{stage.detail}</p>
            {stage.metrics&&<details><summary>Measurements</summary><dl>{Object.entries(stage.metrics).map(([key,value])=><div key={key}>
                <dt>{metrics[key]??key}</dt><dd>{value.toLocaleString('en-US',{maximumFractionDigits:5})}</dd></div>)}</dl></details>}
        </li>)}</ol>
        {audit.lock&&<details><summary>Frozen evidence fingerprints (SHA-256)</summary>
            <p>Quoted source receipt</p><code className="hash-value">{audit.lock.sourceHash}</code>
            <p>Model input matrix</p><code className="hash-value">{audit.lock.panelHash}</code></details>}
    </section>;
}
