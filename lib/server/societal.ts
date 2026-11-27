import snapshot from '../../public/validation/wdi-release.json' with { type:'json' };
import type { SocietalCountry } from './societal-countries.ts';
import { societalOptions, type SocialObservation, type SocietalCase, type SocietalContext, type SocietalMetric, type SocietalResult, type SocietalValidation, type WdiFallback } from './societal-options.ts';

const firstYear = 1990;
const maximumHorizon = 4;
const minTests = 6;
function indicatorUrl(country:SocietalCountry, indicator:string, year:number) {
    const url = new URL('https://api.worldbank.org/v2/country/' + country + '/indicator/' + indicator);
    url.search = new URLSearchParams({ source:'2', format:'json', date:firstYear + ':' + year, per_page:'100' }).toString();
    return url.href;
}

export function societalSourceUrl(country:SocietalCountry, metric:SocietalMetric, year:number) {
    return indicatorUrl(country,societalOptions[metric].indicator,year-1);
}

function readIndicator(payload:unknown,country:SocietalCountry,indicator:string,year:number,min:number,max:number|null) {
    if (!Array.isArray(payload) || payload.length !== 2) throw new Error('Unexpected source response.');
    const [metadata, records] = payload;
    if (!metadata || metadata.sourceid !== '2' || Number(metadata.page) !== 1 || Number(metadata.pages) !== 1 ||
        !Array.isArray(records) || records.length !== Number(metadata.total) || records.length > year-firstYear + 1 ||
        typeof metadata.lastupdated !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(metadata.lastupdated)) throw new Error('Incomplete source response.');
    const updated = metadata.lastupdated;
    const timestamp = Date.parse(updated + 'T00:00:00Z');
    if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0,10) !== updated) throw new Error('Invalid source update date.');
    const seen = new Set<number>();
    const rows:{year:number;raw:number}[] = [];
    for (const record of records) {
        const date = Number(record?.date);
        if (record?.indicator?.id !== indicator || record.countryiso3code !== country ||
            typeof record.date !== 'string' || !/^\d{4}$/.test(record.date) || date < firstYear || date > year || seen.has(date)) {
            throw new Error('Unexpected country, indicator or year.');
        }
        seen.add(date);
        if (record.value === null || record.obs_status !== '') continue;
        const raw = record.value;
        if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < min ||
            (max !== null && raw > max)) throw new Error('Invalid indicator value.');
        rows.push({ year:date, raw });
    }
    return {updated:updated as string, rows:rows.sort((a,b) => a.year-b.year)};
}

export function readSocietalSeries(payload:unknown, country:SocietalCountry, metric:SocietalMetric, year:number) {
    const definition=societalOptions[metric];
    const data=readIndicator(payload,country,definition.indicator,year-1,0,definition.rawMaximum);
    return {updated:data.updated,rows:data.rows.map(row=>({...row,gap:Math.abs(row.raw-definition.reference)}))};
}

// Only observed transitions enter the estimate. Survey gaps are annualized, never filled.
export function societalProjection(training:SocialObservation[], horizon:number, maxGap:number|null) {
    const last = training.at(-1);
    if (!last) return null;
    let moves = 0, signed = 0, absolute = 0, weights = 0;
    for (let i = training.length - 1; i > 0 && moves < 5; i--) {
        const current = training[i], previous = training[i-1];
        const span = current.year - previous.year;
        if (span < 1 || span > 3 || last.year - previous.year > 12) break;
        const slope = (current.gap - previous.gap) / span;
        const weight = 2 ** (-(last.year - current.year) / 2);
        weights += weight;
        signed += weight * slope;
        absolute += weight * Math.abs(slope);
        moves++;
    }
    if (moves < 3) return null;
    const drift = signed / weights;
    const coherence = absolute === 0 ? 0 : Math.abs(signed) / absolute;
    const bound = (value:number) => Math.min(maxGap ?? Infinity, Math.max(0,value));
    return { estimate:bound(last.gap + horizon * drift * coherence), ungated:bound(last.gap + horizon * drift) };
}

function validate(rows:SocialObservation[], horizon:number, maxGap:number|null):SocietalValidation|null {
    const byYear = new Map(rows.map(row => [row.year,row]));
    const cases:SocietalCase[] = [];
    for (let i=0; i<rows.length; i++) {
        const origin = rows[i], target = byYear.get(origin.year + horizon);
        if (!target) continue;
        const fitted = societalProjection(rows.slice(0,i+1),horizon,maxGap);
        if (fitted) cases.push({ origin:origin.year,target:target.year,baseline:origin.gap,actual:target.gap,...fitted });
    }
    const recent = cases.slice(-20);
    if (recent.length < minTests) return null;
    const averageError = (key:'estimate'|'baseline'|'ungated') => recent.reduce((sum,c) => sum + Math.abs(c[key]-c.actual),0)/recent.length;
    return {
        cases:recent, withinOne:recent.filter(c => Math.abs(c.actual - c.estimate) <= 1).length,
        directionHits:recent.filter(c => Math.sign(c.actual-c.baseline) === Math.sign(c.estimate-c.baseline)).length,
        mae:averageError('estimate'), unchangedMae:averageError('baseline'), ungatedMae:averageError('ungated'),
    };
}

