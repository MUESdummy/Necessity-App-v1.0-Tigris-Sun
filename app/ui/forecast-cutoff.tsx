'use client';
import {useEffect,useRef,useState} from 'react';
import {publishedPhases} from '@/lib/core/lunar-calendar';
import {calendarBoundary,calendarWindow,fullDate,fullTime,monthlyTarget,nextWeek,selectedPriceWindow,projectedReferenceClose,projectedPriceMaturity} from '@/lib/core/forecast-window';
import {localWeatherDate} from '@/lib/core/weather';
import type {Market} from '@/lib/core/forecast-markets';
import {HORIZON} from '@/lib/core/market-horizon';
import {horizonLabel} from './market-interests';
import styles from './forecast-cutoff.module.css';

type CutoffProps =
    | {kind:'market';symbol:Market;quote?:{maturesAt:number;expiresAt:number}}
    | {kind:'events'|'shipping'|'commodity'|'sunspots'|'economic';through?:string}
    | {kind:'weather';timeZone:string;through?:string};

function useCalendarClock(timeZone:string,expiresAt?:number) {
    const [now,setNow]=useState<number|null>(null);
    useEffect(()=>{
        let timer:ReturnType<typeof setTimeout>;
        function update(){
            const time=Date.now(),today=localWeatherDate(time,timeZone);
            setNow(time);
            const nextDay=Math.min(calendarBoundary(today,timeZone),calendarBoundary(localWeatherDate(time,'UTC'),'UTC'));
            const nextChange=expiresAt&&expiresAt>time?Math.min(expiresAt,nextDay):nextDay;
            clearTimeout(timer);
            timer=setTimeout(update,Math.max(1,nextChange-time));
        }
        update();
        window.addEventListener('pageshow',update);
        window.addEventListener('focus',update);
        document.addEventListener('visibilitychange',update);
        return ()=>{clearTimeout(timer);window.removeEventListener('pageshow',update);window.removeEventListener('focus',update);document.removeEventListener('visibilitychange',update);};
    },[timeZone,expiresAt]);
    return now;
}

type WindowReading={label:string;at:number;time:string;detail:string};
function CutoffPanel({reading,message}:{reading?:WindowReading;message?:string}){
    return <div className={styles.panel} role="status" aria-atomic="true">
        <span className={styles.label}>{reading?.label??'Forecast window'}</span>
        {reading?<><time className={styles.time} dateTime={new Date(reading.at).toISOString()}>{reading.time}</time>
            <span className={styles.detail}>{reading.detail}</span></>:<span className={styles.detail}>{message}</span>}
    </div>;
}

const dateLabel=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});

