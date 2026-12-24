/** Date-weighted descriptive comparisons for one frozen protocol. See PROTOCOL.md. */
const fields=['crypto','etfs','equities'];
const controls=['noChange','linear_all','standard','ent'];
const challenger='add_all';
const placebo='add_seismic-control';
const minimum=24;
const mean=(items,fn)=>items.reduce((sum,item)=>sum+fn(item),0)/items.length;

function groupDates(rows) {
    const map=new Map();
    for(const row of rows) {
        if(!map.has(row.maturesAt)) map.set(row.maturesAt,[]);
        map.get(row.maturesAt).push(row.scores);
    }
    return [...map.keys()].sort((a,b)=>a-b).map(t=>map.get(t));
}

// Equal weight per instrument within a target date, equal weight per date within field.
function gain(dates,model,control) {
    if(!dates.length) return null;
    const paired=fn=>mean(dates,rows=>mean(rows,x=>fn(x[model],x[control])));
    const pointGainPctPoints=paired((a,b)=>b.errorPct-a.errorPct);
    const intervalGainPctPoints=paired((a,b)=>b.intervalLossPct-a.intervalLossPct);
    const jointGainPctPoints=100*paired((a,b)=>Number(a.jointHit)-Number(b.jointHit));
    if(![pointGainPctPoints,intervalGainPctPoints,jointGainPctPoints].every(Number.isFinite)) {
        throw new Error('Invalid prospective gain');
    }
    return {pointGainPctPoints,intervalGainPctPoints,jointGainPctPoints,
        meetsDirection:pointGainPctPoints>0 && intervalGainPctPoints>=0 && jointGainPctPoints>=0};
}

function contrast(dates) {
    return dates.length?Object.fromEntries(controls.map(k=>[k,gain(dates,challenger,k)])):null;
}

// For each target date use the earliest reference across all matched instruments.
// Greedy earliest-finish interval scheduling maximizes count of non-overlapping groups.
function disjoint(rows) {
    const start=new Map();
    for(const r of rows) start.set(r.maturesAt,Math.min(start.get(r.maturesAt)??Infinity,r.referenceAt));
    let end=-Infinity,n=0;
    for(const t of [...start.keys()].sort((a,b)=>a-b)) {
        if(start.get(t)>=end) { n++; end=t; }
    }
    return n;
}

function fieldReport(rows) {
    const observed=rows.filter(r=>r.status==='observed');
    const complete=observed.filter(r=>[challenger,...controls].every(k=>Object.hasOwn(r.scores,k)));
    const negative=complete.filter(r=>Object.hasOwn(r.scores,placebo));
    const dates=groupDates(complete), checks=groupDates(negative);
    const split=Math.floor(dates.length/2);
    const disjointWindows=disjoint(complete);
    const pending=rows.filter(r=>r.status==='pending' || (r.status==='withdrawn' && !r.matured)).length;
    return {
        pending,unresolved:rows.length-pending-observed.length,observed:observed.length,
        incomplete:observed.length-complete.length,matched:complete.length,
        distinctMaturities:dates.length,disjointWindows,minimumReached:disjointWindows>=minimum,
        full:contrast(dates),early:split?contrast(dates.slice(0,split)):null,late:split?contrast(dates.slice(split)):null,
        placebo:{matched:negative.length,distinctMaturities:checks.length,
            vsEnt:gain(checks,placebo,'ent'),allVsPlacebo:gain(checks,challenger,placebo)}
    };
}

export function review(results) {
    const unique=new Set();
    const rows=results.filter(r=>r.status!=='repeated');
    for(const r of rows) {
        const key=r.instrument+'/'+r.referenceAt;
        if(unique.has(key) || !fields.includes(r.field) || !Number.isSafeInteger(r.referenceAt)
            || !Number.isSafeInteger(r.maturesAt) || r.maturesAt<=r.referenceAt
            || !['observed','pending','unavailable','revised','withdrawn'].includes(r.status)) {
            throw new Error('Invalid or repeated prospective origin');
        }
        unique.add(key);
        if(r.status==='observed') for(const m of Object.values(r.scores)) {
            if(typeof m.jointHit!=='boolean' || ![m.errorPct,m.intervalLossPct].every(v=>Number.isFinite(v) && v>=0)) {
                throw new Error('Invalid prospective loss');
            }
        }
    }
    const byField=Object.fromEntries(fields.map(field=>[field,fieldReport(rows.filter(r=>r.field===field))]));
    const minimumReached=fields.every(field=>byField[field].minimumReached);
    return {byField,minimumDisjointWindowsPerField:minimum,minimumReached,releaseAllowed:false,
        nextReview:minimumReached?'Require simultaneous block inference and independent confirmation':
            'Collect more complete non-overlapping outcomes in each field'};
}
