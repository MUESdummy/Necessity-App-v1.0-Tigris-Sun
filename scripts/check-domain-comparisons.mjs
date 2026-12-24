// node --use-env-proxy scripts/check-domain-comparisons.mjs [outputFile]
// Replays the dated sources. Finance and event scores retain their own audit dates.
import {isDeepStrictEqual} from 'node:util';
import previousPublication from '../public/validation/domain-comparisons.json' with {type:'json'};
import {createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import finance from '../public/validation/market-accuracy-2026-12-02.json' with {type:'json'};
import events from '../public/validation/event-accuracy.json' with {type:'json'};
import pinkSheet from '../public/validation/commodity-pink-sheet-2026-10.json' with {type:'json'};
import goldRates from '../public/validation/gold-monthly-macro.json' with {type:'json'};
import goldFund from '../public/validation/gold-bridge-2026-11-28.json' with {type:'json'};
import {commodityPrecisionModel,precisionForecast} from '../lib/core/commodity-precision.ts';
import {commodityIds} from '../lib/core/commodity-model.ts';
import {selectGoldMacro} from '../lib/core/gold-macro.ts';
import shippingPublication from '../lib/server/shipping-publication-2026-12-19.json' with {type:'json'};
import {verifiedShippingPublication} from '../lib/server/shipping-data.ts';
import {alternatePassage,shippingEstimate,shippingRoutes} from '../lib/core/shipping.ts';
import {parseSunspotCSV,attachRadio} from '../lib/server/sky-data.ts';
import {forecastSunspots,skySources} from '../lib/core/sky.ts';
import {boundedText} from '../lib/server/response-size.ts';

const now=new Date();
const day=86_400_000;
const atMidnight=Math.floor(+now/day)*day;
const scored=Object.values(finance.options).filter(row=>Number.isFinite(row.pointMapePercent));
// Reconstruct the dated commodity edition, including the issue-day rule for the gold fund.
const commodityIssue=Date.parse(goldFund.issueDate+'T23:59:59Z');
const macro=await selectGoldMacro(commodityIssue,null,goldRates);
if(!macro.panel)throw Error('The archived gold macro series failed validation.');
const commodityResults={};
for(const id of commodityIds){
    const gold=id==='gold';
    const r=precisionForecast(pinkSheet.rows,id,commodityIssue,gold?macro.panel:null,
        gold?{moves:new Map(goldFund.moves),latest:goldFund.through}:null);
    commodityResults[id]={cases:r.count,firstTarget:r.historicalFrom,lastTarget:r.historicalTo,
        hits:r.hits,sameWidthNoStructureHits:r.noStructureHits,unchangedHits:r.baselineHits,
        mape:r.mape,sameInputsMape:r.noStructureMape,unchangedMape:r.baselineMape};
}
const routes={};
for(const route of Object.keys(shippingRoutes)){
    const {latest,counts,sourceUrl}=verifiedShippingPublication(route,+now);
    const lag=(atMidnight-latest)/day;
    const peer=alternatePassage[route];
    const peerData=peer?verifiedShippingPublication(peer,+now):null;
    const result=shippingEstimate(counts,lag,peerData?.latest===latest?peerData.counts:undefined);
    routes[route]={observedThrough:new Date(latest).toISOString().slice(0,10),lag,sourceUrl,
        sha256:shippingPublication.routes[route].sha256,selectedMethod:result.selectedMethod,
        selectedMae:result.mae,baselineMae:result.baselineMae,fourWeekMae:result.recentMae,
        thresholdMae:result.candidateMae,pairedPassage:result.pairedRoute&&peerData?{route:peer,sourceUrl:peerData.sourceUrl,comparison:result.pairedRoute.comparison}:null,
        hits:result.hits,thresholdComparison:result.thresholdComparison};
}
async function load(url){
    const response=await fetch(url,{signal:AbortSignal.timeout(30_000)});
    if(!response.ok)throw Error('Could not verify '+url);
    const text=await boundedText(response,1_200_000);
    return {text,url,sha256:createHash('sha256').update(text).digest('hex')};
}
const [spots,flux]=await Promise.all([load(skySources.sunspots),load(skySources.radio)]);
const solar=forecastSunspots(attachRadio(parseSunspotCSV(spots.text,now),flux.text),now);
if(solar.flux===null)throw Error('The latest radio observation could not be matched to the sunspot record.');
const commodityEdition={model:commodityPrecisionModel,issueDate:goldFund.issueDate,priceWorkbook: pinkSheet.downloadUrl,priceWorkbookSha256:pinkSheet.fingerprint,
        goldMacroSha256:goldRates.sha256,goldFundSha256:goldFund.fingerprint,targets:commodityResults};
// Unchanged archived inputs and results retain the date on which these scores were first published.
const {checked:previousCommodityCheck,...previousCommodityEdition}=previousPublication.commodities;
const commodityChecked=isDeepStrictEqual(previousCommodityEdition,commodityEdition)
    ? previousCommodityCheck??previousPublication.checked : now.toISOString().slice(0,10);
const evidence={
    checked:now.toISOString().slice(0,10),
    finance:{checked:finance.checkedOn,source:'/validation/market-accuracy-2026-12-02.json',scored:scored.length,
        offered:Object.keys(finance.options).length,eligible:scored.filter(row=>row.copperEligible).length,
        originArchive:'/validation/market-origins-'+finance.checkedOn+'.csv.gz',
        rollingStarts:scored.reduce((n,row)=>n+row.rollingOrigins.count,0),disjointWindows:scored.reduce((n,row)=>n+row.cases,0),
        lowerPointErrorThanMatched:scored.filter(row=>row.pointMapePercent<row.matchedMapePercent).length,
        lowerPointErrorThanUnchanged:scored.filter(row=>row.pointMapePercent<row.noChangeMapePercent).length,
        lowerPointErrorThanBoth:scored.filter(row=>row.pointMapePercent<Math.min(row.matchedMapePercent,row.noChangeMapePercent)).length},
    commodities:{checked:commodityChecked,...commodityEdition},
    events:{checked:events.checked,source:'/validation/event-accuracy.json',model:events.model},
    shipping:{publicationChecked:shippingPublication.checkedAt,routes},
    solar:{sources:[spots,flux].map(({url,sha256})=>({url,sha256})),latest:solar.latest,
        testStart:solar.testStart,tests:solar.tests,hits:solar.hits,selectedMae:solar.error,unchangedMae:solar.flatError,
        radioOnlyMae:solar.radioOnlyError,thresholdMae:solar.thresholdError,thresholdComparison:solar.thresholdComparison},
};
writeFileSync(process.argv[2]??new URL('../public/validation/domain-comparisons.json',import.meta.url),JSON.stringify(evidence,null,2)+'\n');
