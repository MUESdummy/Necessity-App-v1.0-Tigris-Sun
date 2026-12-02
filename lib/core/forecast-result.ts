import { ENT_MODEL, V5_ENT_MODEL, V4_ENT_MODEL, V3_ENT_MODEL, PREVIOUS_ENT_MODEL, LEGACY_ENT_MODEL, type EntForecast } from './ent-forecast.ts';
import { TRIAL_MODEL, type TrialForecast } from './trial.ts';
export type Forecast = EntForecast | TrialForecast;
export function isEnt(f: Forecast): f is EntForecast {return f.model===ENT_MODEL||f.model===V5_ENT_MODEL||f.model===V4_ENT_MODEL||f.model===V3_ENT_MODEL||f.model===PREVIOUS_ENT_MODEL||f.model===LEGACY_ENT_MODEL;}
export function isForecast(value: unknown):value is Forecast {
    const f=value as Partial<Forecast>|null|undefined;
    return !!f&&(f.model===ENT_MODEL||f.model===V5_ENT_MODEL||f.model===V4_ENT_MODEL||f.model===V3_ENT_MODEL||f.model===PREVIOUS_ENT_MODEL||f.model===LEGACY_ENT_MODEL||f.model===TRIAL_MODEL)&&typeof f.id==='string'&&typeof f.estimate==='number';
}
