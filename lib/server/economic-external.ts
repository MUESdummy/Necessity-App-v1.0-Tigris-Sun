import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import geopoliticalArchive from './gpr-publication.json' with {type:'json'};
import {GPR_FILE,gprMonthKey,gprMonthlyData,gprRegions,type GprRegion} from '../core/geopolitics.ts';
import olderPink from './economic-commodity-history.json' with {type:'json'};
import pinkArchive from '../../public/validation/commodity-pink-sheet-2026-10.json' with {type:'json'};
import fedArchive from '../../public/validation/gold-monthly-macro.json' with {type:'json'};
import {annualChannels,completedAnnualMeans,type ExternalChannel,type ExternalSource} from '../core/economic-evidence.ts';
import {monthKey,monthLabel} from '../core/commodity-model.ts';
import {discoverWorkbook,parsePinkSheet} from '../core/pink-sheet.ts';
import {goldMacroUrl} from '../core/gold-macro.ts';
import {boundedBytes,boundedText} from './response-size.ts';

type Point={month:number;value:number};
type Panel={source:ExternalSource;values:Map<number,number>};
const day=86_400_000;
const sha=(v:string|Uint8Array)=>createHash('sha256').update(v).digest('hex');
function panel(channel:ExternalChannel,provider:string,url:string,fingerprint:string,checked:string,points:Point[],issued:Date):Panel{
    const age=+issued-Date.parse(checked);
    if(!Number.isFinite(age)||age<0||age>90*day||!/^[a-f0-9]{64}$/.test(fingerprint))throw Error('External publication unavailable at issue.');
    const cutoff=monthKey(+issued)-(issued.getUTCDate()<15?2:1);
    const complete=points.filter(p=>p.month<=cutoff);
    const last=complete.at(-1);
    if(!last||monthKey(+issued)-last.month>2)throw Error('External publication has no recent completed month.');
    const values=completedAnnualMeans(complete,last.month);
    return {values,source:{channel,provider,url,fingerprint,retrievedAt:checked,from:monthLabel(complete[0].month),through:monthLabel(last.month),
        monthsInWindow:last.month%12+1,months:complete.length,latest:last.value,unit:annualChannels[channel].unit}};
}
function ratePanel(csv:string,checked:string,fingerprint:string,issued:Date) {
    if(sha(csv)!==fingerprint)throw Error('Monetary release fingerprint mismatch.');
    const [header,...lines]=csv.trim().split(/\r?\n/);
    if(header!=='observation_date,FII10,TWEXBGSMTH,FEDFUNDS')throw Error('Unrecognized FRED columns.');
    const points:Point[]=[];
    for(const line of lines){
        const cells=line.split(','),date=/^(\d{4})-(0[1-9]|1[0-2])-01$/.exec(cells[0]);
        if(!date||cells.length!==4)throw Error('Invalid FRED monthly record.');
        if(cells[3]===''||cells[3]==='.')continue;
        if(!/^-?\d+(\.\d+)?$/.test(cells[3]))throw Error('Invalid effective federal funds rate.');
        points.push({month:Number(date[1])*12+Number(date[2])-1,value:Number(cells[3])});
    }
    return panel('rates','Federal Reserve Board H.15 via FRED',goldMacroUrl,fingerprint,checked,points,issued);
}
type Pink=Pick<typeof pinkArchive,'downloadUrl'|'retrievedAt'|'fingerprint'>&{rows:{month:number;values:{brent:number|null;wheat:number|null}}[]};
function fullPinkArchive():Pink{
    if(olderPink.fingerprint!==pinkArchive.fingerprint||olderPink.downloadUrl!==pinkArchive.downloadUrl||
        olderPink.firstMonth+olderPink.months.length!==pinkArchive.rows[0].month)return pinkArchive;
    const older=olderPink.months.map(([brent,wheat],i)=>({month:olderPink.firstMonth+i,values:{brent,wheat}}));
    return {...pinkArchive,rows:[...older,...pinkArchive.rows]};
}
function commodityPanels(pink:Pink,issued:Date){
    return (['oil','wheat'] as const).map(channel=>{
        const key=channel==='oil'?'brent':'wheat';
        const points=pink.rows.flatMap(r=>{
            // The older workbook column predates the independently documented Brent spot tape.
            if(key==='brent'&&r.month<1987*12+4)return [];
            const value=r.values[key];return typeof value==='number'&&Number.isFinite(value)&&value>0?[{month:r.month,value}]:[];
        });
        return panel(channel,'World Bank Commodity Price Data (Pink Sheet)',pink.downloadUrl,pink.fingerprint,pink.retrievedAt,points,issued);
    });
}
function newsPanel(bytes:Uint8Array,code:string,checked:string,fingerprint:string,issued:Date){
    const region:GprRegion=Object.hasOwn(gprRegions,code)?code as GprRegion:'GLOBAL';
    const end=gprMonthKey(issued),firstWindow=(1985-1960)*12+260;
    if(end<firstWindow)throw Error('Too little verified newspaper history.');
    const readings=new Map<number,number>();
    // The shared reader validates 260-month blocks. Overlap joins must agree.
    for(let until=firstWindow;;until=Math.min(until+240,end)){
        for(const r of gprMonthlyData(bytes,region,until)){
            if(readings.has(r.month)&&readings.get(r.month)!==r.value)throw Error('Inconsistent news release.');
            readings.set(r.month,r.value);
        }
        if(until===end)break;
    }
    const points=[...readings].map(([month,value])=>({month:month+1960*12,value}));
    const p=panel('gpr','Caldara and Iacoviello · '+gprRegions[region],GPR_FILE,fingerprint,checked,points,issued);
    p.source.unit=region==='GLOBAL'?'global index points':'% of articles';
    return p;
}
function archivedNews(issued:Date,code:string){
    if(+issued<Date.parse(geopoliticalArchive.retrievedOn)+day||+issued-Date.parse(geopoliticalArchive.retrievedOn)>90*day)
        throw Error('News release outside the issue window.');
    const bytes=gunzipSync(Buffer.from(geopoliticalArchive.data,'base64'),{maxOutputLength:2_000_000});
    if(bytes.length!==geopoliticalArchive.bytes||sha(bytes)!==geopoliticalArchive.sha256)throw Error('News fingerprint mismatch.');
    return newsPanel(bytes,code,geopoliticalArchive.retrievedOn,geopoliticalArchive.sha256,issued);
}
export const economicSnapshotDate=[pinkArchive.retrievedAt,fedArchive.retrievedAt].sort().at(-1)!;
export function archivedExternal(issued:Date,code='GLOBAL'):Panel[]{
    const panels:Panel[]=[];
    try{panels.push(...commodityPanels(fullPinkArchive(),issued));}catch{/* Source outside its usable dates. */}
    try{panels.push(ratePanel(fedArchive.csv,fedArchive.retrievedAt,fedArchive.sha256,issued));}catch{/* Source outside its usable dates. */}
    try{panels.push(archivedNews(issued,code));}catch{/* Missing or mismatched newspaper release. */}
    return panels;
}
export async function economicExternal(issued:Date,signal:AbortSignal,code:string):Promise<Panel[]>{
    const archived=archivedExternal(issued,code);
    const current=monthKey(+issued)-(issued.getUTCDate()<15?2:1);
    // A checked copy already covering the latest complete month can be reused with its original check date.
    const fresh=(channel:ExternalChannel)=>archived.some(p=>p.source.channel===channel&&p.source.through===monthLabel(current));
    const deadline=AbortSignal.any([signal,AbortSignal.timeout(6_000)]);
    const fetchChecked=async(url:string)=>{
        const r=await fetch(url,{signal:deadline,redirect:'manual'});if(r.status<200||r.status>=300)throw Error('External release unavailable.');return r;
    };
    const jobs:Promise<Panel[]>[]=[];
    if(!fresh('rates'))jobs.push((async()=>{
        const csv=await boundedText(await fetchChecked(goldMacroUrl),160_000);
        return [ratePanel(csv,issued.toISOString(),sha(csv),issued)];
    })());
    if(!fresh('oil')||!fresh('wheat'))jobs.push((async()=>{
        const index=await boundedText(await fetchChecked('https://www.worldbank.org/en/research/commodity-markets'),1_000_000);
        const url=discoverWorkbook(index);
        const bytes=await boundedBytes(await fetchChecked(url),5_000_000);
        return commodityPanels({...parsePinkSheet(bytes,true),downloadUrl:url,retrievedAt:issued.toISOString(),fingerprint:sha(bytes)},issued);
    })());
    if(!fresh('gpr'))jobs.push((async()=>{
        const bytes=await boundedBytes(await fetchChecked(GPR_FILE),2_000_000);
        return [newsPanel(bytes,code,issued.toISOString(),sha(bytes),issued)];
    })());
    const results=await Promise.allSettled(jobs);
    signal.throwIfAborted();
    const best=new Map(archived.map(p=>[p.source.channel,p]));
    for(const r of results)if(r.status==='fulfilled')for(const p of r.value){
        const previous=best.get(p.source.channel);
        if(!previous||p.source.through>=previous.source.through)best.set(p.source.channel,p);
    }
    return [...best.values()];
}
