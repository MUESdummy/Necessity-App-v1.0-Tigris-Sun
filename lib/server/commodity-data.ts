import {commodityConsensus} from '../core/public-consensus.ts';
import {commodityIds,commodityLeadMonths,forecastCommodity,type Commodity} from '../core/commodity-model';
import {parsePinkSheet,discoverWorkbook} from '../core/pink-sheet';
import {boundedBytes,boundedText,cacheRead} from './feeds';
import {HttpError} from './http';
import {resolveCommodityPanel,type Panel} from '../core/commodity-archive';
import {withinResearchBudget} from './research-deadline';
import comparisons from '../../public/validation/domain-comparisons.json' with {type:'json'};
import {commodityPrecisionModel,precisionForecast} from '../core/commodity-precision';
import {publishedCommodityForecast} from '../core/commodity-receipt';
import {goldMacroData} from './gold-macro-data';
import {loadGoldMarketBridge} from './gold-market-bridge';

const sourceUrl='https://www.worldbank.org/en/research/commodity-markets';
const knownWorkbook='https://thedocs.worldbank.org/en/doc/74e8be41ceb20fa0da750cda2f6b9e4e-0050012026/related/CMO-Historical-Data-Monthly.xlsx';
export async function currentPanel(now:number,signal:AbortSignal){
    async function download(downloadUrl:string):Promise<Panel>{
        const response=await fetch(downloadUrl,{signal:AbortSignal.any([signal,AbortSignal.timeout(12_000)]),redirect:'manual'});
        if(response.status<200||response.status>=300)throw new Error('Workbook unavailable');
        const data=await boundedBytes(response,5_000_000);
        const verified=parsePinkSheet(data);
        if(!commodityLeadMonths(verified.rows.at(-1)!.month,now) || verified.rows.some((r,i)=>
            (i>0&&r.month!==verified.rows[i-1].month+1)||commodityIds.some(id=>!Number.isFinite(r.values[id])||r.values[id]<=0)))
            throw new Error('Workbook has no qualifying complete monthly panel');
        const hash=await crypto.subtle.digest('SHA-256',new Uint8Array(data));
        return {...verified,downloadUrl,retrievedAt:new Date(now).toISOString(),fingerprint:[...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('')};
    }
    // Retain the last valid provider edition across month rollovers or temporary outages.
    const snapshot=await cacheRead('commodity-pink-sheet:v3',6*3600000,async()=>{
        let known:Panel|null=null;
        try{known=await download(knownWorkbook);}catch{ /* The official index may point to a replacement. */ }
        if(known&&commodityLeadMonths(known.rows.at(-1)!.month,now)===2)return known;
        try {
            signal.throwIfAborted();
            const page=await fetch(sourceUrl,{headers:{Accept:'text/html'},signal:AbortSignal.any([signal,AbortSignal.timeout(6500)]),redirect:'manual'});
            if(page.status<200||page.status>=300)throw new Error('Benchmark index unavailable.');
            const current=discoverWorkbook(await boundedText(page,1_000_000));
            if(current!==knownWorkbook || !known)return await download(current);
        }catch(e){
            if(!known)throw e;
        }
        if(!known)throw new Error('Benchmark workbook unavailable.');
        return known;
    },signal);
    if(!snapshot||!commodityLeadMonths(snapshot.rows.at(-1)!.month,now))throw new HttpError(503,'A current World Bank monthly benchmark panel is unavailable. Retry after the latest monthly publication.');
    return snapshot;
}
export async function commodityReport(id?:Commodity){
    return withinResearchBudget(35_000,async(signal)=>{
        const now=Date.now();
        const panel=resolveCommodityPanel(now, () => withinResearchBudget(20_000, liveSignal =>
            currentPanel(now, AbortSignal.any([signal, liveSignal])), () => new Error('Live publication check timed out.')))
            .catch(() => {throw new HttpError(503,'A recent, verified World Bank monthly benchmark panel is unavailable. Retry after the latest publication.');});
        const [data, macro, market] = await Promise.all([
            panel,
            id === 'gold' ? goldMacroData(signal) : null,
            id === 'gold' ? panel.then(p=>loadGoldMarketBridge(now,signal,p.leadMonths===3?1:0)) : null,
        ]);
        const {rows,...meta}=data;
        if(id) {
            const comparison=forecastCommodity(rows,id,now);
            const precision=precisionForecast(rows,id,now,macro?.panel,market?.bridge);
            return {
                publishedForecast:publishedCommodityForecast(comparison,precision), receiptVersion:2,
                publicConsensus:commodityConsensus(id,comparison.targetMonth,now),
                compatibility:{topLevelPriceFields:'legacy-comparison',publishedDetails:'precision'},
                ...comparison,...meta,sourceUrl,precision,
                ...(macro && {macroEvidence:macro.evidence}),
                ...(market && {bridgeEvidence:market.bridgeEvidence}),
            };
        }
        const edition=comparisons.commodities;
        const canShowReplay=data.leadMonths===2 && edition.model===commodityPrecisionModel && comparisons.checked<=new Date(now).toISOString().slice(0,10);
        return {options:commodityIds.map(id=>{
            // Preserve the original point-tolerance fields for existing API clients.
            const {hits,count,referenceMonth}=forecastCommodity(rows,id,now);
            const replay=edition.targets[id];
            const rangeReplay=canShowReplay?{model:edition.model,checked:comparisons.checked,
                issueDate:edition.issueDate,through:replay.lastTarget,hits:replay.hits,count:replay.cases}:null;
            return {id,hits,count,referenceMonth,rangeReplay};
        }),...meta,sourceUrl};
    },()=>new HttpError(503,'The benchmark research time limit was reached. Please retry.'));
}
