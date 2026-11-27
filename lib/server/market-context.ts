import { contextPlan,parseContext,type ContextResearch } from '../core/market-context';
import type { Market } from '../core/forecast-markets';
import { boundedText } from './feeds';

import { additionalSources,feedRecords } from '../core/context-feeds';

export async function researchContext(symbol:Market, now:number,researchSignal?:AbortSignal):Promise<ContextResearch>{
    const local=AbortSignal.timeout(7000);
    const signal=researchSignal?AbortSignal.any([local,researchSignal]):local;
    const plans=contextPlan(symbol,now);
    const term=new URL(plans[0].url).searchParams.get('conditions[term]')!;
    const primary=Promise.all(plans.map(async plan=>{
        const check={source:plan.source,requestUrl:plan.url};
        try {
            const response=await fetch(plan.url,{headers:{Accept:'application/json','User-Agent':'Necessity Research (https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun)'},signal});
            if(!response.ok)throw new Error('Source unavailable');
            const records=parseContext(plan,JSON.parse(await boundedText(response,2_500_000)),now);
            return {records,check:{...check,status:records.length?'available' as const:'empty' as const,count:records.length}};
        } catch {
            return {records:[],check:{...check,status:'unavailable' as const,count:0}};
        }
    }));
    const supplemental=Promise.all(additionalSources(symbol,term).map(async plan=>{
        const check={source:plan.source,requestUrl:plan.url};
        try{
            const response=await fetch(plan.url,{headers:{'User-Agent':'Necessity Research (https://github.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun)',Accept:(plan.format==='govuk'||plan.format==='releases')?'application/json':'application/rss+xml, application/atom+xml, text/xml, */*;q=0.1'},signal});
            if(!response.ok)throw new Error('Source unavailable');
            const records=feedRecords(plan,await boundedText(response,800_000),now);
            return {records,check:{...check,status:records.length?'available' as const:'empty' as const,count:records.length}};
        }catch{return {records:[],check:{...check,status:'unavailable' as const,count:0}};}
    }));
    const searches=(await Promise.all([primary,supplemental])).flat();
    return {checkedAt:now,records:searches.flatMap(s=>s.records),checks:searches.map(s=>s.check)};
}
