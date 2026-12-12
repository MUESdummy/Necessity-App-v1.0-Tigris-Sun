import october from '../../public/validation/commodity-pink-sheet-2026-10.json' with {type:'json'};
import november from '../../public/validation/commodity-pink-sheet-2026-11.json' with {type:'json'};
import {commodityLeadMonths,monthLabel,type MonthRow} from './commodity-model.ts';

export type Panel={updated:string;rows:MonthRow[];fingerprint:string;retrievedAt:string;downloadUrl:string};
// Newest first. An earlier issue can only use an edition already captured at its cutoff.
const publications=[november,october];

/** Freeze the newest verified eligible observation. Its actual month determines the replay lead. */
export async function resolveCommodityPanel(now:number,readLive:()=>Promise<Panel|null>){
    let panel:Panel|null=null;
    try{panel=await readLive();}catch{ /* Try the dated official copy below. */ }
    const liveMonth=panel?.rows.at(-1)?.month??NaN;
    const liveLead=panel&&Date.parse(panel.retrievedAt)<=now?commodityLeadMonths(liveMonth,now):null;
    for(const publication of publications){
        const archivedMonth=publication.rows.at(-1)!.month;
        const leadMonths=commodityLeadMonths(archivedMonth,now);
        const retrievedAt=Date.parse(publication.retrievedAt);
        if(!leadMonths||publication.referenceMonth!==monthLabel(archivedMonth)||!Number.isFinite(retrievedAt)||retrievedAt>now)continue;
        if(panel&&liveLead&&liveMonth>=archivedMonth)break;
        const archiveUrl='/validation/commodity-pink-sheet-'+publication.referenceMonth+'.json';
        return {...publication,leadMonths,sourceMode:'archived-publication' as const,archiveUrl};
    }
    if(panel&&liveLead)
        return {...panel,leadMonths:liveLead,sourceMode:'provider' as const,archiveUrl:null};
    throw new Error('No verified publication is available for the required reference month.');
}
