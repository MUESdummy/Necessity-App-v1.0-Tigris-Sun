import type { GprRegion } from '../core/geopolitics.ts';
import { boundedText } from './response-size.ts';

export type RegionalContext = {title:string; url:string; year:number|null; value:number|null; meaning:string};
export async function regionalContext(region:GprRegion,now:Date,signal:AbortSignal):Promise<RegionalContext[]>{
    const country=region==='GLOBAL'?'WLD':region;
    const indicators=[
        {id:'NE.TRD.GNFS.ZS',title:'Trade in goods and services (% of GDP)',meaning:'Imports and exports measure exposure to disruption. A high trade share alone gives neither the direction nor the size of a future shock.'},
        {id:'FP.CPI.TOTL.ZG',title:'Consumer inflation (annual %)',meaning:'Energy and shipping disruptions can reach consumer prices. An annual observation cannot identify the cause of a monthly news change.'},
    ];
    return Promise.all(indicators.map(async ({id,title,meaning})=>{
        const year=now.getUTCFullYear(), url='https://api.worldbank.org/v2/country/'+country+'/indicator/'+id+'?format=json&date='+(year-5)+':'+(year-1)+'&per_page=10';
        const base={title,url,meaning,year:null,value:null};
        try{
            const response=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(6500)])});
            if(!response.ok)return base;
            const data=JSON.parse(await boundedText(response,64_000));
            if(!Array.isArray(data)||!Array.isArray(data[1]))return base;
            const row=data[1].filter((r:{countryiso3code:string;indicator?:{id:string};date:string;value:number})=>r?.indicator?.id===id&&r.countryiso3code===country&&/^\d{4}$/.test(r.date)&&+r.date>=year-5&&+r.date<year&&Number.isFinite(r.value)).sort((a:{date:string},b:{date:string})=>+b.date-+a.date)[0];
            return row?{title,url,meaning,year:Number(row.date),value:Number(row.value)}:base;
        }catch{return base;}
    }));
}
