'use client';
import {LiveEvidence} from './live-evidence';
import { usePublicOutlookAccess } from './preview-access';
import {ForecastCutoff} from './forecast-cutoff';
import {ForecastErrorMessage} from './forecast-error-message';
import {useEffect,useState,useRef} from 'react';
import {readForecastResponse} from './forecast-response';
import {Button} from '@/components/ui/button';
import {commodityTargets,commodityIds,type Commodity,type CommodityEstimate} from '@/lib/core/commodity-model';
import {ResultExplanation} from './result-explanation';
import {trackRecord} from '@/lib/core/track-record';
import type {CommodityPrecision} from '@/lib/core/commodity-precision';
import {commodityTargetPeriod,publishedCommodityForecast,type PublishedCommodityForecast} from '@/lib/core/commodity-receipt';
import type {GoldBridgeEvidence} from '@/lib/core/gold-market-bridge';
import type {GoldMacroEvidence} from '@/lib/core/gold-macro';
import type {ResultEvidence} from '@/lib/core/result-explanation';
import {PriceOutlook} from './price-outlook';

import type {WithConsensus} from '@/lib/core/public-consensus';
import {CopperScope} from './public-consensus';

type Provenance={sourceMode:'provider'|'archived-publication';archiveUrl:string|null;updated:string;retrievedAt:string;leadMonths?:2|3};
export type CommodityReport=CommodityEstimate&Provenance&WithConsensus&{publishedForecast?:PublishedCommodityForecast;precision?:CommodityPrecision;bridgeEvidence?:GoldBridgeEvidence;macroEvidence?:GoldMacroEvidence;updated:string;sourceUrl:string;downloadUrl:string;fingerprint:string;retrievedAt:string};
type Option={id:Commodity;referenceMonth:string;rangeReplay?:{issueDate:string;through:string;hits:number;count:number}|null};
export function CommodityDesk(){
    const {available,status,recordResult}=usePublicOutlookAccess();
    const [id,select]=useState<Commodity|''>(''),[options,setOptions]=useState<Option[]>([]),[result,setResult]=useState<CommodityReport|null>(null);
    const [catalogError,setCatalogError]=useState(''),[forecastError,setForecastError]=useState<Error|null>(null);
    const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[attempt,reload]=useState(0);
    const [catalogSource,setCatalogSource]=useState<Provenance|null>(null);
    const running=useRef<AbortController|null>(null);
    useEffect(()=>{
        const ctrl=new AbortController();
        fetch('/api/commodities',{signal:ctrl.signal}).then(async r=>{
            const data=await readForecastResponse<Partial<Provenance>&{options?:Option[]}>(r,'The price history is temporarily unavailable. Please try again.');
            if(!Array.isArray(data.options))throw new Error('The price history is temporarily unavailable. Please try again.');
            if(!ctrl.signal.aborted){setOptions(data.options);setCatalogSource(data as Provenance);}
        }).catch(e=>{if(!ctrl.signal.aborted)setCatalogError(e.message);}).finally(()=>{if(!ctrl.signal.aborted)setLoading(false);});
        return ()=>{ctrl.abort();running.current?.abort();};
    },[attempt]);
    async function run(){
        if(!id||busy)return;
        const ctrl=new AbortController();running.current=ctrl;setBusy(true);setForecastError(null);setResult(null);
        try{
            const response=await fetch('/api/commodities?target='+id,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:ctrl.signal});
            const data=await readForecastResponse<CommodityReport>(response,'The forecast could not be loaded. Please try again.');
            if(data.id!==id)throw new Error('The forecast did not match your selection. Please try again.');
            if(!ctrl.signal.aborted){setResult(data);recordResult();}
        }catch(e){if(!ctrl.signal.aborted)setForecastError(e instanceof Error?e:new Error('Could not complete the forecast.'));}
        finally{if(!ctrl.signal.aborted)setBusy(false);}
    }
    const picked=id?commodityTargets[id]:null;
    const selectedOption=options.find(o=>o.id===id);
    const provenance=result??catalogSource;
    return <section className="trial-result">
        <h2>Monthly commodity prices</h2><p>Choose a commodity to estimate its average price over the next full month.</p>
        <label className="field-label" htmlFor="commodity-target">Commodity</label>
        <select id="commodity-target" value={id} disabled={busy} onChange={e=>{select(e.target.value as Commodity|'');setResult(null);setForecastError(null);}}>
            <option value="">Choose a commodity</option>{commodityIds.map(k=><option value={k} key={k}>{commodityTargets[k].label}</option>)}
        </select>
        <ForecastCutoff kind="commodity" through={result?commodityTargetPeriod(result.targetMonth).through:undefined}/>
        <LiveEvidence kind="commodity" target={id}/>
        {picked&&<details className="research-detail"><summary>Price history and source</summary>
            <p>{picked.series} · {picked.unit}. {picked.basis}</p>
            {selectedOption?.rangeReplay&&<p>The price range used in the {selectedOption.rangeReplay.issueDate} edition included {selectedOption.rangeReplay.hits} of {selectedOption.rangeReplay.count} monthly averages through {monthName(selectedOption.rangeReplay.through)}. A new forecast checks the inputs available today.</p>}
            {provenance?.sourceMode==='archived-publication'&&<p>The live World Bank download was unavailable. The app used the verified copy retrieved {provenance.retrievedAt.slice(0,10)}. {provenance.archiveUrl&&<a href={provenance.archiveUrl} target="_blank" rel="noopener noreferrer">Open the verified price history</a>}</p>}
        </details>}
        {selectedOption&&<p className="muted-note">Latest verified monthly price: {monthName(selectedOption.referenceMonth)}.{provenance?.sourceMode==='archived-publication'?' Using an archived World Bank publication.':''}
            {provenance?.leadMonths===3&&' The previous calendar month’s benchmark is still unverified. This outlook uses the older price and tests the same three-month gap on past prices.'}</p>}
        {available&&<Button className="calculate-button commodity-forecast-action" disabled={!id||busy||loading} onClick={run}>{busy?'Checking prices and earlier forecasts…':'Forecast monthly price · no copper'}</Button>}
        {picked&&status?.used&&!result&&<div className="preview-completion">
            <strong>Your monthly forecast preview has been used.</strong>
            <p>Monthly commodities use the quick preview. You can still check this benchmark’s published price.{status.canOpenPrevious&&<> <a href="/?view=previous">Open your saved forecast</a>.</>}</p>
            <CopperScope gold={id==='gold'}/>
        </div>}
        <span className="sr-only" role="status">{busy?'Preparing the forecast.':result?'Forecast ready for '+commodityTargets[result.id].label+'.':''}</span>
        {catalogError&&<p role="alert" className="error">{catalogError} <button className="text-action" onClick={()=>{setLoading(true);setCatalogError('');reload(n=>n+1);}}>Refresh histories</button></p>}
        {forecastError&&<ForecastErrorMessage error={forecastError}/>}
        {result&&picked&&<CommodityOutcome result={result}/>}
    </section>;
}

