/** Public research only. Verify the ledger and pinned model inputs before calling this module. */
import {createHash} from 'node:crypto';
import {DAY} from '../../lib/core/trial.ts';
import {readClosingPrice,withinTwelvePercent} from '../../lib/core/forecast-outcome.ts';
import {VERIFIED_MARKETS,isListedMarket,listingCurrency,marketField} from '../../lib/core/forecast-markets.ts';
import {listingReference,listingMaturity} from '../../lib/core/listing-sessions.ts';
import {boundedBytes} from '../../lib/server/response-size.ts';

const MAX_BYTES = 2_000_000;
const controls = ['ent','standard','noChange'];
const time = x => Number.isSafeInteger(x) && x>0 && x<=8.64e15;
const price = x => Number.isFinite(x) && x>0;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
function requireValid(condition,part) {
    if (!condition) throw new Error('Invalid public forward '+part);
}

function validate(r,now) {
    requireValid(typeof r.id==='string' && /^[a-f0-9]{64}$/.test(r.id),'ID');
    const {instrument,referenceAt,issuedAt,maturesAt,withdrawnAt,confidenceScore} = r;
    requireValid(r.days===15 && [referenceAt,issuedAt,maturesAt].every(time) && referenceAt%DAY===0
        && referenceAt<=issuedAt && issuedAt<=now && issuedAt<maturesAt,'dates');
    requireValid(withdrawnAt==null || (time(withdrawnAt) && withdrawnAt>=issuedAt && withdrawnAt<=now),'withdrawal');
    requireValid(listingCurrency(instrument)===r.currency,'currency');
    const anchor=Math.floor(issuedAt/DAY)*DAY;
    if(isListedMarket(instrument)) {
        requireValid(r.venue==='Yahoo Finance' && listingReference(instrument,anchor)===referenceAt
            && maturesAt===listingMaturity(instrument,referenceAt,15),'listing');
    } else {
        requireValid(VERIFIED_MARKETS.has(instrument) && ['Coinbase Exchange','Kraken'].includes(r.venue)
            && referenceAt===anchor && maturesAt===referenceAt+15*DAY,'exchange');
    }
    requireValid((confidenceScore===null || (Number.isFinite(confidenceScore) && confidenceScore>=0 && confidenceScore<=100))
        && typeof r.eligible==='boolean' && (!r.eligible || confidenceScore>70),'gate');
    requireValid(controls.every(key=>Object.hasOwn(r.models,key)),'controls');
    for(const [name,{lower,estimate,upper}] of Object.entries(r.models)) {
        requireValid(/^[A-Za-z][A-Za-z0-9_.-]{0,100}$/.test(name) && [lower,estimate,upper].every(price)
            && lower<=estimate && estimate<=upper,'forecast');
    }
}

function checkURL(r,sourceUrl) {
    const u=new URL(sourceUrl);
    const endpoint={
        'Yahoo Finance':'https://query1.finance.yahoo.com/v8/finance/chart/'+r.instrument,
        'Coinbase Exchange':'https://api.exchange.coinbase.com/products/'+r.instrument+'-USD/candles',
        Kraken:'https://api.kraken.com/0/public/OHLC',
    }[r.venue];
    requireValid(!u.username && !u.password && !u.hash && u.origin+u.pathname===endpoint,'URL');
}

// Recreate the exact canonical query, including any alternative pair spelling the Kraken parser tried.
async function replay(r,o,now) {
    requireValid(['id','instrument','venue','currency','maturesAt'].every(k=>r[k]===o[k])
        && time(o.requestedAt) && time(o.retrievedAt) && o.requestedAt>=r.maturesAt
        && o.requestedAt<=o.retrievedAt && o.retrievedAt<=now,'receipt identity or time');
    checkURL(r,o.sourceUrl);
    requireValid(typeof o.raw==='string' && Buffer.byteLength(o.raw)<=MAX_BYTES
        && sha(o.raw)===o.sourceSha256 && price(o.close),'source bytes');
    const result=await readClosingPrice(r.instrument,r.venue,r.maturesAt,o.requestedAt,async url=>{
        requireValid(url===o.sourceUrl,'query');
        return JSON.parse(o.raw);
    },r.days);
    requireValid(result.status==='observed' && result.sourceUrl===o.sourceUrl && result.close===o.close,'close');
}

