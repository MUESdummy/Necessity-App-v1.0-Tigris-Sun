import {isMarket,isListedMarket,listing,type Market} from '../core/forecast-markets';
import {readMarketTrade} from '../core/ticker-market';
import {evidenceCache} from '../core/evidence-cache';
import archivedMarket from '../../public/validation/market-accuracy-2026-12-02.json' with {type:'json'};
import {marketStatusURL,measuredCloseUrl} from '../core/market-monitoring';
import {readPublicFeed} from './market-monitoring';
import {boundedText} from './response-size';
import {HttpError} from './http';
import {withinResearchBudget} from './research-deadline';
import type {EvidenceReading,EvidenceSnapshot} from '../core/research-ticker';
import {eventTargets,type EventTarget} from '../core/event-count';
import {catalogURL,parseCatalog} from './event-data';
import {verifiedShippingPublication} from './shipping-data';
import {runMetWeather} from './met-weather';
import {shippingRoutes,type ShippingRoute} from '../core/shipping';
import {parseShipping,shippingURL} from './shipping-observations';
import {economicIndicators} from '../core/economic-outlook';
import {societalCountries,type SocietalCountry} from './societal-countries';
import {archiveColumns,readEconomicColumn} from './economic-source';
import {commodityTargets,isCommodity,monthLabel} from '../core/commodity-model';
import {resolveCommodityPanel} from '../core/commodity-archive';
import {currentPanel} from './commodity-data';
import {publishedPhases} from '../core/lunar-calendar';
import {skySources,monthIndex} from '../core/sky';
import {parseSunspotCSV} from './sky-data';
import {weatherLocation,weatherLocations} from '../core/weather';
import {currentWeatherWeek,readDailyCopy,validatedDailyReceipt} from './weather-data';
import weatherCopy from './weather-publication.json' with {type:'json'};

