/** Demo copper is a non-transferable research credit, not money. */
export const DEMO_POLICY = 'demo-copper-choice-v2';
export const DEMO_GRANT = 2;
export const DEMO_FLOOR = 70;
export function evidenceGate(score: {count:number;rangeHits:number;toleranceHits:number}) {
    const {count,rangeHits,toleranceHits}=score;
    if(!Number.isSafeInteger(count)||count<1||![rangeHits,toleranceHits].every(h=>Number.isSafeInteger(h)&&h>=0&&h<=count))
        throw new Error('Invalid historical evidence counts.');
    return {cases:count,rangeCoverage:100*rangeHits/count,toleranceCoverage:100*toleranceHits/count,
        eligible:100*rangeHits>=DEMO_FLOOR*count&&100*toleranceHits>=DEMO_FLOOR*count};
}