async function checked(records,observations,now) {
    requireValid(time(now) && now<=Date.now() && Array.isArray(records) && Array.isArray(observations)
        && new Set(records.map(r=>r.protocol)).size<=1,'ledger or protocol');
    const origins=new Set(), entries=new Map();
    for (const r of records) validate(r,now);
    const chronological=[...records].sort((a,b)=>a.issuedAt-b.issuedAt || (a.id<b.id?-1:a.id>b.id?1:0));
    for (const r of chronological) {
        requireValid(!entries.has(r.id),'duplicate ID');
        const key=r.instrument+'/'+r.referenceAt;
        const repeated=origins.has(key);
        origins.add(key);
        entries.set(r.id,{r,repeated,withdrawn:r.withdrawnAt!=null && r.withdrawnAt<r.maturesAt,history:[]});
    }
    for (const o of observations) {
        const e=entries.get(o.id);
        requireValid(e && !e.repeated && !e.withdrawn,'receipt origin');
        await replay(e.r,o,now);
        requireValid(e.history.every(p=>p.requestedAt!==o.requestedAt),'duplicate receipt');
        e.history.push(o);
    }
    for (const {history} of entries.values()) history.sort((a,b)=>a.retrievedAt-b.retrievedAt);
    return [...entries.values()];
}

async function capture(r,signal) {
    const {id,instrument,venue,currency,maturesAt}=r;
    const requestedAt=Date.now();
    let receipt;
    const result=await readClosingPrice(instrument,venue,maturesAt,requestedAt,async sourceUrl=>{
        checkURL(r,sourceUrl);
        const response=await fetch(sourceUrl,{signal,redirect:'error',credentials:'omit',cache:'no-store',
            headers:{Accept:'application/json'}});
        if (response.status!==200 || response.url!==sourceUrl || response.redirected
            || !/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||'')) {
            await response.body?.cancel();
            throw new Error('Unverified public source');
        }
        const bytes=await boundedBytes(response,MAX_BYTES);
        const raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
        receipt={id,instrument,venue,currency,maturesAt,requestedAt,retrievedAt:Date.now(),
            sourceUrl,raw,sourceSha256:sha(bytes)};
        return JSON.parse(raw);
    },r.days);
    if (result.status!=='observed') return null;
    receipt.close=result.close;
    await replay(r,receipt,Date.now());
    return receipt;
}

function due({r,repeated,withdrawn,history},now) {
    if (repeated || withdrawn || r.maturesAt>now) return false;
    if (!history.length) return true;
    const first=history[0].retrievedAt, last=history.at(-1).requestedAt;
    return [DAY,7*DAY].some(delay=>last<first+delay && first+delay<=now);
}

export async function resolve(records,previous,now=Date.now()) {
    requireValid(now<=Date.now() && process.env.NODE_TLS_REJECT_UNAUTHORIZED!=='0','collection clock or TLS');
    const entries=await checked(records,previous,now);
    // Rotate priority on each invocation. Permanently unavailable old closes and failed
    // revision checks must not monopolize a bounded request budget.
    const queue=entries.filter(e=>due(e,now)).map(e=>({r:e.r,order:sha(now+'/'+e.r.id)}))
        .sort((a,b)=>a.order<b.order?-1:a.order>b.order?1:0);
    const collected=[], deadline=AbortSignal.timeout(90_000);
    let next=0;
    async function worker() {
        while (next<queue.length && !deadline.aborted) {
            const {r}=queue[next++];
            const o=await capture(r,AbortSignal.any([deadline,AbortSignal.timeout(8_000)]));
            if(o) collected.push(o);
        }
    }
    await Promise.all(Array.from({length:Math.min(queue.length,3)},worker));
    collected.sort((a,b)=>a.requestedAt-b.requestedAt || a.id.localeCompare(b.id));
    return {observations:[...previous,...collected],attempted:next,added:collected.length,
        unavailable:next-collected.length,deferred:queue.length-next};
}

function losses({estimate,lower,upper},close,reference) {
    const inRange=lower<=close && close<=upper;
    const tolerance=withinTwelvePercent(estimate,close);
    const errorPct=Math.abs(estimate-close)/close*100;
    const widthPct=100*(upper-lower)/reference;
    const intervalLossPct=widthPct+1000*Math.max(lower-close,close-upper,0)/reference;
    requireValid([errorPct,widthPct,intervalLossPct].every(Number.isFinite),'loss');
    return {errorPct,widthPct,intervalLossPct,inRange,tolerance,jointHit:inRange && tolerance};
}

function evaluate({r,repeated,withdrawn,history},now) {
    const {id,instrument,referenceAt,issuedAt,maturesAt,confidenceScore,eligible,withdrawnAt}=r;
    const closes=[...new Set(history.map(o=>o.close))];
    const status=repeated?'repeated':withdrawn?'withdrawn':maturesAt>now?'pending':
        closes.length===0?'unavailable':closes.length>1?'revised':'observed';
    const row={id,instrument,field:marketField(instrument),referenceAt,issuedAt,maturesAt,
        confidenceScore,eligible,withdrawnAt:withdrawnAt??null,matured:maturesAt<=now,status,closes};
    if (status==='observed') {
        row.scores=Object.fromEntries(Object.entries(r.models).map(([k,m])=>
            [k,losses(m,closes[0],r.models.noChange.estimate)]));
    }
    return row;
}

