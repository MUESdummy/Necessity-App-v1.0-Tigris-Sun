import publication from '../../public/validation/commodity-pink-sheet-2026-10.json' with {type:'json'};
import {commodityLeadMonths,monthLabel,type MonthRow} from './commodity-model.ts';

export type Panel={updated:string;rows:MonthRow[];fingerprint:string;retrievedAt:string;downloadUrl:string};
const archivedPath='/validation/commodity-pink-sheet-2026-10.json';

/** Freeze the newest verified eligible observation. Its actual month determines the replay lead. */
export async function resolveCommodityPanel(now:number,readLive:()=>Promise<Panel|null>){
    let panel:Panel|null=null;
    try{panel=await readLive();}catch{ /* Try the dated official copy below. */ }
    const liveMonth=panel?.rows.at(-1)?.month??NaN;
    const archivedMonth=publication.rows.at(-1)!.month;
    const archivedLead=publication.referenceMonth===monthLabel(archivedMonth)&&Date.parse(publication.retrievedAt)<=now
        ?commodityLeadMonths(archivedMonth,now):null;
    const liveLead=panel&&Date.parse(panel.retrievedAt)<=now?commodityLeadMonths(liveMonth,now):null;
    if(panel&&liveLead&&(!archivedLead||liveMonth>=archivedMonth))
        return {...panel,leadMonths:liveLead,sourceMode:'provider' as const,archiveUrl:null};
    if(archivedLead)return {...publication,leadMonths:archivedLead,sourceMode:'archived-publication' as const,archiveUrl:archivedPath};
    throw new Error('No verified publication is available for the required reference month.');
}
