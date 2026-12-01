export type EvidenceKind='market'|'weather'|'events'|'shipping'|'commodity'|'economic'|'sky';
export type EvidenceReading={label:string;value:string;period:string;source:string;url:string};
export type EvidenceSnapshot={checkedAt:string;readings:EvidenceReading[];note?:string};
type EvidenceResult='first'|'cached'|'unchanged'|'changed';
export type RefreshState={phase:'checking'|'waiting'|'failed'|'paused'|'signed-out';seconds:number;data:EvidenceSnapshot|null;result?:EvidenceResult};
export const sessionExpired='Sign in again to resume updates.';

export function isEvidenceSnapshot(value:unknown):value is EvidenceSnapshot{
    if(!value||typeof value!=='object'||!('checkedAt' in value)||typeof value.checkedAt!=='string'||
        !Number.isFinite(Date.parse(value.checkedAt))||!('readings' in value)||!Array.isArray(value.readings)||
        value.readings.length<1||value.readings.length>6||('note' in value&&typeof value.note!=='string'))return false;
    return value.readings.every(r=>r&&[r.label,r.value,r.period,r.source,r.url].every(v=>typeof v==='string'&&v.length>0)&&
        r.url.startsWith('https://'));
}

type Clock={now:()=>number;later:(job:()=>void,ms:number)=>ReturnType<typeof setTimeout>;cancel:(id:ReturnType<typeof setTimeout>)=>void};
const clock:Clock={now:()=>Date.now(),later:(job,ms)=>setTimeout(job,ms),cancel:id=>clearTimeout(id)};

function compareReadings(previous:EvidenceSnapshot|null,next:EvidenceSnapshot):EvidenceResult {
    if(!previous)return 'first';
    const same=previous.readings.length===next.readings.length&&previous.readings.every((a,i)=>{
        const b=next.readings[i];
        return a.label===b.label&&a.value===b.value&&a.period===b.period&&a.source===b.source&&a.url===b.url;
    });
    if(!same)return 'changed';
    return next.checkedAt===previous.checkedAt?'cached':'unchanged';
}

/** One timer and at most one active read per visible selection. Nothing here issues a forecast. */
export function evidencePolling(read:(signal:AbortSignal)=>Promise<EvidenceSnapshot>,publish:(s:RefreshState)=>void,time:Clock=clock,kind:EvidenceKind='market'){
    let state:RefreshState={phase:'paused',seconds:0,data:null};
    let timer:ReturnType<typeof setTimeout>|undefined, timeout:ReturnType<typeof setTimeout>|undefined;
    let active:AbortController|null=null,visible=false,failures=0,deadline=0;
    const emit=(phase:RefreshState['phase'],seconds:number,data=state.data)=>{state={...state,phase,seconds,data};publish(state);};
    function clear(){
        if(timer!==undefined)time.cancel(timer);
        if(timeout!==undefined)time.cancel(timeout);
        timer=timeout=undefined;
    }
    function schedule(delay:number,phase:'waiting'|'failed'){
        deadline=time.now()+delay*1000;
        function tick(){
            const seconds=Math.ceil((deadline-time.now())/1000);
            if(seconds<=5){refresh(true);return;}
            emit(phase,seconds);
            timer=time.later(tick,Math.min(1000,deadline-time.now()-5000));
        }
        tick();
    }
    function refresh(atThreshold=false){
        if(!visible||active||state.phase==='signed-out')return;
        clear();
        const controller=new AbortController();
        active=controller;
        emit('checking',atThreshold?5:0);
        function fail(){
            if(active!==controller)return;
            clear();active=null;
            failures=Math.min(failures+1,3);
            schedule(30*2**failures,'failed');
        }
        timeout=time.later(()=>{controller.abort();fail();},16000);
        void read(controller.signal).then(data=>{
            if(active!==controller)return;
            clear();active=null;failures=0;
            const previous=state.data;
            if(previous&&Date.parse(data.checkedAt)<Date.parse(previous.checkedAt)){
                state={...state,result:'cached'};
            }else{
                state={...state,data,result:compareReadings(previous,data)};
            }
            // Publication sources are cached for five minutes. Trigger when the countdown reaches five.
            schedule(kind==='market'?30:305,'waiting');
        },err=>{
            if(active!==controller)return;
            if(err instanceof Error&&err.message===sessionExpired){
                clear();active=null;emit('signed-out',0,null);return;
            }
            fail();
        });
    }
    function visibility(next:boolean){
        if(visible===next)return;
        visible=next;
        if(!next){
            clear();active?.abort();active=null;
            if(state.phase!=='signed-out')emit('paused',0);
        }else refresh();
    }
    return {visibility,refresh:()=>refresh(),dispose:()=>{clear();visible=false;active?.abort();active=null;}};
}