export function evaluateSocietalSeries(country:SocietalCountry, metric:SocietalMetric, year:number, data:ReturnType<typeof readSocietalSeries>):SocietalResult {
    const targetYear = year+1, latest = data.rows.at(-1) ?? null;
    const horizon = latest ? targetYear-latest.year : null;
    const result:SocietalResult = { country, metric, targetYear, sourceUrl:societalSourceUrl(country,metric,year), updated:data.updated,
        observations:data.rows.length, latest, horizon, context:null, fallback:null, reason:null, validation:null, estimate:null };
    if (!latest || horizon === null) return {...result,reason:'The source has no usable observations for this selection.'};
    if (horizon > maximumHorizon) return {...result,reason:'The last observation is too old. The forecast supports a maximum four-year lead.'};
    const bound = societalOptions[metric].maxGap;
    const projection = societalProjection(data.rows,horizon,bound);
    if (!projection) return {...result,reason:'The latest series has fewer than three usable recent survey-to-survey changes.'};
    const validation = validate(data.rows,horizon,bound);
    if (!validation) return {...result,reason:'Fewer than six earlier forecasts can be checked at this exact lead. There is too little history to issue a forecast.'};
    return {...result, estimate:projection.estimate, validation};
}

const contextDefinitions = {
    growth:{indicator:'NY.GDP.PCAP.KD.ZG',title:'Real GDP per person, annual growth',source:'National accounts and World Bank estimates',min:-100,
        interpretation:'Economic expansion can raise labor demand. Access to work can still change differently for women and men.'},
    participation:{indicator:'SL.TLF.CACT.FM.ZS',title:'Female-to-male labor-force participation ratio',source:'International Labour Organization modeled estimates',min:0,
        interpretation:'Labor-force participation and elected representation measure different forms of access. Election rules can change seats independently of participation.'},
    inflation:{indicator:'FP.CPI.TOTL.ZG',title:'Annual consumer price inflation',source:'IMF International Financial Statistics',min:-100,
        interpretation:'Price changes can shift purchasing power unevenly across households, while incomes and transfers may adjust differently.'},
} as const;

async function fetchIndicator(url:string, request:typeof fetch, timeout:number) {
    const response=await request(url,{signal:AbortSignal.timeout(timeout),cache:'no-store',headers:{Accept:'application/json'}});
    if (!response.ok) throw new Error('World Bank source unavailable.');
    return response.json();
}

type StoredSeries = {released:string; bulkUrl:string; countries:Record<string,(number|null)[]>};
const storedIndicators:Record<string,StoredSeries> = snapshot.indicators;
const dayMs=86400_000;

function storedSeries(country:SocietalCountry,indicator:string,year:number,now:number,min:number,max:number|null) {
    const stored=storedIndicators[indicator];
    if (!stored || snapshot.sourceId !== '2') return null;
    const release=Date.parse(stored.released + 'T00:00:00Z');
    const download=Date.parse(snapshot.downloaded + 'T00:00:00Z');
    // Downloading an old release again must never reset its lifetime.
    const expires=Math.min(release,download)+45*dayMs;
    if (![download,release,expires].every(Number.isFinite) || now<download || release>download || now>=expires) return null;
    const values=stored.countries[country];
    if (!Array.isArray(values) || values.length!==snapshot.lastYear-snapshot.firstYear+1) return null;
    const rows:{year:number;raw:number}[]=[];
    for (let i=0; i<values.length; i++) {
        const date=snapshot.firstYear+i, raw=values[i];
        if (date>year-1 || raw===null) continue;
        if (typeof raw!=='number' || !Number.isFinite(raw) || raw<min || (max!==null && raw>max)) return null;
        rows.push({year:date,raw});
    }
    const fallback:WdiFallback={downloaded:snapshot.downloaded,validUntil:new Date(expires).toISOString().slice(0,10),bulkUrl:stored.bulkUrl};
    return {updated:stored.released,rows,fallback};
}

async function checkedSeries(country:SocietalCountry,indicator:string,year:number,now:number,min:number,max:number|null,request:typeof fetch,timeout:number) {
    const fallback=storedSeries(country,indicator,year,now,min,max);
    try {
        const url=indicatorUrl(country,indicator,year-1);
        const payload=await fetchIndicator(url,request,fallback ? Math.min(timeout,14_000) : timeout);
        const data=readIndicator(payload,country,indicator,year-1,min,max);
        if (Date.parse(data.updated+'T00:00:00Z')>now) throw new Error('Unexpected future source date.');
        return {...data,fallback:null};
    } catch (error) {
        if (fallback) return fallback;
        throw error;
    }
}

async function countryContext(country:SocietalCountry,metric:SocietalMetric,year:number,now:number,request:typeof fetch):Promise<SocietalContext> {
    const definition = metric==='representation' ? contextDefinitions.participation :
        metric==='labor-parity' ? contextDefinitions.growth : contextDefinitions.inflation;
    const url=indicatorUrl(country,definition.indicator,year-1);
    const context:SocietalContext={title:definition.title,source:definition.source,interpretation:definition.interpretation,url,year:null,value:null,updated:null,fallback:null};
    try {
        const data=await checkedSeries(country,definition.indicator,year,now,definition.min,null,request,15_000);
        const last=data.rows.at(-1);
        return {...context,year:last?.year??null,value:last?.raw??null,updated:data.updated,fallback:data.fallback};
    } catch { return context; }
}

export async function runSocietalForecast(country:SocietalCountry, metric:SocietalMetric, request:typeof fetch = fetch, now=Date.now(), includeContext=true) {
    const year = new Date(now).getUTCFullYear();
    const definition=societalOptions[metric];
    const [series,context]=await Promise.all([
        checkedSeries(country,definition.indicator,year,now,0,definition.rawMaximum,request,32_000),
        includeContext ? countryContext(country,metric,year,now,request) : null,
    ]);
    const data={updated:series.updated,rows:series.rows.map(row=>({...row,gap:Math.abs(row.raw-definition.reference)}))};
    return {...evaluateSocietalSeries(country,metric,year,data),fallback:series.fallback,context};
}