export function MarketWindowChoice({asset,selected,disabled,onSelect}:{asset:Market;selected:boolean;disabled:boolean;onSelect:(selected:boolean)=>void}){
    const now=useCalendarClock('UTC');
    let interval='';
    if(now!==null){
        try {
            const start=projectedReferenceClose(asset,now),end=projectedPriceMaturity(asset,now);
            interval=dateLabel.format(start)+' – '+dateLabel.format(end)+' UTC';
        } catch { /* Calendar coverage is explained by the cutoff panel. */ }
    }
    const previousInterval=useRef(interval);
    useEffect(()=>{
        if(disabled)return;
        if(selected&&previousInterval.current&&previousInterval.current!==interval)onSelect(false);
        previousInterval.current=interval;
    },[interval,disabled,selected,onSelect]);
    return <div className="forecast-window-choice">
        <label className="market-label" htmlFor="copper-window">Choose your forecast window</label>
        <select required id="copper-window" className="market-selector" disabled={disabled} value={selected?HORIZON:''}
            onChange={e=>onSelect(e.target.value===String(HORIZON))}>
            <option value="">{interval?'Select a date window':now===null?'Checking available dates…':'No verified date window available'}</option>
            {interval&&<option value={HORIZON}>{horizonLabel(asset)} · {interval}</option>}
        </select>
    </div>;
}
export function ForecastCutoff(props:CutoffProps){
    const zone=props.kind==='weather'?props.timeZone:'UTC';
    const now=useCalendarClock(zone,props.kind==='market'?props.quote?.expiresAt:undefined);
    if(now===null)return <CutoffPanel message="Checking the forecast dates…"/>;
    if(props.kind==='market'){
        try{
            return <CutoffPanel reading={selectedPriceWindow(props.symbol,now,props.quote)}/>;
        }
        catch{return <CutoffPanel message="The exchange calendar does not yet cover this forecast date."/>;}
    }
    const monthly=props.kind==='sunspots'||props.kind==='commodity',annual=props.kind==='economic';
    const through=props.through??(annual?(new Date(now).getUTCFullYear()+1)+'-12-31':
        monthly?monthlyTarget(now).end:nextWeek(now,zone).end);
    const window=calendarWindow(through,zone);
    let detail='Includes observations through '+fullDate(through)+'.';
    if(annual||monthly)detail='The '+(annual?'annual figure':'monthly average')+' covers dates through '+fullDate(through)+'. The publisher releases the figure later on its own schedule.';
    else if(props.kind==='shipping'||props.kind==='events')detail+=' The final count can be published or revised later.';
    else if(props.kind==='weather'&&!props.through&&zone!=='UTC'&&zone!=='GMT'){
        const utc=calendarWindow(nextWeek(now).end,'UTC');
        detail+=' If only the UTC weather feed is available, its window ends '+utc.time+'.';
    }
    return <CutoffPanel reading={{...window,label:annual||monthly?'Forecast calendar period ends':'Forecast window ends',detail}}/>;
}

type LunarWindow={endsAt:number;refreshAt:number};
export function LunarCutoff({lastPhaseAt}:{lastPhaseAt?:string}){
    const [windowData,setWindowData]=useState<LunarWindow|null>(null),[failed,setFailed]=useState(false);
    const [attempt,retry]=useState(0);
    useEffect(()=>{
        if(lastPhaseAt)return;
        const controller=new AbortController();
        let timer:ReturnType<typeof setTimeout>;
        let loading=false;
        async function refresh(){
            if(loading||controller.signal.aborted)return;
            loading=true;setWindowData(null);setFailed(false);
            try{
                const archived=publishedPhases(new Date());
                let data:LunarWindow;
                if(archived)data={endsAt:Date.parse(archived[3].at),refreshAt:Date.parse(archived[0].at)};
                else{
                    const res=await fetch('/api/sky?window=moon',{cache:'no-store',signal:controller.signal});
                    if(!res.ok)throw Error();
                    data=await res.json();
                }
                const now=Date.now();
                if(!Number.isSafeInteger(data.endsAt)||!Number.isSafeInteger(data.refreshAt)||
                    data.refreshAt<=now||data.endsAt<=data.refreshAt)throw Error();
                if(controller.signal.aborted)return;
                setWindowData(data);
                clearTimeout(timer);
                timer=setTimeout(refresh,data.refreshAt-now+20);
            }catch{if(!controller.signal.aborted)setFailed(true);}
            finally{loading=false;}
        }
        function resume(){if(document.visibilityState==='visible')void refresh();}
        void refresh();
        window.addEventListener('online',resume);document.addEventListener('visibilitychange',resume);
        return ()=>{controller.abort();clearTimeout(timer);window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',resume);};
    },[attempt,lastPhaseAt]);
    const at=lastPhaseAt?Date.parse(lastPhaseAt):windowData?.endsAt;
    if(at!==undefined&&Number.isFinite(at))return <CutoffPanel reading={{at,time:fullTime(at),label:'Fourth Moon phase occurs',detail:'This is the final event in the four-phase NASA calendar. Times are given to the nearest minute.'}}/>;
    return <><CutoffPanel message={failed?'The NASA calendar is unavailable. The fourth phase time could not be verified.':'Checking the fourth phase in NASA’s calendar…'}/>
        {failed&&<button type="button" className="text-action" onClick={()=>retry(n=>n+1)}>Retry calendar</button>}</>;
}