const unitNames:Record<string,string>={
    'USD/troy oz':'per troy ounce',
    'USD/metric ton':'per metric ton',
    'USD/barrel':'per barrel',
    'USD/MMBtu':'per million British thermal units',
};
const usd=(value:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:0,maximumFractionDigits:2}).format(value);
const percent=(value:number)=>Number(value.toFixed(1))+'%';
const monthName=(month:string)=>new Intl.DateTimeFormat('en-GB',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T00:00:00Z'));
function monthPeriod(period:{from:string;through:string}) {
    return Number(period.from.slice(-2))+'–'+Number(period.through.slice(-2))+' '+monthName(period.from.slice(0,7));
}

type Dynamics=NonNullable<CommodityPrecision['entDynamics']>;
const score=(value:number)=>(value>0?'+':'')+value.toFixed(3);
function entSource(result:CommodityReport) {
    return {label:'ENT Practical Application · threshold and persistence equations',
        url:result.theory.repository+'/blob/'+result.theory.revision+'/ENT%20Practical%20Application.%20.pdf'};
}
function pressureReading(d:Dynamics) {
    const groups=[...d.familyScores].sort((a,b)=>b.score-a.score);
    const high=groups[0],low=groups.at(-1);
    const signals=[
        high&&high.score>0?high.label+' gave the strongest upward signal':'',
        low&&low.score<0?low.label+' gave the strongest downward signal':'',
    ].filter(Boolean).join(', while ');
    const condition=d.tau>=d.threshold
        ?'The combined reading reached the model’s threshold for unusually strong support'+(d.monthsAbove>1?' and has stayed there for '+d.monthsAbove+' months':' this month')+'.'
        :'Taken together, those signals fell short of the model’s threshold for unusually strong support.';
    const history=d.persistence<0?' Over recent months, the readings have leaned below that line.':d.persistence>0?' Over recent months, the readings have leaned above that line.':'';
    return (signals?'In '+monthName(d.stateMonth)+', '+signals+'. ':'')+condition+history;
}
function EntReadings({result}:{result:CommodityReport}) {
    const d=result.precision?.entDynamics;
    if(!d)return null;
    const groups=d.familyScores;
    const cases=result.precision!.cases;
    const above=cases.every(c=>typeof c.aboveThreshold==='boolean')?cases.filter(c=>c.aboveThreshold):null;
    const aboveHits=above?.filter(c=>c.hit).length??0;
    const aboveWinsWithoutEnt=above?.filter(c=>c.noStructureHit).length??0;
    const littleEvidence=above?trackRecord(aboveHits,above.length)?.wide??true:false;
    return <section className="commodity-dynamics">
        <h4>What entered the ENT calculation?</h4>
        <p>Each number measures how unusual a recent move was for that group. Positive scores count toward support for firmer prices. Negative scores count toward pressure in the other direction. The model also counts disagreement between groups and the size of the commodity’s own price move as disruption.</p>
        <div className="method-table-wrap"><table><caption>Market groups used for {monthName(d.stateMonth)}</caption>
            <thead><tr><th scope="col">Market group</th><th scope="col">Signed score</th></tr></thead>
            <tbody>{groups.map(group=><tr key={group.label}><th scope="row">{group.label}</th><td>{score(group.score)}</td></tr>)}</tbody>
        </table></div>
        {groups.some(g=>g.label==='US interest rates')&&<p>The model treats rising US rates and a strengthening dollar as potential pressure on gold. These are assumptions about how markets are connected. {result.precision?.bridgeDate?'The gold fund’s share price enters the dollar estimate separately.':''}</p>}
        <p>Support ({d.support.toFixed(3)}) divided by disruption ({d.disruption.toFixed(3)}) plus the 0.05 offset in the denominator gave a ratio of {d.tau.toFixed(3)}. Its threshold was {d.threshold.toFixed(3)}. The signed distance from that line was {score(d.margin)}.</p>
        <p>The threshold came from {d.nullRuns} simulated histories. Each independently draws {d.nullBlockMonths}-month stretches for each group from {d.trainingMonths} earlier months ({monthName(d.trainingFrom)} through {monthName(d.trainingThrough)}). The model uses the 95th percentile of the highest readings in those histories, with a floor just above one.</p>
        <p>The model’s memory score moved from {score(d.previousPersistence)} to {score(d.persistence)}. It ranges from −1 to +1. Recent months carry more weight, with older contributions halving every {d.halfLifeMonths} months. The observed reading crossed the threshold {d.crossingsLast12} {d.crossingsLast12===1?'time':'times'} in the most recent 12 months.</p>
        {above&&<p>At the time of {above.length} of the {cases.length} earlier forecasts, the reading was at or above its threshold. {above.length>0&&<>The full model caught {aboveHits} of these outcomes. Removing the ENT calculation caught {aboveWinsWithoutEnt}. </>}{littleEvidence?'There are too few such cases to tell whether reaching the threshold improves the forecast.':''}</p>}
        <p>Setting the {d.neutralizedFamily.label} input to neutral and keeping the other groups fixed would change the ratio to {d.neutralizedFamily.tau.toFixed(3)} ({score(d.neutralizedFamily.change)}). This checks how sensitive the balance reading is to one group.</p>
    </section>;
}
function commodityExplanation(result:CommodityReport):ResultEvidence {
    const precision=result.precision;
    const {label}=commodityTargets[result.id];
    const sources=[{label:'World Bank commodity markets',url:result.sourceUrl},{label:'Monthly benchmark workbook',url:result.downloadUrl}];
    const reference='The last published monthly average was '+usd(result.reference)+' in '+monthName(result.referenceMonth)+'.';
    const peers=result.driverScores.map(d=>commodityTargets[d.id].label).join(', ');
    const assumptions='The current month is still incomplete. The result predicts the average across the following full month. A sudden shortage, policy change or market shock could make earlier comparisons a poor guide. The historical prices come from a publication that may include later revisions.';
    if(!precision)return {
        summary:reference+' The model found 12 earlier months when the price and related markets behaved similarly. What happened after those months points to an average '+(result.estimate>=result.reference?'above':'below')+' the last reported price.',
        mechanics:'The model searched the previous ten years for similar changes in price, volatility and the balance of pressure across connected markets. It used the average subsequent price movement to make the estimate. The size of earlier misses set the price range.',
        assumptions,
        counterevidence:'Average price error was '+percent(result.mape)+' for the original model and '+percent(result.baselineMape)+' for carrying the last reported price forward. Smaller errors mean closer estimates.',
        connections:'The model compared changes in '+label+' with changes in these prices: '+peers+'. Several markets can move together for different reasons.',
        validation:result.rangeHits+' of '+result.count+' historical monthly averages fell inside the ranges that had been calculated for them. Tests ran from '+monthName(result.historicalFrom)+' through '+monthName(result.historicalTo)+'.',
        sources,
    };
    const macro=precision.macroDrivers.map(d=>d.label);
    const bridgeDate=precision.bridgeDate;
    const bridge=bridgeDate&&precision.bridgeForecast!==null
        ?' Shares in a gold-backed fund (GLD) supplied a newer reading on '+bridgeDate+'. Applying the fund’s price change since the benchmark reference month to the gold benchmark gives '+usd(precision.bridgeForecast)+' per troy ounce. The forecast gives that update and the estimate from monthly patterns equal weight.'
        :'';
    const confidenceCheck='To allow for a run of good or bad months, the model also repeated the test by sampling groups of six consecutive forecasts. It shows the outer ends of those results and a standard 95% interval for the historical hit rate, rounded out to whole percentages.';
    const dynamics=precision.entDynamics;
    const samePrice=dynamics&&usd(precision.noStructureEstimate)===usd(precision.estimate);
    const priceEffect=!dynamics?'':samePrice?'Removing the ENT calculation gave the same central price, '+usd(precision.estimate)+'.':'Removing the ENT calculation gave a central price of '+usd(precision.noStructureEstimate)+', compared with '+usd(precision.estimate)+' for the full model.';
    const thresholdExplanation=dynamics?pressureReading(dynamics)+' eNecessity used earlier months with a similar pattern'+(bridgeDate?' and the '+bridgeDate+' price of a gold-backed fund':'')+' to estimate the price. '+priceEffect:'';
    const referenceHit=precision.baselineHits;
    const difference=precision.hits-referenceHit;
    const comparison=difference===0?'The full model and carrying forward the last monthly price caught the same number of monthly averages.':'Compared with carrying the last monthly price forward, the full model caught '+Math.abs(difference)+(difference>0?' more ':' fewer ')+(Math.abs(difference)===1?'month.':'months.');
    return {
        summary:dynamics?thresholdExplanation:reference+' To estimate how far the price could move, eNecessity checked what happened after earlier months when related markets moved in similar ways. It combined that result with the last known price.'+bridge+' '+comparison,
        mechanics:'The model chose 12 earlier months with similar price moves and swings. It gave equal weight to their typical percentage move and to keeping the last known price.'+bridge+' It then tested a range '+percent(precision.widthPercent)+' wide relative to the starting price. The same rule was applied to each earlier forecast before checking the final price. '+confidenceCheck,
        assumptions:assumptions+(result.id==='gold'&&!bridgeDate?' The gold-fund update was omitted. The current quote and historical records needed to test it together did not qualify.':'')+(result.id==='gold'&&!macro.length?' The calculation had insufficient verified current and historical economic readings to include them.':''),
        counterevidence:'On equally wide ranges, simply keeping the last price caught '+referenceHit+' of '+precision.count+' monthly averages. The full model caught '+precision.hits+'. Its central estimate missed the observed price by '+percent(precision.mape)+' on average. Keeping the last price missed by '+percent(precision.baselineMape)+'.',
        connections:'The model checked how metals, fuel and grain prices moved together. Those prices can reflect changes in demand or production costs. '+(macro.length?'The calculation also used '+macro.join(', ')+(precision.macroReferenceMonth?' for '+monthName(precision.macroReferenceMonth):'')+'.':'The calculation had no separate interest-rate or currency input.')+' Moving together does not prove that one market caused another to change.',
        validation:'From '+monthName(precision.historicalFrom)+' through '+monthName(precision.historicalTo)+', '+precision.hits+' of '+precision.count+' tested monthly averages fell in their ranges. Among the most recent '+precision.recentCount+', '+precision.recentHits+' fell inside. Related or revised observations can make the reliability estimate too optimistic.',
        details:[{label:'The role of ENT',terms:['ent','threshold','axioms','theory','persistence','crossing'],source:entSource(result),answer:(dynamics?thresholdExplanation+' The ratio was '+dynamics.tau.toFixed(3)+' against a threshold of '+dynamics.threshold.toFixed(3)+'. ':'')+'The calculation groups related markets and compares movements that support a trend with movements that disrupt it. It looks for earlier months with a similar balance. Removing the ENT term from the model placed '+precision.noStructureHits+' of '+precision.count+' monthly averages in range. The full model placed '+precision.hits+' in range.'+(Number.isFinite(precision.noStructureMape)?' Average price error was '+percent(precision.mape)+' for the full model and '+percent(precision.noStructureMape)+' with the ENT terms removed.':'')}],
        sources:[...sources,entSource(result),
            ...(result.archiveUrl?[{label:'Verified commodity price history',url:result.archiveUrl}]:[]),
            ...(macro.length&&result.macroEvidence?.archiveUrl?[{label:'Archived economic indicators',url:result.macroEvidence.archiveUrl}]:[]),
            ...(bridgeDate&&result.bridgeEvidence?[{label:'SPDR Gold Shares · fund and historical data',url:'https://www.spdrgoldshares.com/usa/gld/'},{label:'Gold fund closing prices used in this forecast',url:result.bridgeEvidence.sourceUrl}]:[]),...precision.macroDrivers.map(d=>({label:d.label,url:d.sourceUrl}))],
    };
}

export function CommodityOutcome({result}:{result:CommodityReport}) {
    const picked=commodityTargets[result.id];
    const precision=result.precision;
    const published=result.publishedForecast??(precision&&publishedCommodityForecast(result,precision));
    const period=published?.period??commodityTargetPeriod(result.targetMonth);
    const priceUnit=published?.unit??picked.unit;
    const unit=unitNames[priceUnit]??priceUnit;
    const band=published??result;
    const movement=usd(band.estimate)===usd(result.reference)?'about the same as':band.estimate>result.reference?'above':'below';
    const history=trackRecord(result.rangeHits,result.count);
    const record=published?.historicalCoverage;
    const coverage=record?{low:record.lowPercent,high:record.highPercent,hits:record.hits,count:record.count,recent:record.recent}
        :history&&{low:history.percentLow,high:history.percentHigh,count:result.count,hits:result.rangeHits};
    const cases=precision?.cases??result.cases;
    const fund=precision?.bridgeForecast;
    const fundHits=precision?.bridgeOnlyHits;
    const strongerFund=precision&&fund!=null&&fundHits!=null&&fundHits>precision.hits;
    const comparison=strongerFund&&<>A simpler estimate using the gold fund alone gives <strong>{usd(fund)}</strong>{fund<band.lower?', below this range':fund>band.upper?', above this range':''}. It caught {fundHits} of the same {precision.count} monthly averages, compared with {precision.hits} for the full model.</>;
    return <>
        <PriceOutlook period={(published?.label??picked.label)+' · '+monthPeriod(period)}
            range={usd(band.lower)+' to '+usd(band.upper)} unit={unit}
            reading={<>{published?.label??picked.label} could average <strong>{usd(band.estimate)} {unit}</strong>, {movement} the {monthName(result.referenceMonth)} average of {usd(result.reference)}. A single day’s price can go higher or lower.</>}
            outcome="monthly average" publicConsensus={result.publicConsensus} coverage={coverage} comparison={comparison}/>
        <CopperScope gold={result.id==='gold'}/>
        <ResultExplanation explanation={commodityExplanation(result)}><EntReadings result={result}/></ResultExplanation>
        {precision&&<details className="research-detail"><summary>Compare with the original price forecast</summary>
            <p>The original model estimated {usd(result.lower)} to {usd(result.upper)} {unit}, with a central estimate of {usd(result.estimate)}. Its earlier ranges caught {result.rangeHits} of {result.count} monthly averages.</p>
            <p>Using the same width as the new forecast, the original model caught {precision.priorModelHits} of {precision.count} tested outcomes. Simply using the last price caught {precision.baselineHits}. The new model caught {precision.hits}.</p>
            <p>With the ENT part of the calculation removed, the range caught {precision.noStructureHits} of the same {precision.count} outcomes.</p>
            {precision.macroDrivers.length>0&&<p>Removing the economic indicators placed {precision.noMacroHits} of {precision.count} outcomes in range.</p>}
            {precision.bridgeDate&&<p>Removing the gold fund price update placed {precision.noBridgeHits} of {precision.count} outcomes in range. Using the fund update alone placed {precision.bridgeOnlyHits} in range.</p>}
        </details>}
        <details className="research-detail"><summary>Check the earlier forecasts and prices</summary>
            <p>Prices are in US dollars {unit}. The comparison uses the World Bank publication retrieved on {result.retrievedAt.slice(0,10)}. <a href={result.downloadUrl} target="_blank" rel="noopener noreferrer">Monthly benchmark data</a></p>
            <div className="method-table-wrap"><table><thead><tr><th>Month</th><th>Estimate</th><th>Range</th><th>Actual average</th></tr></thead>
            <tbody>{cases.map(c=><tr key={c.target}><th scope="row">{monthName(c.target)}</th><td>{usd(c.estimate)}</td><td>{usd(c.lower)} to {usd(c.upper)}</td><td>{usd(c.actual)}</td></tr>)}</tbody></table></div>
        </details>
    </>;
}
