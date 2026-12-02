/** Score the historical event used by the copper eligibility contract: the
 * close lands in the published interval AND within 12% of the point estimate. */
export const COPPER_CONFIDENCE_FLOOR = 70;
export const MIN_COPPER_STUDIES = 200;
export const ONE_SIDED_95_Z = 1.6448536269514722;

type Counts = {count:number; jointHits:number};

function valid(count:number,hits:number) {
    return Number.isSafeInteger(count) && count>0 &&
        Number.isSafeInteger(hits) && hits>=0 && hits<=count;
}

/** Nominal one-sided Wilson bound on disjoint outcome windows. A dated market
 * sample can still have serial dependence and differ from future conditions. */
export function copperConfidence(jointHits:number,cases:number,rollingOrigins?:Counts) {
    const validRolling=!!rollingOrigins&&valid(rollingOrigins.count,rollingOrigins.jointHits);
    const studyCount=validRolling?rollingOrigins.count:0;
    const studyHits=validRolling?rollingOrigins.jointHits:0;
    if(!valid(cases,jointHits)||studyCount<MIN_COPPER_STUDIES)
        return {confidenceScore:null,eligible:false,studyCount,studyHits};
    const p=jointHits/cases,z2=ONE_SIDED_95_Z**2;
    const score=100*Math.max(0,(p+z2/(2*cases)-ONE_SIDED_95_Z*Math.sqrt((p*(1-p)+z2/(4*cases))/cases))/(1+z2/cases));
    return {confidenceScore:score,eligible:score>COPPER_CONFIDENCE_FLOOR &&
        100*studyHits>COPPER_CONFIDENCE_FLOOR*studyCount,studyCount,studyHits};
}
