import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {dayLabel,estimateGlobalIndicator,stressDataURL,stressObservations,stressSeries,utcDay,type StressSeriesId} from '../core/global-stress.ts';
import {boundedText} from './response-size.ts';
import {withinResearchBudget} from './research-deadline.ts';
import archive from './global-stress-publication.json' with {type:'json'};

type Indicator=ReturnType<typeof estimateGlobalIndicator>&{publication:'publisher'|'dated archive';sourceCheckedAt:string};
export type GlobalStressReport={issuedAt:string; start:string; end:string; indicators:Indicator[]; unavailable:string[]};

async function loadIndicator(id:StressSeriesId,now:number,request:typeof fetch):Promise<Indicator> {
    const issue=utcDay(now);
    const calculate=(text:string)=>estimateGlobalIndicator(id,stressObservations(text,id,issue),issue);
    try {
        const csv=await withinResearchBudget(8_000,async signal=>{
            const res=await request(stressDataURL(id),{signal,cache:'no-store'});
            if(!res.ok)throw Error('Publisher unavailable');
            return boundedText(res,550_000);
        },()=>Error('Publisher exceeded the time limit'));
        return {...calculate(csv),publication:'publisher',sourceCheckedAt:new Date(now).toISOString()};
    }catch{
        const retrieved=Date.parse(archive.retrievedAt);
        if(retrieved>now||now-retrieved>7*86_400_000)throw Error('No recent verified edition');
        const item=archive.series[id],bytes=gunzipSync(Buffer.from(item.data,'base64'),{maxOutputLength:550_000});
        if(bytes.byteLength!==item.bytes||createHash('sha256').update(bytes).digest('hex')!==item.sha256)throw Error('Archive mismatch');
        return {...calculate(bytes.toString('utf8')),publication:'dated archive',sourceCheckedAt:archive.retrievedAt};
    }
}
export async function globalStressOutlook(now=Date.now(),request:typeof fetch=fetch):Promise<GlobalStressReport> {
    const issue=utcDay(now),ids=Object.keys(stressSeries) as StressSeriesId[];
    const results=await Promise.allSettled(ids.map(id=>loadIndicator(id,now,request)));
    const indicators:Indicator[]=[],unavailable:string[]=[];
    results.forEach((r,i)=>{if(r.status==='fulfilled')indicators.push(r.value);else unavailable.push(stressSeries[ids[i]].name);});
    if(!indicators.length)throw Error('No indicator has recent data and 200 resolved target windows.');
    return {issuedAt:new Date(now).toISOString(),start:dayLabel(issue+1),end:dayLabel(issue+15),indicators,unavailable};
}
