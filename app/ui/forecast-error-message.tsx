'use client';
import { useEffect } from 'react';
import { usePreviewAccess } from './preview-access';
export function ForecastErrorMessage({error}:{error:string|Error}) {
    const {recordUsed}=usePreviewAccess();
    useEffect(()=>{
        if(typeof error==='object'&&'code' in error&&error.code==='DEMO_USED')
            recordUsed('canOpenPrevious' in error&&error.canOpenPrevious===true);
    },[error,recordUsed]);
    if(!error)return null;
    const canOpen=typeof error!=='string'&&'canOpenPrevious' in error&&error.canOpenPrevious===true;
    return <p role="alert" className="error">{typeof error==='string'?error:error.message}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- A document navigation reinitializes the workspace on the saved-results tab. */}
        {canOpen&&<> <a className="text-action" href="/?view=previous">Open saved forecast</a></>}
    </p>;
}
