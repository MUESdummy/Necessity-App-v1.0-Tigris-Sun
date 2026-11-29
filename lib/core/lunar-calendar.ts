import type {LunarPhase} from './sky.ts';
import edition from './lunar-calendar-2026-2030.json' with {type:'json'};

const phaseNames=['New moon','First quarter','Full moon','Last quarter'];
const first=phaseNames.indexOf(edition.firstPhase);
const schedule=edition.times.map((time,i)=>({at:Date.parse(time),phase:phaseNames[(first+i)%4]}));

/** Require continuous coverage of all four upcoming phases, including the first. */
export function publishedPhases(now:Date):LunarPhase[]|null {
    if(now.getUTCFullYear()<2026)return null;
    const start=schedule.findIndex(p=>p.at>+now);
    if(start<0||start+4>schedule.length||schedule[start].at-+now>9*86400000)return null;
    return schedule.slice(start,start+4).map(p=>({at:new Date(p.at).toISOString(),phase:p.phase}));
}
