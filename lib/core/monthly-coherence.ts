import {entState} from './forecast-evidence.ts';

function familyBalance(blocks:number[],stress:number){
    const [target,...others]=blocks;
    // The existing operator averages its first two arguments as one family.
    // Passing its measured group mean twice preserves that single vote and
    // does not impute a second observation or unmeasured physical liquidity.
    return entState(target,target,stress,others,others.map((_,i)=>String(i)));
}

export type MonthlyObservation = {families:number[]; stress:number};
export type MonthlyPath = (MonthlyObservation|null)[];
const NULL_RUNS=64, BLOCK=2, HALF_LIFE=3;
const retention=2**(-1/HALF_LIFE);
export const monthlyMemoryStep=(prior:number,tau:number,boundary:number)=>
    retention*prior+(1-retention)*Math.tanh(tau-boundary);

/** Shuffle timing across entire families, preserving each family's two-month path.
 * The target's measured price surprise moves with the target's own family. */
export function monthlyNullThreshold(path:MonthlyPath,from:number,through:number){
    const starts:number[]=[];
    for(let j=from;j+BLOCK-1<=through;j++)if(path[j] && path[j+1])starts.push(j);
    if(!starts.length)throw new Error('Missing completed months for the threshold comparison.');
    const n=path[starts[0]]!.families.length;
    let seed=0x4e454e54;
    function pick(){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        return starts[Math.floor(seed/4294967296*starts.length)];
    }
    const maxima:number[]=[];
    for(let run=0;run<NULL_RUNS;run++){
        const shifts=Array.from({length:n},pick);
        let maximum=0;
        for(let t=0;t<BLOCK;t++){
            const families=shifts.map((start,k)=>path[start+t]!.families[k]);
            maximum=Math.max(maximum,familyBalance(families,path[shifts[0]+t]!.stress).tau);
        }
        maxima.push(maximum);
    }
    maxima.sort((a,b)=>a-b);
    const q=(maxima.length-1)*.95,lo=Math.floor(q);
    return Math.max(1+Number.EPSILON,maxima[lo]+(q-lo)*(maxima[lo+1]-maxima[lo]));
}

/** Freeze the training boundary, then calculate signed persistence in time order.
 * A gap restarts memory; a missing external observation never means neutral. */
export function monthlyCoherence(path:MonthlyPath,labels:string[],origin:number,from:number,through:number){
    const threshold=monthlyNullThreshold(path,from,through);
    let memory=0,aboveRun=0,crossings=0,previousAbove:boolean|null=null,previousPersistence=0;
    const features=new Map<number,number[]>();
    for(let i=from;i<=origin;i++){
        const row=path[i];
        if(!row){memory=0;aboveRun=0;previousAbove=null;continue;}
        const {tau}=familyBalance(row.families,row.stress);
        previousPersistence=memory;
        memory=monthlyMemoryStep(memory,tau,threshold);
        const margin=Math.log(tau/threshold),above=tau>=threshold;
        if(i>origin-12 && previousAbove!==null && above!==previousAbove)crossings++;
        aboveRun=above?aboveRun+1:0;
        previousAbove=above;
        features.set(i,[margin,Math.max(0,margin),memory]);
    }
    const present=path[origin]!, state=familyBalance(present.families,present.stress);
    const effects=labels.map((label,k)=>{
        const neutral=present.families.slice();
        neutral[k]=0;
        // Neutralizing the target family also removes that family's price shock.
        const {tau}=familyBalance(neutral,k===0?0:present.stress);
        return {label,tau,change:tau-state.tau};
    });
    effects.sort((a,b)=>Math.abs(b.change)-Math.abs(a.change));
    return {features,receipt:{...state,threshold,margin:state.tau-threshold,persistence:memory,previousPersistence,
        halfLifeMonths:HALF_LIFE,monthsAbove:aboveRun,crossingsLast12:crossings,nullRuns:NULL_RUNS,nullBlockMonths:BLOCK,
        trainingMonths:through-from+1,neutralizedFamily:effects[0],familyScores:labels.map((label,k)=>({label,score:present.families[k]}))}};
}
