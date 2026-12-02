/** Free 15-calendar-day public benchmark outlooks. Each historical target window is disjoint. */
const DAY_MS = 86_400_000;
const WINDOW = 15;
const SELECTION = 32;
const CALIBRATION = 48;
const MAX_OBSERVATION_GAP = 7;
const MAX_PUBLICATION_LAG = 14;

export const stressSeries = {
    DCOILBRENTEU: {name:'Brent crude oil', unit:'USD/barrel', source:'EIA via FRED'},
    DGS10: {name:'US 10-year Treasury yield', unit:'%', source:'Federal Reserve Board via FRED'},
    DEXUSEU: {name:'Euro exchange rate', unit:'USD per EUR', source:'Federal Reserve Board via FRED'},
} as const;
export type StressSeriesId = keyof typeof stressSeries;
type Observation = {day:number; value:number};
export const utcDay = (ms:number) => Math.floor(ms/DAY_MS);
export const dayLabel = (day:number) => new Date(day*DAY_MS).toISOString().slice(0,10);
export const stressDataURL = (id:StressSeriesId) => 'https://fred.stlouisfed.org/graph/fredgraph.csv?id='+id+'&cosd=2010-01-01';

export function stressObservations(csv:string, id:StressSeriesId, issue:number):Observation[] {
    const lines=csv.trim().split(/\r?\n/);
    if(lines.shift()!=='observation_date,'+id)throw Error('Unexpected series identity');
    const rows:Observation[]=[];
    let prior=-Infinity;
    for(const line of lines){
        const parts=line.split(',');
        if(parts.length!==2||!/^\d{4}-\d\d-\d\d$/.test(parts[0]))throw Error('Unexpected observation');
        const day=utcDay(Date.parse(parts[0]+'T00:00:00Z'));
        if(!Number.isFinite(day)||dayLabel(day)!==parts[0]||day<=prior)throw Error('Invalid observation date');
        prior=day;
        if(day>=issue||parts[1]===''||parts[1]==='.')continue;
        if(!/^-?\d+(\.\d+)?$/.test(parts[1]))throw Error('Invalid observation value');
        const value=Number(parts[1]);
        if(!Number.isFinite(value)||(id==='DEXUSEU'&&value<=0))throw Error('Invalid benchmark reading');
        rows.push({day,value});
    }
    return rows;
}

function quantile(values:number[], fraction:number) {
    const sorted=[...values].sort((a,b)=>a-b);
    const index=(sorted.length-1)*fraction, i=Math.floor(index);
    return sorted[i]+(index-i)*(sorted[Math.ceil(index)]-sorted[i]);
}

export function estimateGlobalIndicator(id:StressSeriesId, rows:Observation[], issue:number) {
    const latest=rows.at(-1);
    if(!latest||!Number.isInteger(issue)||latest.day>=issue||issue-latest.day>MAX_PUBLICATION_LAG)
        throw Error('A recent completed observation is required');
    const lagDays=issue-latest.day;
    const first=rows[0].day;
    // A holiday can shift the latest close, but a long gap never becomes a made-up observation.
    const values=new Float64Array(issue-first+1).fill(NaN);
    for(const {day,value} of rows)values[day-first]=value;
    function close(day:number) {
        for(let d=day; d>=Math.max(first,day-MAX_OBSERVATION_GAP);d--){
            if(Number.isFinite(values[d-first]))return values[d-first];
        }
        return NaN;
    }
    function features(origin:number) {
        const cutoff=origin-lagDays;
        const closes=Array.from({length:25},(_,k)=>close(cutoff-k*WINDOW));
        if(!closes.every(Number.isFinite))return null;
        const changes=closes.slice(0,-1).map((x,k)=>x-closes[k+1]);
        const recent=changes.slice(0,4), step=quantile(recent,.5);
        const threshold=quantile(changes.slice(4).map(Math.abs),.75);
        const consistent=recent.filter(x=>Math.sign(step)===Math.sign(x)).length>=3;
        const active=consistent&&Math.abs(step)>threshold;
        return {baseline:closes[0],candidate:closes[0]+(active?step:0),active,changeOver60Days:closes[0]-closes[4]};
    }
    type Trial={end:number; actual:number; baseline:number; candidate:number; residual?:number};
    const trials:Trial[]=[];
    const scored:{inside:boolean; error:number; baselineError:number; candidateError:number; end:number}[]=[];
    function predict(feature:NonNullable<ReturnType<typeof features>>,origin:number) {
        // A past target cannot influence a rule or interval until its final reading could have arrived.
        const resolved=trials.filter(t=>t.end<=origin-lagDays);
        const selection=resolved.slice(-SELECTION);
        const loss=(key:'baseline'|'candidate')=>selection.reduce((s,t)=>s+Math.abs(t.actual-t[key]),0);
        const useThreshold=selection.length===SELECTION && loss('candidate')<loss('baseline');
        const estimate=useThreshold?feature.candidate:feature.baseline;
        const errors=resolved.filter(t=>t.residual!==undefined).slice(-CALIBRATION).map(t=>t.residual!);
        const band=errors.length===CALIBRATION?{lower:estimate+quantile(errors,.1),upper:estimate+quantile(errors,.9)}:null;
        return {estimate,band,useThreshold,selected:selection.length===SELECTION};
    }
    const maxSteps=Math.floor((issue-first)/WINDOW);
    for(let step=maxSteps;step>=1;step--){
        const origin=issue-step*WINDOW,end=origin+WINDOW;
        if(end>issue-lagDays)continue;
        const feature=features(origin),actual=close(end);
        if(!feature||!Number.isFinite(actual))continue;
        const forecast=predict(feature,origin),residual=actual-forecast.estimate;
        if(forecast.band)scored.push({inside:actual>=forecast.band.lower&&actual<=forecast.band.upper,
            error:Math.abs(residual),baselineError:Math.abs(actual-feature.baseline),
            candidateError:Math.abs(actual-feature.candidate),end});
        trials.push({end,actual,baseline:feature.baseline,candidate:feature.candidate,
            residual:forecast.selected?residual:undefined});
    }
    if(scored.length<200)throw Error('Fewer than 200 resolved 15-day forecast windows');
    const feature=features(issue);
    if(!feature)throw Error('The recent comparison history is incomplete');
    const forecast=predict(feature,issue);
    if(!forecast.band)throw Error('Insufficient calibration history');
    const meanError=(key:'error'|'baselineError'|'candidateError')=>scored.reduce((s,x)=>s+x[key],0)/scored.length;
    return {...stressSeries[id],id,url:'https://fred.stlouisfed.org/series/'+id,observedDate:dayLabel(latest.day),
        latest:latest.value,estimate:forecast.estimate,...forecast.band,cases:scored.length,
        hits:scored.filter(x=>x.inside).length,mae:meanError('error'),baselineMae:meanError('baselineError'),
        candidateMae:meanError('candidateError'),thresholdActive:feature.active,changeOver60Days:feature.changeOver60Days,
        lagDays,firstTest:dayLabel(scored[0].end),lastTest:dayLabel(scored.at(-1)!.end),
        selectedMethod:forecast.useThreshold?'threshold' as const:'persistence' as const,
        method:forecast.useThreshold&&feature.active?'The recent change was persistent and exceeded the historical threshold. The forecast adds the median of the last four 15-day changes.':
            forecast.useThreshold?'The threshold rule won the recent comparison. The latest change did not cross its threshold, so the forecast holds the latest reading.':
            'Holding the last reading did at least as well on the preceding 32 resolved comparisons.'};
}
