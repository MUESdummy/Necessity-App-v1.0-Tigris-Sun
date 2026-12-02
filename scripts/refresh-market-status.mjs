import {readFile,writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {LISTED_MARKETS,VERIFIED_MARKETS} from '../lib/core/forecast-markets.ts';
import {checkedMarketFeed,marketFeedHash,validMeasurement} from '../lib/core/market-monitoring.ts';

export async function buildMarketFeed(report,previous,{now=Date.now(),symbols=[...Object.keys(LISTED_MARKETS),...VERIFIED_MARKETS]}={}){
    if(report?.replay)throw Error('An archival replay cannot be published as a current source check.');
    if(!report||report.checkedOn!==new Date(now).toISOString().slice(0,10)||!report.options||
        Object.keys(report.options).length!==symbols.length||!symbols.every(id=>Object.hasOwn(report.options,id)))
        throw Error('The option report must cover the entire catalog on this UTC date.');
    // The prior schema describes twelve-period checks and cannot supply a fifteen-period measurement.
    const prior=previous&&previous.feed?.schema!==1?await checkedMarketFeed(previous,now):null;
    const feed={schema:2,checkedAt:now,financeCodeHash:report.financeCodeHash,markets:{}};
    let measured=0;
    for(const id of symbols){
        const row=report.options[id];
        if(row.metric==='unavailable'){
            const priorEvidence=prior?.markets[id]?.lastMeasured;
            feed.markets[id]={status:'unavailable',reason:row.reason,...(priorEvidence?{lastMeasured:priorEvidence}:{})};
            continue;
        }
        const {hits,cases,jointHits,copperEligible,through,tapeHash,receiptHash,rollingOrigins,confidenceScore,horizon}=row;
        if(row.metric!=='range-coverage'||!row.observation)throw Error('Missing market observation: '+id);
        const {instrument,referenceAt,referencePrice,barDate,venue,sourceUrl,checkedAt,ratio,threshold,memory}=row.observation;
        const observation={instrument,referenceAt,referencePrice,barDate,venue,sourceUrl,checkedAt,ratio,threshold,memory};
        const lastMeasured={rollingOrigins,confidenceScore,horizon,financeCodeHash:feed.financeCodeHash,hits,cases,jointHits,copperEligible,through,tapeHash,receiptHash,observation};
        if(row.sourceConfirmation){
            const {source,url,from,through,sessions,maxDifferenceUsd,publicCopy}=row.sourceConfirmation;
            lastMeasured.sourceConfirmation={source,url,from,through,sessions,maxDifferenceUsd,
                ...(publicCopy?{publicCopy:{url:publicCopy.url,capturedAt:publicCopy.capturedAt,sha256:publicCopy.sha256}}:{})};
        }
        if(!validMeasurement(id,lastMeasured,now)||now-checkedAt>=86400000)throw Error('Invalid or stale source observation: '+id);
        measured++;feed.markets[id]={status:'measured',lastMeasured};
    }
    if(!measured)throw Error('No current measurements. Retain the previous financial publication.');
    const envelope={feed,sha256:await marketFeedHash(feed)};
    await checkedMarketFeed(envelope,now);
    return envelope;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
    const [reportPath,previousPath,outputPath]=process.argv.slice(2);
    const report=JSON.parse(await readFile(reportPath,'utf8'));
    let previous;
    try{previous=JSON.parse(await readFile(previousPath,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
    const result=await buildMarketFeed(report,previous);
    await writeFile(outputPath,JSON.stringify(result)+'\n');
    console.log('Verified financial publication',result.sha256,'with',Object.keys(result.feed.markets).length,'options.');
}
