import {ENT_BUNDLE} from '../core/ent-bundle.ts';
import {createHash} from 'node:crypto';
import {archivedExternal,economicExternal,economicSnapshotDate} from './economic-external.ts';
import {inflationConsensus} from './inflation-consensus.ts';
import publication from './economic-publication.json' with {type:'json'};
import {economicIndicators,economicOutlook,type AnnualReading} from '../core/economic-outlook.ts';
import {boundedText} from './response-size.ts';
import {societalCountries,type SocietalCountry} from './societal-countries.ts';

type Column={id:string;country:string;url:string;released:string;fingerprint:string;publicationUrl:string;observations:Map<number,number>};
const firstYear=1960;
function sourceUrl(country:string,id:string,lastYear?:number){
    const series='https://api.worldbank.org/v2/country/'+country+'/indicator/'+id;
    return lastYear===undefined?series+'?format=json&per_page=100':
        series+'?source=2&format=json&per_page=100&date='+firstYear+':'+lastYear;
}
function specifications(country:string){
    return [[country,economicIndicators.prices],[country,economicIndicators.production],
        [country,economicIndicators.currency],['WLD',economicIndicators.prices]] as const;
}
function rowsOf(columns:Column[],lastYear:number,external:ReturnType<typeof archivedExternal>):AnnualReading[]{
    const [prices,production,currency,worldwide]=columns.map(c=>c.observations);
    const referenceYear=Math.max(...[...prices.keys()].filter(year=>year<=lastYear));
    return Array.from({length:lastYear-firstYear+1},(_,i)=>{
        const year=firstYear+i;
        return {year,prices:prices.get(year)??null,production:production.get(year)??null,
            currency:currency.get(year)??null,worldwide:worldwide.get(year)??null,
            ...Object.fromEntries(external.map(p=>[p.source.channel,p.values.get(year+Number(p.source.through.slice(0,4))-referenceYear)??null]))};
    });
}
export function archiveColumns(code:SocietalCountry):Column[] {
    return specifications(code).map(([country,id])=>{
        const panel=publication.indicators[id];
        const values=(panel.values as Record<string,(number|null)[]>)[country]??[];
        const observations=new Map<number,number>();
        values.forEach((n,i)=>{if(n!==null)observations.set(publication.firstYear+i,n);});
        return {id,country,observations,released:panel.released,fingerprint:panel.sha256,publicationUrl:panel.url,url:sourceUrl(country,id,publication.lastYear)};
    });
}
export function archivedEconomy(code:SocietalCountry,issueYear:number) {
    return economicOutlook(rowsOf(archiveColumns(code),issueYear-1,archivedExternal(new Date(economicSnapshotDate),code)),issueYear);
}
export async function readEconomicColumn(country:string,id:string,year:number,signal:AbortSignal):Promise<Column>{
    let url=sourceUrl(country,id);
    const request=(url:string,deadline:AbortSignal)=>fetch(url,{signal:deadline,redirect:'manual',headers:{Accept:'application/json'}});
    let response:Response|null;
    try{response=await request(url,AbortSignal.any([signal,AbortSignal.timeout(3_500)]));}
    catch{signal.throwIfAborted();response=null;}
    if(!response||response.status>=500){
        if(response?.body)await response.body.cancel();
        url=sourceUrl(country,id,year-1);
        response=await request(url,signal);
    }
    if(response.status<200||response.status>=300)throw new Error('The annual series could not be read.');
    const raw=await boundedText(response,135000);
    const [meta,records]=JSON.parse(raw);
    if(String(meta?.sourceid)!=='2'||Number(meta?.pages)!==1||Number(meta.page)!==1||!Array.isArray(records)||
        Number(meta.total)!==records.length||!/^\d{4}-\d{2}-\d{2}$/.test(meta.lastupdated))throw new Error('Incomplete annual publication.');
    const released=Date.parse(meta.lastupdated+'T00:00:00Z');
    if(!Number.isFinite(released)||new Date(released).toISOString().slice(0,10)!==meta.lastupdated)throw new Error('Invalid annual publication date.');
    const observations=new Map<number,number>(),seen=new Set<number>();
    for(const r of records){
        const at=Number(r?.date);
        if(r?.countryiso3code!==country||r.indicator?.id!==id||!/^\d{4}$/.test(r.date)||
            at<firstYear||seen.has(at))throw new Error('Unexpected annual observation.');
        seen.add(at);
        // A full WDI series can include the current calendar year. Its value is never a completed annual input.
        if(at>=year)continue;
        if(r.value===null||r.obs_status)continue;
        if(!Number.isFinite(r.value))throw new Error('Unreadable annual value.');
        observations.set(at,r.value);
    }
    return {id,country,url,publicationUrl:url,fingerprint:createHash('sha256').update(raw).digest('hex'),released:meta.lastupdated,observations};
}
async function domesticPublication(code:SocietalCountry,issued:Date,signal:AbortSignal){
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
    return {mode,columns};
}
export async function economicReport(code:SocietalCountry,issued:Date,signal:AbortSignal){
    const started=performance.now(),year=issued.getUTCFullYear();
    const [{mode,columns},panels]=await Promise.all([domesticPublication(code,issued,signal),economicExternal(issued,signal,code)]);
    const outlook=economicOutlook(rowsOf(columns,year-1,panels),year);
    const publicConsensus=await inflationConsensus(code,outlook.targetYear,outlook,issued.getTime(),signal);
    const saudiContext=code==='SAU'&&+issued>=Date.parse('2026-11-29T01:57:52Z')&&+issued<Date.UTC(2026,11,16)
        ?{month:'October 2026',annualChange:1.7,housing:3.5,checked:'2026-11-29',url:'https://datasaudi.sa/en',publisher:'GASTAT via DataSaudi'}:null;
    // Edge clocks can stay fixed between I/O events, even when a calculation does real work.
    const elapsed=Math.round(performance.now()-started);
    return {processingMs:elapsed>0?elapsed:null,theory:{revision:ENT_BUNDLE.revision,
        practicalSha256:'b11e2d0fd80582e93a69255d9c6cae61b6c40d3bb0a24dffcd53a2b654e1659c'},
        saudiContext,externalSources:panels.map(p=>p.source),code,name:societalCountries[code],outlook,publicConsensus,mode,checked:mode==='archive'?publication.downloaded:issued.toISOString().slice(0,10),
        released:columns[0].released,sources:columns.map(({id,country,url,publicationUrl,fingerprint,observations})=>({id,country,url,publicationUrl,fingerprint,years:observations.size}))};
}
export type EconomicReport=Awaited<ReturnType<typeof economicReport>>;
