import {pairedErrors} from './paired-errors.ts';

export const skySources = {
    sunspots: 'https://www.sidc.be/SILSO/DATA/SN_m_tot_V2.0.csv',
    radio: 'https://services.swpc.noaa.gov/json/solar-cycle/observed-solar-cycle-indices.json',
    moon: 'https://eclipse.gsfc.nasa.gov/phase/phases2001.html',
} as const;

export type SolarMonth = {month:number; spots:number; flux:number|null};
const methods = ['Last reading', 'Six-month average', 'Radio-confirmed change', 'Persistence and disruption'] as const;
export const monthName = (serial:number) => new Date(Date.UTC(Math.floor(serial / 12), serial % 12)).toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'});
export function monthIndex(date:Date) {return date.getUTCFullYear()*12+date.getUTCMonth();}
const mean = (xs:number[]) => xs.reduce((a,b)=>a+b,0)/xs.length;
function projections(series:SolarMonth[],i:number,horizon:number) {
    const window=series.slice(i-5,i+1), last=series[i];
    const average=mean(window.map(m=>m.spots));
    const net=last.spots-window[0].spots;
    const movement=window.slice(1).reduce((sum,m,j)=>sum+Math.abs(m.spots-window[j].spots),0);
    const coherence=movement>0?Math.abs(net)/movement:0;
    const firstFlux=window[0].flux, lastFlux=last.flux;
    const hasRadioComparison=firstFlux!==null && lastFlux!==null;
    const radioAgrees=hasRadioComparison && Math.sign(lastFlux-firstFlux)===Math.sign(net);
    // An experimental proxy. Strong, consistent change must also appear in independent radio measurements.
    const trend=coherence>=0.6 && radioAgrees;
    const level=(last.spots+average)/2;
    const continued=Math.max(0,last.spots+0.5*horizon*net/5);
    return {values:[last.spots,average,radioAgrees?continued:level,trend?continued:level],trend,coherence,hasRadioComparison,radioAgrees};
}

function quantile(xs:number[],p:number) {
    return xs[Math.min(xs.length-1,Math.floor(p*(xs.length-1)))];
}
export function forecastSunspots(series:SolarMonth[],now:Date) {
    const last=series.at(-1);
    if(!last || series.length<540 || series.some((m,i)=>!Number.isSafeInteger(m.month) || !Number.isFinite(m.spots) || m.spots<0 ||
        (m.flux!==null && (!Number.isFinite(m.flux) || m.flux<=0)) || (i>0&&m.month!==series[i-1].month+1))) throw Error('Incomplete solar record.');
    const target=monthIndex(now)+1, horizon=target-last.month;
    if(horizon<2||horizon>3)throw Error('Newer completed monthly observations are required.');
    const tests=240, calibration=132, selection=132;
    const firstOrigin=series.length-1-horizon-tests+1;
    const start=firstOrigin-calibration-selection-2*horizon;
    const points=new Map<number,ReturnType<typeof projections>>();
    const errors=new Map<number,number>();
    const sumError=methods.map(()=>0), benchmarkError=methods.map(()=>0);
    const paired:number[]=[];
    let radioComparableMonths=0;
    let hits=0,selectedIndex=0,estimate=0,lower=0,upper=0,rollingError=0;
    for(let i=start;i<series.length;i++){
        const current=projections(series,i,horizon);
        points.set(i,current);
        // At this origin we know the target of the forecast issued horizon months earlier.
        const resolved=points.get(i-horizon);
        if(resolved)for(let k=0;k<methods.length;k++)sumError[k]+=Math.abs(series[i].spots-resolved.values[k]);
        const expired=points.get(i-horizon-selection);
        if(expired)for(let k=0;k<methods.length;k++)sumError[k]-=Math.abs(series[i-selection].spots-expired.values[k]);
        if(i<start+selection+horizon-1)continue;
        selectedIndex=sumError.indexOf(Math.min(...sumError));
        estimate=current.values[selectedIndex];
        const previous:number[]=[];
        for(let origin=i-horizon-calibration+1;origin<=i-horizon;origin++){
            const error=errors.get(origin);
            if(error!==undefined)previous.push(error);
        }
        if(previous.length===calibration){
            previous.sort((a,b)=>a-b);
            lower=Math.max(0,Math.floor(estimate+quantile(previous,0.10)));
            upper=Math.max(lower,Math.ceil(estimate+quantile(previous,0.90)));
            if(i>=firstOrigin && i+horizon<series.length) {
                const actual=series[i+horizon].spots;
                radioComparableMonths+=Number(current.hasRadioComparison);
                hits+=Number(actual>=lower&&actual<=upper);
                rollingError+=Math.abs(actual-estimate);
                for(let k=0;k<methods.length;k++)benchmarkError[k]+=Math.abs(actual-current.values[k]);
                paired.push(Math.abs(actual-current.values[2])-Math.abs(actual-current.values[3]));
            }
        }
        if(i+horizon<series.length)errors.set(i,series[i+horizon].spots-estimate);
    }
    const state=points.get(series.length-1)!;
    const usedBlend=(selectedIndex===2 && !state.radioAgrees) || (selectedIndex===3 && !state.trend);
    const bucket=Math.min(80,Math.floor(100*hits/tests/20)*20);
    return {kind:'sunspots' as const, target:monthName(target),latest:monthName(last.month),recordStart:monthName(series[0].month),
        recordMonths:series.length,historyStart:monthName(series[start-5].month),testStart:monthName(series[firstOrigin+horizon].month),
        tests,hits,band:[bucket,bucket+20],estimate,lower,upper,selectedRule:methods[selectedIndex],
        method:usedBlend?'Blend of latest reading and six-month average':methods[selectedIndex],
        hasRadioComparison:state.hasRadioComparison,radioComparableMonths,
        latestSpots:last.spots,previousSpots:series.at(-6)!.spots,flux:last.flux,agrees:state.radioAgrees,trend:state.trend,
        error:rollingError/tests,flatError:benchmarkError[0]/tests,thresholdError:benchmarkError[3]/tests,radioOnlyError:benchmarkError[2]/tests,
        thresholdComparison:pairedErrors(paired,12),
        wide:estimate===0?upper>0:Math.max(upper-estimate,estimate-lower)/estimate>0.25};
}

export type LunarPhase = {at:string; phase:string};
export type SkyResult = (ReturnType<typeof forecastSunspots> & {sunspotSource?:'silso'|'noaa'}) | {kind:'moon';phases:LunarPhase[]};
