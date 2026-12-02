'use client';
import { createContext, useContext } from 'react';

export type PreviewStatus={used:boolean;canOpenPrevious:boolean};

export const PreviewAccess=createContext<{available:boolean;memberPublicAccess?:boolean;status?:PreviewStatus|null;recordUsed:(readable:boolean)=>void}>({
    available:true,
    recordUsed:()=>undefined,
});
export const usePreviewAccess=()=>useContext(PreviewAccess);

// Members can rerun source-backed public outlooks without changing their saved quick preview.
export function usePublicOutlookAccess() {
    const {available,memberPublicAccess,status,recordUsed}=usePreviewAccess();
    return {available:!!memberPublicAccess||available,status:memberPublicAccess?null:status,
        recordResult:()=>{if(!memberPublicAccess)recordUsed(true);}};
}

export function GuestCompletion({canOpenPrevious,onHistory}:{canOpenPrevious:boolean;onHistory:()=>void}){
    return <div className="preview-completion">
        <strong>Free preview used</strong>
        <p>Your forecast used no copper. <a className="text-action" href="/sign-in">Sign up for trial copper and two regular copper tokens</a> to start full market research.</p>
        {canOpenPrevious&&<button type="button" className="text-action" onClick={onHistory}>Open saved forecast</button>}
    </div>;
}
