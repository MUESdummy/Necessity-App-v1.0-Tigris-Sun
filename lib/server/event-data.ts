import { boundedText } from './response-size.ts';
import { withinResearchBudget } from './research-deadline.ts';
import { EVENT_DAY, EVENT_DAYS, eventEstimate, eventTargets, type EventResult, type EventTarget } from '../core/event-count.ts';

const date = (time:number) => new Date(time).toISOString().slice(0,10);
type Observation = {id:string; time:number};

const agencyFor = (target:EventTarget) => target === 'epa-proposals' ? 'environmental-protection-agency' : 'federal-aviation-administration';
const minimumMagnitude = (target:EventTarget) => target === 'world-m55' ? 5.5 : 5;
const regions:Partial<Record<EventTarget,{minlatitude:number;maxlatitude:number;minlongitude:number;maxlongitude:number}>> = {
    'japan-m50':{minlatitude:29,maxlatitude:46,minlongitude:129,maxlongitude:146},
    'chile-m50':{minlatitude:-56,maxlatitude:-17,minlongitude:-77,maxlongitude:-66},
    'indonesia-m50':{minlatitude:-12,maxlatitude:7,minlongitude:94,maxlongitude:142},
};

export function catalogURL(target:EventTarget, start:number, end:number) {
    if (eventTargets[target].domain === 'politics') {
        const url = new URL('https://www.federalregister.gov/api/v1/documents.json');
        url.search = new URLSearchParams({
            'conditions[type][]':'PRORULE',
            'conditions[agencies][]':agencyFor(target),
            'conditions[publication_date][gte]':date(start), 'conditions[publication_date][lte]':date(end - 1),
            per_page:'1000',
        }).toString();
        for (const field of ['publication_date','document_number','type','agencies']) url.searchParams.append('fields[]', field);
        return url;
    }
    const url = new URL('https://earthquake.usgs.gov/fdsnws/event/1/query');
    const params = new URLSearchParams({
        eventtype:'earthquake', format:'geojson', starttime:new Date(start).toISOString(),
        endtime:new Date(end - 1).toISOString(), minmagnitude:minimumMagnitude(target).toFixed(1),
        limit:'2000',
    });
    const region=regions[target];
    if (region) {
        for (const [key,val] of Object.entries(region)) {
            params.set(key,String(val));
        }
    }
    url.search = params.toString();
    return url;
}

export function parseCatalog(target:EventTarget, payload:unknown):Observation[] {
    if (!payload || typeof payload !== 'object') throw new Error('Invalid catalog response.');
    if (eventTargets[target].domain === 'politics' && 'results' in payload && Array.isArray(payload.results)
        && 'count' in payload && payload.results.length === payload.count) {
        return payload.results.map(row => {
            if (typeof row?.document_number !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.publication_date)) {
                throw new Error('Malformed register record.');
            }
            const time=Date.parse(row.publication_date+'T00:00:00Z');
            if (!Number.isFinite(time) || date(time)!==row.publication_date || row.type!=='Proposed Rule'
                || !Array.isArray(row.agencies) || !row.agencies.some((agency:{slug?:string}|null) => agency?.slug===agencyFor(target))) {
                throw new Error('Register document does not match the requested agency, type and date.');
            }
            return {id:row.document_number, time};
        });
    }
    if (eventTargets[target].domain === 'geophysics' && 'features' in payload && Array.isArray(payload.features)
        && 'metadata' in payload && payload.metadata && typeof payload.metadata === 'object'
        && 'type' in payload && payload.type === 'FeatureCollection' && 'status' in payload.metadata && payload.metadata.status === 200
        && (!('count' in payload.metadata) || payload.features.length === payload.metadata.count) && payload.features.length < 2000) {
        return payload.features.map(row => {
            if (typeof row?.id !== 'string' || !Number.isSafeInteger(row.properties?.time) || row.properties.type !== 'earthquake') {
                throw new Error('Malformed earthquake record.');
            }
            const magnitude=row.properties.mag, coordinates=row.geometry?.coordinates;
            if (!Number.isFinite(magnitude) || magnitude<minimumMagnitude(target) || row.geometry?.type!=='Point'
                || !Array.isArray(coordinates) || !Number.isFinite(coordinates[0]) || !Number.isFinite(coordinates[1])) {
                throw new Error('Earthquake record does not match the requested magnitude or location contract.');
            }
            const [longitude,latitude]=coordinates;
            const region=regions[target];
            if (Math.abs(latitude)>90 || Math.abs(longitude)>180 || (region &&
                (latitude<region.minlatitude || latitude>region.maxlatitude || longitude<region.minlongitude || longitude>region.maxlongitude))) {
                throw new Error('Earthquake epicenter lies outside the requested region.');
            }
            return {id:row.id,time:row.properties.time};
        });
    }
    throw new Error('Incomplete catalog response.');
}

export async function runEventForecast(target:EventTarget, request:typeof fetch = fetch, now = Date.now()):Promise<EventResult> {
    return withinResearchBudget(44_000,signal=>readEvents(target,request,now,signal),
        ()=>new Error('The event catalog exceeded its research deadline.'));
}

async function readEvents(target:EventTarget, request:typeof fetch, now:number, signal:AbortSignal):Promise<EventResult> {
    const end = Math.floor(now / EVENT_DAY) * EVENT_DAY;
    const start = end - EVENT_DAYS * EVENT_DAY;
    // Each slice must be complete. A quiet day may count as zero only inside a verified response.
    const chunkDays=365;
    const chunks=Array.from({length:Math.ceil(EVENT_DAYS/chunkDays)},(_,i)=>{
        const from=start+i*chunkDays*EVENT_DAY, until=Math.min(end,from+chunkDays*EVENT_DAY);
        return {from,until,url:catalogURL(target,from,until)};
    });
    const batches=await Promise.all(chunks.map(async({from,until,url})=>{
        const response=await request(url,{signal,cache:'no-store',headers:{Accept:'application/json'}});
        if(!response.ok)throw new Error('Source unavailable.');
        const batch=parseCatalog(target,JSON.parse(await boundedText(response,4_000_000)));
        if(batch.some(row=>row.time<from || row.time>=until))throw new Error('Inconsistent source dates.');
        return batch;
    }));
    const seen = new Set<string>();
    const daily = Array<number>(EVENT_DAYS).fill(0);
    let latest = 0;
    for (const {id, time} of batches.flat()) {
        if (!id || seen.has(id) || !Number.isFinite(time) || time < start || time >= end) throw new Error('Inconsistent source records.');
        seen.add(id);
        latest = Math.max(latest, time);
        daily[Math.floor((time - start) / EVENT_DAY)] += 1;
    }
    return {...eventEstimate(daily), target, issuedAt:new Date(now).toISOString(), observedStart:date(start),observedEnd:date(end-1),
        latestEvent:date(latest),targetStart:date(end+EVENT_DAY),targetEnd:date(end+7*EVENT_DAY),
        source:eventTargets[target].domain === 'politics' ? 'Federal Register' : 'USGS ComCat',
        sourceUrl:chunks.at(-1)!.url.href,sourceUrls:chunks.map(chunk=>chunk.url.href)};
}
