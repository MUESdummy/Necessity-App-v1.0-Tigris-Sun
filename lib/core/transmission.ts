import { clip, mean, type DailyFeatures } from './forecast-evidence.ts';

/**
 * Estimate two consecutive, one-observation transmission steps using only prior
 * changes. The slopes describe historical association. No causal identification
 * or probability of the triggering event follows from them.
 */
export function transmissionPath(rows:DailyFeatures[], families:string[], path:readonly string[]) {
    const sample=rows.slice(-253,-1);
    const series=path.map(family=>{
        const indices=families.flatMap((name,i)=>name===family?[i]:[]);
        return indices.length?sample.map(r=>mean(indices.map(i=>r.scores[i]))):[];
    });
    if(series.some(s=>s.length<90))return null;
    const slopes:number[]=[];
    for(let i=1;i<series.length;i++){
        const previous=series[i-1],following=series[i];
        const dx=previous.slice(1,-1).map((v,j)=>v-previous[j]);
        const dy=following.slice(2).map((v,j)=>v-following[j+1]);
        const x=mean(dx),y=mean(dy);
        const variance=mean(dx.map(v=>(v-x)**2));
        if(variance<1e-8)return null;
        const covariance=mean(dx.map((v,j)=>(v-x)*(dy[j]-y)));
        slopes.push(clip(covariance/(variance+.025),1));
    }
    const changes=[-1];
    for(const slope of slopes)changes.push(changes.at(-1)!*slope);
    return {path:[...path],slopes,changes,observations:sample.length-2};
}
