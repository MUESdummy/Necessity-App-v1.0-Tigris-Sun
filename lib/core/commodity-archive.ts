import publication from '../../public/validation/commodity-pink-sheet-2026-10.json' with {type:'json'};
import {monthKey,monthLabel,type MonthRow} from './commodity-model.ts';

export type Panel={updated:string;rows:MonthRow[];fingerprint:string;retrievedAt:string;downloadUrl:string};
const archivedPath='/validation/commodity-pink-sheet-2026-10.json';

/** A reconstructed estimate must use the same completed reference month as live issuance. */
export async function resolveCommodityPanel(now:number,readLive:()=>Promise<Panel|null>){
    const expected=monthKey(now)-1;
    let panel:Panel|null=null;
    try{panel=await readLive();}catch{ /* Source, D1 or transport unavailable; check exact publication below. */ }
    if(panel?.rows.at(-1)?.month===expected)return {...panel,sourceMode:'provider' as const,archiveUrl:null};
    if(publication.referenceMonth!==monthLabel(expected)||publication.rows.at(-1)?.month!==expected||Date.parse(publication.retrievedAt)>now)
        throw new Error('No verified publication is available for the required reference month.');
    return {...publication,sourceMode:'archived-publication' as const,archiveUrl:archivedPath};
}
