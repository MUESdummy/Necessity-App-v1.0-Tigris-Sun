'use client';
import {createContext,useContext,useEffect,useRef,useState} from 'react';
import {evidencePolling,isEvidenceSnapshot,sessionExpired,type EvidenceReading,type EvidenceKind,type RefreshState} from '@/lib/core/research-ticker';
import styles from './live-evidence.module.css';

export const EvidenceScope=createContext(false);
type Props={kind:EvidenceKind;target:string;lat?:string;lon?:string;job?:{completedChecks:number;activeResearchMs:number}|null};
const readableTime=(iso:string)=>new Date(iso).toLocaleString(undefined,{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',timeZoneName:'short'});
const periodLabel=(s:string)=>/^\d{4}-\d\d-\d\dT\d\d:\d\d:/.test(s)&&Number.isFinite(Date.parse(s))?readableTime(s):s;
function ReadingList({rows}:{rows:EvidenceReading[]}){
    return <ul>{rows.map(r=><li key={r.label+r.source}><span>{r.label} <strong>{r.value}</strong></span>
        <small><a href={r.url} target="_blank" rel="noreferrer">{r.source}</a> · {periodLabel(r.period)}</small></li>)}</ul>;
}
function EvidencePanel({kind,query,job,market}:{kind:EvidenceKind;query:string;job:Props['job'];market?:string}){
    const [state,setState]=useState<RefreshState>({phase:'checking',seconds:0,data:null});
    const retry=useRef<()=>void>(()=>{});
    useEffect(()=>{
        const poll=evidencePolling(async signal=>{
            const response=await fetch('/api/research/ticker?'+query,{signal,cache:'no-store',credentials:'same-origin'});
            if(response.status===401)throw new Error(sessionExpired);
            if(!response.ok)throw new Error('Evidence unavailable');
            const data:unknown=await response.json();
            if(!isEvidenceSnapshot(data))throw new Error('Invalid evidence');
            return data;
        },setState,undefined,kind);
        retry.current=poll.refresh;
        const visibility=()=>poll.visibility(!document.hidden);
        visibility();document.addEventListener('visibilitychange',visibility);
        return ()=>{document.removeEventListener('visibilitychange',visibility);poll.dispose();};
    },[kind,query]);
    const status=state.phase==='checking'?'Checking source updates…':state.phase==='failed'?'Last check failed.':state.phase==='signed-out'?sessionExpired:
        state.phase==='paused'?'Updates paused while this tab is hidden.':state.result==='cached'?'Showing the latest saved source check.':
        state.result==='unchanged'?'Checked again. The source readings are unchanged.':state.result==='changed'?'The source readings changed.':'Source readings loaded.';
    const source=kind==='commodity'?'World Bank commodity readings':'Source readings';
    return <section className={styles.panel} aria-label="Live evidence">
        <div className={styles.heading}><strong>Live evidence{market?' · '+market:''}</strong>
            <button type="button" onClick={()=>retry.current()} aria-busy={state.phase==='checking'} disabled={state.phase==='checking'||state.phase==='signed-out'}>{state.phase==='checking'?'Refreshing…':state.phase==='failed'?'Retry now':'Refresh now'}</button></div>
        {state.data&&<><ReadingList rows={state.data.readings.slice(0,2)}/>
            {state.data.readings.length>2&&<details><summary>Research measurements</summary><ReadingList rows={state.data.readings.slice(2)}/></details>}
            <p>Last source check {readableTime(state.data.checkedAt)}. {state.data.note}</p></>}
        {job&&<p><strong>Reserved research</strong> · {job.completedChecks} completed checks · {Math.floor(job.activeResearchMs/60000)}m {Math.floor(job.activeResearchMs/1000)%60}s of recorded work.</p>}
        <div className={styles.status}><span role="status">{status}</span>{state.seconds>0&&<span>{state.phase==='checking'?'Timer paused':'Next check'} · <span role="timer" aria-live="off">{state.seconds}s</span></span>}</div>
        {state.phase==='failed'?<p>{source} could not be retrieved. {state.data?'The dated readings above are the last available. ':''}You can retry now or wait for the automatic check.</p>:
            state.phase==='signed-out'?<p><a href="/sign-in">Sign in to resume source checks</a></p>:
            <p>Refreshing within {kind==='market'?'20 seconds':'five minutes'} can show the same saved check. The next check starts at 5s. Published forecasts keep their original evidence.</p>}
    </section>;
}
export function LiveEvidence({kind,target,lat,lon,job}:Props){
    const enabled=useContext(EvidenceScope);
    if(!enabled||!target)return null;
    const params=new URLSearchParams({kind,target});
    if(kind==='weather'&&target==='custom'&&lat&&lon){params.set('lat',lat);params.set('lon',lon);}
    return <EvidencePanel key={params.toString()} kind={kind} query={params.toString()} job={job} market={kind==='market'?target:undefined}/>;
}
