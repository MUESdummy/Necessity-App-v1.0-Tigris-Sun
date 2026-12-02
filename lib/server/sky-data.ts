import { forecastSunspots, monthIndex, skySources, type LunarPhase, type SolarMonth } from '../core/sky.ts';
import { boundedText } from './response-size.ts';
import { withinResearchBudget } from './research-deadline.ts';

export function parseSunspotCSV(csv:string,now:Date):SolarMonth[] {
    const lastComplete=monthIndex(now)-1;
    return csv.trim().split(/\r?\n/).flatMap(line=>{
        const columns=line.trim().split(';').map(v=>v.trim());
        if(columns.length!==7 || !/^\d{4}$/.test(columns[0]) || !/^(0[1-9]|1[0-2])$/.test(columns[1])
            || !/^\d+(\.\d+)?$/.test(columns[3]) || !/^[01]$/.test(columns[6]))throw Error('Invalid monthly sunspot record.');
        const month=Number(columns[0])*12+Number(columns[1])-1;
        return month<=lastComplete?[{month,spots:Number(columns[3]),flux:null}]:[];
    });
}

export function attachRadio(months:SolarMonth[],response:string) {
    const records:unknown=JSON.parse(response);
    if(!Array.isArray(records))throw Error('Invalid radio observations.');
    const radio=new Map<number,number>();
    for(const row of records){
        if(!row || typeof row!=='object' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(row['time-tag']))throw Error('Invalid radio month.');
        const [y,m]=row['time-tag'].split('-').map(Number);
        const flux=row['f10.7'];
        if(typeof flux==='number' && Number.isFinite(flux) && flux>0){
            const key=y*12+m-1;
            if(radio.has(key))throw Error('Duplicate radio month.');
            radio.set(key,flux);
        }
    }
    return months.map(m=>({...m,flux:radio.get(m.month)??null}));
}

// NOAA republishes SILSO's international series as "ssn". The smoothed
// series and the SWPC station count are different observables.
export function parseNOAASunspots(response:string,now:Date):SolarMonth[] {
    const records:unknown=JSON.parse(response);
    if(!Array.isArray(records))throw Error('Invalid NOAA solar observations.');
    const current=monthIndex(now);
    return records.flatMap(row=>{
        if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(row?.['time-tag']))throw Error('Invalid NOAA observation month.');
        const [year,number]=row['time-tag'].split('-').map(Number);
        const month=year*12+number-1;
        if(month>=current)return [];
        if(typeof row.ssn!=='number'||!Number.isFinite(row.ssn)||row.ssn<0)throw Error('Missing international sunspot number.');
        const flux=row['f10.7'];
        return [{month,spots:row.ssn,flux:typeof flux==='number'&&Number.isFinite(flux)&&flux>0?flux:null}];
    });
}

const phaseNames=['New moon','First quarter','Full moon','Last quarter'];
const monthAbbr=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
export function nextPhases(page:string,now:Date):LunarPhase[] {
    if(!page.includes('Universal Time (UT)'))throw Error('Unexpected time scale.');
    let year=0;
    const phases:LunarPhase[]=[];
    for(const line of page.split(/\r?\n/)){
        const yearMatch=/^\s(\d{4})\s/.exec(line);
        if(yearMatch)year=Number(yearMatch[1]);
        if(year<now.getUTCFullYear() || year>now.getUTCFullYear()+1 || !/^\s[\d ]{4}\s/.test(line))continue;
        for(let k=0;k<4;k++){
            const begin=8+18*k;
            const m=/^([A-Z][a-z]{2})\s+(\d{1,2})\s+(\d{2}):(\d{2})/.exec(line.slice(begin,begin+17));
            if(!m)continue;
            const month=monthAbbr.indexOf(m[1]),day=Number(m[2]),hh=Number(m[3]),mm=Number(m[4]);
            if(month<0 || hh>=24 || mm>=60 || day<1)throw Error('Invalid phase date.');
            const time=new Date(Date.UTC(year,month,day,hh,mm));
            if(time.getUTCMonth()!==month)throw Error('Invalid phase day.');
            if(+time>+now)phases.push({at:time.toISOString(),phase:phaseNames[k]});
        }
    }
    const next=phases.slice(0,4);
    const day=86_400_000;
    if(next.length<4 || Date.parse(next[0].at)-+now>9*day || next.slice(1).some((p,i)=>{
        const gap=Date.parse(p.at)-Date.parse(next[i].at);
        return gap<5*day||gap>9*day||p.phase!==phaseNames[(phaseNames.indexOf(next[i].phase)+1)%4];
    }))throw Error('The calendar does not cover this date.');
    return next;
}

async function read(url:string,signal:AbortSignal,request:typeof fetch) {
    const response=await request(url,{signal});
    if(!response.ok)throw Error('Observatory unavailable.');
    return boundedText(response,1_200_000);
}

async function readSolarSource(url:string,signal:AbortSignal,request:typeof fetch) {
    // One retry for a transient publisher outage, inside the shared 30-second deadline.
    for(const timeout of [7_000,10_000]){
        signal.throwIfAborted();
        try{
            const response=await request(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(timeout)]),cache:'no-store'});
            if(response.ok)return await boundedText(response,1_200_000);
            if(response.status!==408 && response.status<500)return null;
        }catch{
            signal.throwIfAborted();
        }
    }
    return null;
}

export function runSky(target:'sunspots'|'moon',now=new Date(),request:typeof fetch=fetch) {
    return withinResearchBudget(30_000,async signal=>{
        if(target==='moon')return {kind:'moon' as const,phases:nextPhases(await read(skySources.moon,signal,request),now)};
        const [sunspots,radio]=await Promise.all([
            readSolarSource(skySources.sunspots,signal,request),
            readSolarSource(skySources.radio,signal,request),
        ]);
        let direct:ReturnType<typeof forecastSunspots>|undefined;
        if(sunspots){
            try{
                let months=parseSunspotCSV(sunspots,now);
                if(radio){try{months=attachRadio(months,radio);}catch{/* A missing radio series disables that input. */}}
                direct=forecastSunspots(months,now);
                if(months.at(-1)!.month===monthIndex(now)-1)return {...direct,sunspotSource:'silso' as const};
            }catch{/* Try the other publisher's complete copy. */}
        }
        if(radio){
            try{
                const months=parseNOAASunspots(radio,now);
                if(!direct||months.at(-1)?.month===monthIndex(now)-1){
                    return {...forecastSunspots(months,now),sunspotSource:'noaa' as const};
                }
            }catch{/* Neither malformed nor stale observations can replace a valid direct series. */}
        }
        if(direct)return {...direct,sunspotSource:'silso' as const};
        throw Error('Observatory unavailable.');
    },()=>Error('The observatory check timed out.'));
}