const count=(rows,fn)=>rows.filter(fn).length;
const mean=(rows,fn)=>rows.reduce((sum,x)=>sum+fn(x),0)/rows.length;
const observed=x=>x.status==='observed';
function summarize(rows,now) {
    const resolved=rows.filter(observed);
    const rated=resolved.filter(x=>x.confidenceScore!==null);
    const n=resolved.length;
    const considered=rows.filter(x=>x.maturesAt<=now && x.status!=='repeated').length;
    const hits=count(resolved,x=>x.scores.ent.jointHit);
    return {observed:n,unresolved:considered-n,jointHits:hits,jointHitPct:n?100*hits/n:null,
        meanConfidenceScore:rated.length?mean(rated,x=>x.confidenceScore):null,
        worstCasePct:considered?100*hits/considered:null,bestCasePct:considered?100*(hits+considered-n)/considered:null};
}

function bands(rows,now) {
    const bins=[
        ['[0,50)',x=>x!==null && x<50],['[50,70]',x=>x!==null && x>=50 && x<=70],
        ['(70,100]',x=>x>70],['unscored',x=>x===null]
    ];
    return bins.map(([band,match])=>({band,...summarize(rows.filter(r=>match(r.confidenceScore)),now)}));
}

// Number of disjoint time windows across all instruments. Even these windows can be dependent.
function disjoint(rows) {
    let n=0,end=-Infinity;
    for (const r of [...rows].sort((a,b)=>a.maturesAt-b.maturesAt)) {
        if(r.referenceAt>=end) { n++; end=r.maturesAt; }
    }
    return n;
}

function compare(rows) {
    const names=new Set(rows.flatMap(x=>Object.keys(x.scores)));
    return Object.fromEntries([...names].map(name=>{
        const cohort=rows.filter(x=>Object.hasOwn(x.scores,name)).map(row=>row.scores);
        function versus(k) {
            const paired=cohort.filter(x=>Object.hasOwn(x,k));
            if(!paired.length) return null;
            const mapeDelta=mean(paired,x=>x[name].errorPct-x[k].errorPct);
            const wins=count(paired,x=>x[k].errorPct>x[name].errorPct);
            const ties=count(paired,x=>x[k].errorPct===x[name].errorPct);
            return {benchmark:k,n:paired.length,mapeDelta,improvementPctPoints:-mapeDelta,
                intervalLossImprovementPctPoints:mean(paired,x=>x[k].intervalLossPct-x[name].intervalLossPct),
                wins,ties,losses:paired.length-wins-ties};
        }
        return [name,{n:cohort.length,mapePct:mean(cohort,x=>x[name].errorPct),
            coveragePct:100*mean(cohort,x=>Number(x[name].inRange)),
            jointHitPct:100*mean(cohort,x=>Number(x[name].jointHit)),
            meanWidthPct:mean(cohort,x=>x[name].widthPct),
            meanIntervalLossPct:mean(cohort,x=>x[name].intervalLossPct),
            vsNoChange:versus('noChange'),vsStandard:versus('standard'),vsEnt:versus('ent'),
            ...(name.startsWith('add_')?{vsMatchedLinear:versus('linear_'+name.slice(4))}:{})}];
    }));
}

export async function score(records,observations,now=Date.now()) {
    const entries=await checked(records,observations,now);
    const results=entries.map(e=>evaluate(e,now));
    const resolved=results.filter(observed);
    const statuses=['observed','pending','unavailable','withdrawn','repeated','revised'];
    const counts=Object.fromEntries(statuses.map(k=>[k,count(results,r=>r.status===k)]));
    const byField=Object.fromEntries([...new Set(results.map(r=>r.field))].map(field=>{
        const rows=results.filter(r=>r.field===field);
        return [field,{...summarize(rows,now),confidenceBands:bands(rows,now),comparison:compare(rows.filter(observed))}];
    }));
    return {asOf:now,counts,results,comparison:compare(resolved),confidenceBands:bands(results,now),
        eligible:summarize(results.filter(r=>r.eligible),now),byField,
        distinctMaturities:new Set(resolved.map(x=>x.maturesAt)).size,disjointWindows:disjoint(resolved),
        interpretation:'Descriptive only. Confidence scores are gate statistics. The interval target is 80%. Time windows and instruments may be dependent.'};
}
