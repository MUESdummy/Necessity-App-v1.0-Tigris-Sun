import type { GprRegion } from '../core/geopolitics.ts';
import { boundedText } from './response-size.ts';
import publication from './shipping-wdi-publication.json' with {type:'json'};

const indicators=[
    {id:'NE.TRD.GNFS.ZS',title:'Imports and exports as a share of the economy',meaning:'This compares the value of trade with the size of the economy. It helps explain exposure to shipping disruptions.'},
    {id:'FP.CPI.TOTL.ZG',title:'Annual change in consumer prices',meaning:'Higher delivery costs can eventually affect household prices. This yearly reading does not isolate the effect of shipping.'},
] as const;
type Indicator=typeof indicators[number]['id'];
export type RegionalContext={title:string;url:string;year:number|null;value:number|null;meaning:string;archivedRelease?:string};

function latestPublished(country:string,id:Indicator,now:Date) {
    const series=publication.series[id];
    const release=Date.parse(series.released+'T00:00:00Z'),checked=Date.parse(publication.checked+'T00:00:00Z');
    if(!(release<=checked && checked<=+now && +now-release<=120*86400_000))return null;
    const observations=(series.values as Record<string,number[][]>)[country]??[];
    const year=now.getUTCFullYear();
    const reading=observations.filter(([at,value])=>Number.isInteger(at)&&at>=year-5&&at<year&&Number.isFinite(value))
        .sort(([a],[b])=>b-a)[0];
    return reading?{year:reading[0],value:reading[1],url:series.url,archivedRelease:series.released}:null;
}

export async function regionalContext(region:GprRegion|'PAN',now:Date,signal:AbortSignal):Promise<RegionalContext[]>{
    const country=region==='GLOBAL'?'WLD':region;
    return Promise.all(indicators.map(async ({id,title,meaning})=>{
        const year=now.getUTCFullYear(),url='https://api.worldbank.org/v2/country/'+country+'/indicator/'+id+'?format=json&date='+(year-5)+':'+(year-1)+'&per_page=10';
        const base={title,url,meaning,year:null,value:null};
        try{
            const response=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(18_000)]),headers:{Accept:'application/json'}});
            if(!response.ok)throw new Error('World Bank series unavailable');
            const [meta,rows]=JSON.parse(await boundedText(response,64_000));
            const release=Date.parse(meta?.lastupdated+'T00:00:00Z');
            if(meta?.sourceid!=='2'||Number(meta.page)!==1||Number(meta.pages)!==1||!Array.isArray(rows)||rows.length!==Number(meta.total)||
                !Number.isFinite(release)||release>+now||+now-release>120*86400_000)throw new Error('Incomplete World Bank release');
            const years=new Set<number>();
            let latest:{year:number;value:number}|null=null;
            for(const r of rows){
                const at=Number(r?.date);
                if(r?.indicator?.id!==id||r.countryiso3code!==country||!/^\d{4}$/.test(r.date)||at<year-5||at>=year||years.has(at))throw new Error('Unexpected annual observation');
                years.add(at);
                if(r.value===null||r.obs_status)continue;
                if(!Number.isFinite(r.value))throw new Error('Invalid annual measurement');
                if(!latest||at>latest.year)latest={year:at,value:r.value};
            }
            return {...base,...latest};
        }catch{
            return signal.aborted?base:{...base,...latestPublished(country,id,now)};
        }
    }));
}