const day=86400000;
const date=(n:number)=>new Date(n).toISOString().slice(0,10);
async function sourceText(url:string|URL,signal:AbortSignal,limit:number){
    const res=await fetch(url,{signal,redirect:'manual',cache:'no-store'});
    if(!res.ok)throw Error('Publisher unavailable.');
    return boundedText(res,limit);
}
const invalid=()=>new HttpError(400,'Choose a supported prediction subject.');
type Observations={readings:EvidenceReading[];note?:string};
async function market(target:Market,signal:AbortSignal):Promise<Observations>{
    const [trade,publication]=await Promise.allSettled([
        readMarketTrade(target,async(url,deadline)=>JSON.parse(await sourceText(url,deadline,96_000)),signal),
        readPublicFeed(),
    ]);
    const readings:EvidenceReading[]=[];
    if(trade.status==='fulfilled')readings.push(trade.value);
    const feed=publication.status==='fulfilled'?publication.value:null;
    const candidate=feed?.markets[target]?.lastMeasured;
    const latest=candidate&&candidate.financeCodeHash===feed?.financeCodeHash?candidate:null;
    const archived=archivedMarket.options[target as keyof typeof archivedMarket.options];
    const row=latest??(archived&&'observation' in archived&&archived.observation.checkedAt<=Date.now()?archived:null);
    if(row){
        const o=row.observation;
        const unit=isListedMarket(target)?listing(target).currency:'USD';
        readings.push({label:'Last measured close',value:new Intl.NumberFormat('en',{style:'currency',currency:unit,maximumFractionDigits:o.referencePrice<1?8:2}).format(o.referencePrice),
            period:o.barDate,source:o.venue,url:measuredCloseUrl(target,o)});
        const editionURL=latest?marketStatusURL:'https://enecessity.io/validation/market-accuracy-2026-12-02.json';
        readings.push({label:'Historical copper evidence',value:row.rollingOrigins.count+' forecast starts · '+
            (typeof row.confidenceScore==='number'?Math.floor(row.confidenceScore*10)/10+'% conservative score':'insufficient for a copper score'),
            period:new Date(o.checkedAt).toISOString(),source:'Published research',url:editionURL});
        if(typeof o.ratio==='number'&&Number.isFinite(o.ratio)&&typeof o.threshold==='number'&&o.threshold>0)
            readings.push({label:'Last measured ENT ratio',value:o.ratio.toFixed(2)+' (threshold '+o.threshold.toFixed(2)+')',
                period:o.barDate,source:'Published research',url:editionURL});
    }
    if(!readings.length)throw Error('No market evidence available.');
    if(trade.status==='rejected')return {readings,note:'The live price is unavailable. Showing the last published research checks.'};
    const ageDays=Math.floor((Date.now()-Date.parse(trade.value.period))/day);
    return {readings,note:ageDays>0?'The latest price supplied is '+ageDays+(ageDays===1?' day':' days')+' old. Historical checks follow the research publication schedule.':
        'Prices may be delayed. Historical checks update with the next research edition.'};
}
async function observe(p:URLSearchParams,now:number,signal:AbortSignal):Promise<Observations>{
    const kind=p.get('kind'),target=p.get('target')??'';
    if(kind==='market'&&isMarket(target))return market(target,signal);
    if(kind==='weather'){
        const place=weatherLocation(target,p.get('lat'),p.get('lon'));
        if(!place)throw invalid();
        const pair=(data:Awaited<ReturnType<typeof currentWeatherWeek>>,mode:'current'|'published')=>{
            const d=data.selection.days[0];
            const readings=[{model:'ECMWF IFS',high:d.european},{model:'NOAA GFS',high:d.american}].map(({model,high})=>({
                label:model+' forecast high',value:high+' °C',period:d.date,source:model+' via Open-Meteo',url:data.record.forecastUrl}));
            return {readings,note:'Forecasts for '+place.name+' from the '+mode+' model file checked '+date(Date.parse(data.record.forecastCheckedAt))+'.'};
        };
        try{
            return pair(await currentWeatherWeek(place,now,fetch,AbortSignal.any([signal,AbortSignal.timeout(3500)])),'current');
        }catch{signal.throwIfAborted();}
        const known=Object.hasOwn(weatherLocations,target);
        if(known){
            try{return pair(await validatedDailyReceipt(weatherCopy[target as keyof typeof weatherCopy],place,now),'published');}
            catch{signal.throwIfAborted();}
        }
        const stop=new AbortController(),fallback=AbortSignal.any([signal,stop.signal]);
        try{
            const met=runMetWeather(place,fetch,now,fallback).then(result=>({
                readings:[{label:'Forecast high',value:result.days[0].high+' °C',period:result.days[0].date+' UTC',source:'MET Norway',url:result.sourceUrl}],
                note:'MET Norway forecast issued '+result.issuedAt.slice(0,16).replace('T',' ')+' UTC.'}));
            if(!known)return await met;
            return await Promise.any([readDailyCopy(target,place,now,fetch,fallback).then(data=>pair(data,'published')),met]);
        }finally{stop.abort();}
    }
    if(kind==='events'&&Object.hasOwn(eventTargets,target)){
        const id=target as EventTarget,end=Math.floor(now/day)*day,start=end-7*day;
        const url=catalogURL(id,start,end),rows=parseCatalog(id,JSON.parse(await sourceText(url,signal,750000)));
        if(rows.some(r=>r.time<start||r.time>=end)||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('Incomplete catalog window.');
        const politics=eventTargets[id].domain==='politics';
        return {readings:[{label:'Last seven complete UTC days',value:rows.length+(politics?' proposed rules':' earthquakes'),period:date(start)+' – '+date(end-day),
            source:politics?'Federal Register':'USGS',url:url.href}]};
    }
    if(kind==='shipping'&&Object.hasOwn(shippingRoutes,target)){
        const end=Math.floor(now/day)*day,id=target as ShippingRoute,url=shippingURL(id,date(end),'latest');
        let series,source=url.href,note;
        try{series=parseShipping(JSON.parse(await sourceText(url,signal,16_000)),id,end,'latest');}
        catch{const archive=verifiedShippingPublication(id,now);series=archive;source=archive.sourceUrl;note='Showing a dated copy of the PortWatch release.';}
        return {readings:[{label:'Last published daily crossings',value:String(series.counts.at(-1)),period:date(series.latest),source:'IMF PortWatch',url:source}],note};
    }
    if(kind==='commodity'&&isCommodity(target)){
        const data=await resolveCommodityPanel(now,()=>currentPanel(now,signal)),row=data.rows.at(-1)!;
        const spec=commodityTargets[target];
        const sourceNote=data.sourceMode==='provider'?'World Bank monthly publication.':'Verified copy of the World Bank monthly publication.';
        const lagNote=data.leadMonths===3?' The previous month’s benchmark is still unverified.':'';
        return {readings:[{label:spec.label+' monthly benchmark',value:row.values[target].toLocaleString('en',{maximumFractionDigits:3})+' '+spec.unit,
            period:monthLabel(row.month),source:'World Bank Pink Sheet',url:data.downloadUrl}],note:sourceNote+lagNote};
    }
    if(kind==='economic'&&Object.hasOwn(societalCountries,target)){
        const code=target as SocietalCountry,year=new Date(now).getUTCFullYear();
        let column,archived=false;
        try{column=await readEconomicColumn(code,economicIndicators.prices,year,signal);}
        catch{column=archiveColumns(code)[0];archived=true;}
        const latest=Math.max(...column.observations.keys());
        if(!Number.isFinite(latest)||latest>=year||Date.parse(column.released)>now)throw Error('Missing annual observation.');
        return {readings:[{label:'Annual consumer price change',value:column.observations.get(latest)!.toFixed(2)+'%',period:String(latest),
            source:'World Bank',url:column.url}],note:(archived?'Archived publication':'Publication')+' dated '+column.released+'.'};
    }
    if(kind==='sky'&&target==='moon'){
        const phase=publishedPhases(new Date(now))?.[0];
        if(!phase)throw Error('Calendar unavailable.');
        return {readings:[{label:'Next lunar phase',value:phase.phase,period:phase.at,source:'NASA Goddard',url:skySources.moon}],note:'From the published lunar calendar.'};
    }
    if(kind==='sky'&&target==='sunspots'){
        const [spots,radio]=await Promise.allSettled([
            sourceText(skySources.sunspots,signal,500_000).then(text=>{
                const rows=parseSunspotCSV(text,new Date(now)),last=rows.at(-1);
                if(!last||rows.some((r,i)=>i>0&&r.month<=rows[i-1].month))throw Error('Incomplete solar series.');
                return {label:'Monthly sunspot index',value:String(last.spots),period:monthLabel(last.month),source:'WDC-SILSO',url:skySources.sunspots};
            }),
            sourceText(skySources.radio,signal,1_200_000).then(text=>{
                const raw:unknown=JSON.parse(text);
                if(!Array.isArray(raw))throw Error('Missing radio series.');
                const latestComplete=monthLabel(monthIndex(new Date(now))-1);
                const rows=raw.filter(r=>/^\d{4}-(0[1-9]|1[0-2])$/.test(r?.['time-tag'])&&r['time-tag']<=latestComplete&&
                    typeof r['f10.7']==='number'&&Number.isFinite(r['f10.7'])&&r['f10.7']>0).sort((a,b)=>b['time-tag'].localeCompare(a['time-tag']));
                if(!rows.length||rows[0]['time-tag']===rows[1]?.['time-tag'])throw Error('Missing radio observation.');
                return {label:'Monthly solar radio flux',value:rows[0]['f10.7']+' sfu',period:rows[0]['time-tag'] as string,source:'NOAA SWPC',url:skySources.radio};
            }),
        ]);
        const readings=[spots,radio].flatMap(r=>r.status==='fulfilled'?[r.value]:[]);
        if(!readings.length)throw Error('Solar sources unavailable.');
        return {readings,note:readings.length===1?'One of two monthly solar series was available.':undefined};
    }
    throw invalid();
}
const cachedRead=evidenceCache<EvidenceSnapshot>(256);
export async function readTicker(params:URLSearchParams):Promise<EvidenceSnapshot>{
    const kind=params.get('kind'),target=params.get('target');
    if(!target||target.length>45||[...params.keys()].some(k=>!['kind','target','lat','lon'].includes(k)))throw invalid();
    const custom=kind==='weather'&&target==='custom';
    if(custom&&!weatherLocation(target,params.get('lat'),params.get('lon')))throw invalid();
    const key=JSON.stringify([kind,target,custom?Number(params.get('lat')):null,custom?Number(params.get('lon')):null]);
    return cachedRead(key,kind==='market'?20_000:5*60_000,async()=>{
        const requestMs=kind==='market'?13_000:8000;
        const result=await withinResearchBudget(14_000,deadline=>observe(params,Date.now(),kind==='weather'?deadline:AbortSignal.any([deadline,AbortSignal.timeout(requestMs)])),
            ()=>Error('Source check timed out.'));
        return {...result,checkedAt:new Date().toISOString()};
    });
}
