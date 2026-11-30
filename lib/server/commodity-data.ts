import {commodityConsensus} from '../core/public-consensus.ts';
import {commodityIds,forecastCommodity,monthKey,type Commodity} from '../core/commodity-model';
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
        if(verified.rows.at(-1)?.month!==monthKey(now)-1)throw new Error('Workbook does not contain the latest complete month');
        const hash=await crypto.subtle.digest('SHA-256',new Uint8Array(data));
        return {...verified,downloadUrl,retrievedAt:new Date(now).toISOString(),fingerprint:[...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('')};
    }
    const snapshot=await cacheRead('commodity-pink-sheet:v2:'+monthKey(now),6*3600000,async()=>{
        try{return await download(knownWorkbook);}
        catch{
            signal.throwIfAborted();
            const page=await fetch(sourceUrl,{headers:{Accept:'text/html'},signal:AbortSignal.any([signal,AbortSignal.timeout(6500)]),redirect:'manual'});
            if(page.status<200||page.status>=300)throw new Error('Benchmark index unavailable.');
            const current=discoverWorkbook(await boundedText(page,1_000_000));
            return download(current);
        }
    }) as Panel|null;
    if(!snapshot||snapshot.rows.at(-1)?.month!==monthKey(now)-1)throw new HttpError(503,'A current World Bank monthly benchmark panel is unavailable. Retry after the latest monthly publication.');
    return snapshot;
}
export async function commodityReport(id?:Commodity){
    return withinResearchBudget(35_000,async(signal)=>{
        const now=Date.now();
        const [data, macro, market] = await Promise.all([
            resolveCommodityPanel(now, () => withinResearchBudget(24_000, liveSignal =>
                currentPanel(now, AbortSignal.any([signal, liveSignal])), () => new Error('Live publication check timed out.')))
                .catch(() => {throw new HttpError(503,'A current World Bank monthly benchmark panel is unavailable. Retry after the latest publication.');}),
            id === 'gold' ? goldMacroData(signal) : null,
            id === 'gold' ? loadGoldMarketBridge(now, signal) : null,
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
        const canShowReplay=edition.model===commodityPrecisionModel && comparisons.checked<=new Date(now).toISOString().slice(0,10);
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
