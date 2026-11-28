import {inflationConsensus} from './inflation-consensus.ts';
import publication from './economic-publication.json' with {type:'json'};
import {economicIndicators,economicOutlook,type AnnualReading} from '../core/economic-outlook.ts';
import {boundedText} from './response-size.ts';
import {societalCountries,type SocietalCountry} from './societal-countries.ts';

type Column={id:string;country:string;url:string;released:string;observations:Map<number,number>};
const firstYear=1960;
function sourceUrl(country:string,id:string,lastYear:number){
    return 'https://api.worldbank.org/v2/country/'+country+'/indicator/'+id+
        '?source=2&format=json&per_page=100&date='+firstYear+':'+lastYear;
}
function specifications(country:string){
    return [[country,economicIndicators.prices],[country,economicIndicators.production],
        [country,economicIndicators.currency],['WLD',economicIndicators.prices]] as const;
}
function rowsOf(columns:Column[],lastYear:number):AnnualReading[]{
    const [prices,production,currency,worldwide]=columns.map(c=>c.observations);
    return Array.from({length:lastYear-firstYear+1},(_,i)=>{
        const year=firstYear+i;
        return {year,prices:prices.get(year)??null,production:production.get(year)??null,
            currency:currency.get(year)??null,worldwide:worldwide.get(year)??null};
    });
}
export function archiveColumns(code:SocietalCountry):Column[] {
    return specifications(code).map(([country,id])=>{
        const panel=publication.indicators[id];
        const values=(panel.values as Record<string,(number|null)[]>)[country]??[];
        const observations=new Map<number,number>();
        values.forEach((n,i)=>{if(n!==null)observations.set(publication.firstYear+i,n);});
        return {id,country,observations,released:panel.released,url:sourceUrl(country,id,publication.lastYear)};
    });
}
export function archivedEconomy(code:SocietalCountry,issueYear:number) {
    return economicOutlook(rowsOf(archiveColumns(code),issueYear-1),issueYear);
}
export async function readEconomicColumn(country:string,id:string,year:number,signal:AbortSignal):Promise<Column>{
    const url=sourceUrl(country,id,year-1);
    const response=await fetch(url,{signal,redirect:'error',headers:{Accept:'application/json'}});
    if(!response.ok)throw new Error('The annual series could not be read.');
    const [meta,records]=JSON.parse(await boundedText(response,135000));
    if(String(meta?.sourceid)!=='2'||Number(meta?.pages)!==1||Number(meta.page)!==1||!Array.isArray(records)||
        Number(meta.total)!==records.length||!/^\d{4}-\d{2}-\d{2}$/.test(meta.lastupdated))throw new Error('Incomplete annual publication.');
    const observations=new Map<number,number>(),seen=new Set<number>();
    for(const r of records){
        const at=Number(r?.date);
        if(r?.countryiso3code!==country||r.indicator?.id!==id||!/^\d{4}$/.test(r.date)||
            at<firstYear||at>=year||seen.has(at))throw new Error('Unexpected annual observation.');
        seen.add(at);
        if(r.value===null||r.obs_status)continue;
        if(!Number.isFinite(r.value))throw new Error('Unreadable annual value.');
        observations.set(at,r.value);
    }
    return {id,country,url,released:meta.lastupdated,observations};
}
export async function economicReport(code:SocietalCountry,issued:Date,signal:AbortSignal){
    const year=issued.getUTCFullYear();
    const signalWithLimit=AbortSignal.any([signal,AbortSignal.timeout(18_000)]);
    let mode:'live'|'archive'='live',columns:Column[];
    try{
        columns=await Promise.all(specifications(code).map(([country,id])=>readEconomicColumn(country,id,year,signalWithLimit)));
        if(new Set(columns.map(c=>c.released)).size!==1||Date.parse(columns[0].released)>issued.getTime()||
            issued.getTime()-Date.parse(columns[0].released)>120*86400000)throw new Error('The publication dates do not match.');
    }catch{
        signal.throwIfAborted();
        const age=issued.getTime()-Date.parse(publication.downloaded);
        if(age<0||age>90*86400000)throw new Error('A current publication is unavailable.');
        mode='archive';columns=archiveColumns(code);
    }
    const outlook=economicOutlook(rowsOf(columns,year-1),year);
    const publicConsensus=await inflationConsensus(code,outlook.targetYear,outlook,issued.getTime(),signal);
    return {code,name:societalCountries[code],outlook,publicConsensus,mode,checked:mode==='archive'?publication.downloaded:issued.toISOString().slice(0,10),
        released:columns[0].released,sources:columns.map(({id,country,url,observations})=>({id,country,url,years:observations.size}))};
}
export type EconomicReport=Awaited<ReturnType<typeof economicReport>>;
