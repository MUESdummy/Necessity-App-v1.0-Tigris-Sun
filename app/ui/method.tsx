import { appRepository, closeLabel, interests, type Branch, type Interest } from './market-interests';
import { Button } from '@/components/ui/button';
import { usdPrice } from '@/lib/core/predictions';
import { HALF_LIFE, type EntForecast } from '@/lib/core/ent-forecast';
import { ENT_BUNDLE } from '@/lib/core/ent-bundle';
import { CHANGE_DAYS, LOOKBACK, MIN_DOMAINS } from '@/lib/core/forecast-evidence';
import { marketLenses } from '@/lib/core/market-sources';
import type { Market } from '@/lib/core/forecast-markets';
import { isEnt, type Forecast } from '@/lib/core/forecast-result';
const theoryTree=(revision:string)=>ENT_BUNDLE.repository+'/tree/'+revision;
const day=(t:number)=>new Date(t).toISOString().slice(0,10);
const range=(x:{lower:number;upper:number})=>`${usdPrice(x.lower)} – ${usdPrice(x.upper)}`;

function AnalysisRecord({f}:{f:EntForecast}){
    const rolling = f.fit.protocol === 'rolling-origin';
    const rows=[['ENT extension',f.backtest.ent,f],['Same inputs, without ENT',f.backtest.standard,f.comparison.standard],['No price change',f.backtest.noChange,f.comparison.noChange]] as const;
    return <>
    <details className="research-detail" open><summary>This result: ENT state and where it came from</summary>
        <p>The model aligned {f.datasetDays} daily states from {f.priceDays} consecutive exchange closes and {f.sources.length} external series. The reference close was {usdPrice(f.referencePrice)} at {closeLabel(f.instrument,f.referenceAt)}.</p>
        <div className="method-table-wrap"><table className="ent-state-table"><thead><tr><th scope="col">Quantity</th><th scope="col">Value</th></tr></thead><tbody>{([
            ['Support S',f.state.support],['Disruption D',f.state.disruption],['Coherence ratio τ',f.state.tau],['Fitted boundary τc',f.state.threshold],['Relative resilience κ',f.state.resilience],['Persistence state',f.state.persistence]
        ] as const).map(([name,value])=><tr key={name}><th scope="row">{name}</th><td>{value.toFixed(4)}</td></tr>)}</tbody></table></div>
        <p>Current ratio is {f.state.tau>=f.state.threshold?'at or above':'below'} the fitted boundary. This classification does not determine a direction by itself.</p>
        <p>Source work took {(f.dataTimeMs/1000).toFixed(2)} s. {f.computeTimeMs>0?`Numerical work took ${(f.computeTimeMs/1000).toFixed(3)} s before writing the result.`:'The host did not report a separate numerical duration.'} Previously retrieved observations can be reused within their permitted age.</p>
        <p><a href={theoryTree(f.theoryRevision)} target="_blank" rel="noopener noreferrer">Theory revision recorded for this result</a> · {f.theoryRevision.slice(0,12)}</p>
        {f.evidenceReview&&<p>The receipt records the two manuscript revisions used for interpretation. The financial boundary is the 75th percentile of training states. Ethical Structurism proposes paired prompts and token probabilities to test contradiction in AI outputs. This market receipt records no such test. {Object.values(f.evidenceReview.manuscripts).map(m=><span key={m.sha256}> <a href={m.url} target="_blank" rel="noopener noreferrer">{m.title}, pp. {m.pages}</a>.</span>)}</p>}
        {f.theoryBundle&&<p className="hash-value">Research inventory SHA-256 recorded at issue: {f.theoryBundle.manifestSha256}</p>}
    </details>
    <details className="research-detail"><summary>Benchmarks, calibration and held-out outcomes</summary>
        <p>{rolling?'Rolling-origin model':'Fixed-fit model v1'} · {f.fit.count} training examples for the issued forecast. Their outcomes were known by {day(f.fit.trainingThrough)} UTC. Its range uses {f.fit.calibrationCount} calibration cases starting {day(f.fit.calibrationFrom)} UTC.</p>
        <p>Historical evaluation starts {day(f.fit.holdoutFrom)} UTC with one forecast every 12 market observations. {rolling?'Each forecast refits on outcomes already known at its own cutoff. Its range uses errors from earlier forecasts that have already matured.':'The coefficients and calibrated range parameters were frozen throughout this evaluation.'}</p>
        <div className="method-table-wrap"><table><caption>All three estimates use the same price cutoff and held-out outcomes</caption><thead><tr><th>Model</th><th>Target estimate</th><th>Range</th><th>Mean price error</th><th>Interval loss ↓</th><th>Range hits</th><th>±12% hits</th></tr></thead><tbody>{rows.map(([name,s,p])=><tr key={name}><th scope="row">{name}</th><td>{usdPrice(p.estimate)}</td><td>{range(p)}</td><td>{s.mape.toFixed(2)}%</td><td>{s.intervalLoss.toFixed(3)}</td><td>{s.rangeHits}/{s.count}</td><td>{s.toleranceHits}/{s.count}</td></tr>)}</tbody></table></div>
        <p>Prior direction continued in {f.backtest.aboveContinued}/{f.backtest.above} periods at or above τc and {f.backtest.belowContinued}/{f.backtest.below} below it. A zero denominator means no cases in that group. This is a diagnostic of the persistence hypothesis, with small samples.</p>
        <div className="method-table-wrap"><table><caption>Held-out prices in USD; dates in UTC</caption><thead><tr><th>Origin</th><th>Target</th><th>ENT estimate</th><th>No ENT</th><th>No change</th><th>Observed</th></tr></thead><tbody>{f.backtest.cases.map(c=><tr key={c.at}><td>{day(c.at)}</td><td>{day(c.resolvesAt)}</td><td>{usdPrice(c.ent.estimate)}</td><td>{usdPrice(c.standard.estimate)}</td><td>{usdPrice(c.noChange.estimate)}</td><td>{usdPrice(c.actual)}</td></tr>)}</tbody></table></div>
    </details>
    <details className="research-detail"><summary>Evidence actually used</summary>
        <p>{f.historyProvider??'Coinbase Exchange'} supplied the closes, traded value and intraday range. These are one evidence domain. The external sources below are timestamped separately. An accepted score changes both the fitted regression and the balance of support and disruption.</p>
        <div className="method-table-wrap"><table><thead><tr><th>Domain</th><th>Provider and interpretation</th><th>As-of observation</th><th>Standardized signal</th></tr></thead><tbody>{f.sources.map(s=><tr key={s.id}><th scope="row">{s.domain}</th><td><a href={s.sourceUrl} target="_blank" rel="noopener noreferrer">{s.provider}</a><br/>{s.interpretation}</td><td>{day(s.latest)} UTC</td><td>{s.score.toFixed(2)}</td></tr>)}</tbody></table></div>
        {f.sourceChecks.some(s=>!s.used)&&<ul>{f.sourceChecks.filter(s=>!s.used).map(s=><li key={s.id}>{s.domain}: {s.reason}.</li>)}</ul>}
        <p><a href={f.historyUrl} target="_blank" rel="noopener noreferrer">Exchange price source</a>. Download the result for source requests, observation dates, evidence fingerprints, case results and the calibration residuals.</p><p className="hash-value">Snapshot SHA-256: {f.evidenceHash}</p>
    </details>
    <details className="research-detail"><summary>What changes under stress</summary><p>These conditional recalculations perturb the recorded inputs. They test sensitivity to assumptions; they have no assigned probabilities.</p><div className="scenario-list">{f.scenarios.map(s=><article key={s.name}><h3>{s.name}</h3><p>{s.assumption}</p><div><span>Estimate</span><strong>{usdPrice(s.estimate)}</strong></div><div><span>Conditional range</span><strong>{range(s)}</strong></div></article>)}</div></details>
    </>;
}
export function Method({forecast,field,branch,market,onExplore}:{forecast?:Forecast|null;field?:Interest|'';branch?:Branch|'';market?:Market|'';onExplore?:()=>void}){
    const f=forecast&&isEnt(forecast)?forecast:null;
    if(!forecast&&field==='events'&&(branch==='politics'||branch==='geophysics')){
        const politics=branch==='politics';
        return <section className="method-page">
            <div className="page-title"><span className="eyebrow">METHOD &amp; EVIDENCE</span><h1>{politics?'How regulatory activity is estimated':'How earthquake activity is estimated'}</h1></div>
            <p>{politics?'The app counts dated proposed-rule documents for the selected US agency in the Federal Register.':'The app counts USGS earthquake records within the selected area and magnitude threshold.'} The average of the last eight complete weeks gives the expected count for the next seven full dates.</p>
            <h2 className="section-heading">How the estimate is checked</h2>
            <p>The model repeats the calculation for 16 earlier weeks and compares the average error with using the previous week alone. Explore shows the observed counts, the range derived from past errors and the exact source query for your result.</p>
            <p>{politics?'This estimates publication activity. A document count cannot tell you whether a law will pass.':'This estimates catalog activity. An individual earthquake’s time and location are outside its scope.'} This free count model uses historical records directly. ENT’s financial price equation is used for stocks, ETFs and crypto.</p>
            <ResearchSources/>
        </section>;
    }
    if(!forecast&&field!=='etfs'&&branch!=='equities'&&branch!=='crypto'){
        const detail=field==='societal'?'Choose a country and equality indicator. The result defines the statistic, the reporting period and how much the measured gap changed.'
            :field==='collectables'?'Choose a category and item. The valuation depends on comparable completed sales, their dates, the item’s specifications and the quality of the evidence.'
            :branch==='commodities'?'Choose a commodity to inspect the public benchmark, observation frequency, forecast horizon and error on earlier observations.'
            :field==='events'?'Choose an event series to see what counts as an observation, the forecast horizon, and the errors measured on earlier dates.'
            :'Choose a category and then the specific market, event, indicator or item. Its result shows the source, the figure being estimated and the available historical checks.';
        return <section className="method-page">
            <div className="page-title"><span className="eyebrow">METHOD &amp; EVIDENCE</span><h1>{branch==='commodities'?'Commodity forecasts':field?interests[field].title:'How predictions are made'}</h1></div>
            <p>{detail}</p><p>Historical accuracy belongs to a specific target, horizon and test period. An unmeasured option has no verified score.</p>
            {onExplore&&<Button variant="outline" onClick={onExplore}>Return to Explore</Button>}
            <ResearchSources/>
        </section>;
    }
    const sourceDefinitions=f?.sources??marketLenses(market||(branch==='crypto'?'BTC':'SPY'));
    const requested=f?.sourceChecks.length??sourceDefinitions.length;
    const evidencePlan=f?`This result checked ${requested} external measurements and used ${f.sources.length} alongside the price history.`
        : market||branch==='crypto'||field==='etfs'||branch==='equities'?`The selected market category checks ${requested} external measurements alongside price history.`
        :'The app selects external measurements for the chosen market and aligns them with its price history.';
    return <section className="method-page"><div className="page-title"><span className="eyebrow">METHOD & EVIDENCE</span><h1>How your forecast is made.</h1><p>Measurements, historical checks, and the limits of the ENT market model.</p></div>
        <div className="method-callout"><p><strong>The financial forecast in brief.</strong> The model uses the ENT ratio, a market-calibrated threshold and a persistence equation. How those quantities translate into prices is a testable financial adaptation. ENT’s papers do not establish forecast accuracy for these markets. Ethical Structurism in AI does not establish a pricing formula. Here, the practical commitments are to record assumptions, show conflicting evidence and withhold issuance when checks fail.</p></div>
        {forecast&&!f&&<p className="muted-note">The displayed result is from the original statistical trial. Its download preserves the older model’s inputs and calculations.</p>}
        <h2 className="section-heading">The four checks before a price forecast</h2>
        <div className="method-steps">{[
            ['Verify the target','Price history is checked for the chosen instrument. The forecast targets 12 calendar days for crypto and 12 trading sessions for a US stock or ETF. The result displays its exact reference and maturity dates.'],
            ['Align the evidence',`${evidencePlan} The price history plus at least ${MIN_DOMAINS-1} external series must qualify. Each series has a publication lag, freshness check and standardized transformation.`],
            ['Calculate the ENT state','Related inputs share a family budget. The model measures support, disruption and persistence. A fitted price equation uses those quantities alongside conventional observations. A second fitted equation uses the same data without ENT.'],
            ['Test range reliability',f && f.fit.protocol !== 'rolling-origin'?'This saved version used a frozen fit and a separate calibration block before testing later outcomes.':'At each cutoff the model refits using completed outcomes. The previous 20–24 matured 12-observation forecast errors set the bounds. The model is scored on the following outcome.']
        ].map(([title,description],i)=><article key={title}><span className="step-number">0{i+1}</span><div><h3>{title}</h3><p>{description}</p></div></article>)}</div>
        {f?<AnalysisRecord f={f}/>:<p className="muted-note">After a calculation, this page shows the actual inputs, state values and held-out outcomes for your result.</p>}
        <details className="research-detail"><summary>ENT equations and financial assumptions</summary>
            <div className="formula">τ(t) = S(t) / [D(t) + 0.05]<br/>κ(t) = τ(t) / τc<br/>dK/dt = −λK + λ tanh[τ(t) − τc]</div>
            <p>Daily indicators use up to {LOOKBACK} preceding market observations for standardization. Changes span {CHANGE_DAYS} observations. The monthly EU consumer survey uses 24 earlier releases. Standardized values are clipped to ±3. Related indicators are averaged within families, and each family has equal weight in the ratio. Support is 0.2 plus the mean positive family score divided by 3. Disruption is 0.2 plus the mean negative family magnitude divided by 3, a quarter of normalized family disagreement and a quarter of normalized positive spot stress.</p>
            <p>The boundary τc is the 75th percentile of the earlier fit-period ratio. In the ENT Practical Application paper, the boundary must exceed one and is calibrated using maxima from runs of a specified null model. The financial boundary can fall below one and has no calibrated false-alarm rate. K follows the practical paper’s lag equation with a half-life of {HALF_LIFE} market observations, measured in US trading sessions for stocks and ETFs and calendar days for crypto. The price fit adds log κ, its positive hinge and persistence × normalized trend to a regularized regression of 12-observation log returns scaled by preceding volatility.</p>
            <p>Directions and weights are declared hypotheses. Positive transaction activity is an imperfect use proxy; a steeper curve can reflect recession expectations; rising energy prices can signal demand instead of distress. A ratio can track stability without predicting price. This test covers a specific market adaptation, not ENT’s seven-constraint closure claim.</p>
        </details>
        <details className="research-detail"><summary>Confidence, ±12% and what can fail</summary>
            <p>The coverage score is the share of held-out outcomes inside the predicted range, on a scale of 0–100. The separate ±12% count tests |observed − estimate| ≤ 0.12 × estimate. Neither is a probability for the next result. The range is free to exceed ±12% on either side.</p>
            <p>Average price error is mean |observed − estimate| / observed. The interval loss rewards narrower ranges and penalizes misses, with the same nominal target across the three models. The app reports when ENT fails to improve both tests against both benchmarks. Each saved result records the fit and range-calibration method used when it was issued.</p>
            <p>Chronological splits and conservative lags reduce leakage. Some providers revise their historical series and timestamp observations rather than original releases. Retrospective scores use today’s eligible series and their currently published historical values. Revisions and changes in which series were available can bias those scores. Markets and evidence channels can move together; 20–24 intervals do not justify a high-confidence forecast. A stronger claim needs dated prospective results across regimes and assets.</p>
        </details>
        <details className="research-detail"><summary>Source definitions, lags and independence</summary>
            <div className="method-table-wrap"><table><thead><tr><th>Domain</th><th>Observation/source</th><th>Lag in calendar days</th></tr></thead><tbody>{sourceDefinitions.map(s=><tr key={s.id}><th scope="row">{s.domain}</th><td><a href={s.sourceUrl} target="_blank" rel="noopener noreferrer">{s.provider}</a> · {s.id}</td><td>{s.lag}</td></tr>)}</tbody></table></div>
            <p>{f?'The table lists the external measurements used in this result.':market?'The table lists the external measurements requested for '+market+'.':branch==='crypto'?'The table shows Bitcoin as an example. Each crypto run selects the network and attention series available for its asset.':'The table lists measurements shared by US markets and crypto. Crypto also checks network activity, attention and stablecoin supply.'} Several economic series share FRED as their distributor. They can reflect overlapping underlying conditions. Numerical inputs come from defined time series. A separate search checks market-related regulatory documents, company filings when applicable, and news coverage. Each result lists which sources responded. Unscored headlines are provided as context.</p>
        </details>
        <details className="research-detail"><summary>Demo copper and the 70% minimum</summary><p>Enrollment grants two free copper to a verified account. The backend first computes a free market check. It offers a commitment only when at least 70% of held-out outcomes landed inside the range and at least 70% fell within ±12% of the point estimate. An account needs one available copper. Choose wallet delivery or, when available, opt in to email reminders and results.</p><p>Confirmation holds one copper until the target close is verified. The copper is consumed if the close falls within ±12% of the estimate, and returned if it misses. A missing exchange close is not scored as a miss. These historical thresholds, the nominal 80% range target and the realized outcome measure different things.</p></details>
        <details className="research-detail"><summary>Global changes and human activity</summary><p>Economic observations become available on different schedules. A fresh calculation cannot make a daily, weekly or monthly source instantaneous. Attention and activity proxies cover only part of social behavior, and a price response does not identify a political cause. Check the source dates and omitted series for this particular result.</p></details>
        <ResearchSources/>
    </section>;
}

function ResearchSources(){
    return <>
        <h2 className="section-heading">Research sources</h2><div className="source-list">
            <a href={theoryTree(ENT_BUNDLE.revision)} target="_blank" rel="noopener noreferrer"><div><strong>ENT dissemination repository on GitHub</strong><span>Source revision {ENT_BUNDLE.revision.slice(0,12)}</span></div></a>
            <a href={ENT_BUNDLE.manifestPath} target="_blank" rel="noopener noreferrer"><div><strong>ENT research inventory</strong><span>{ENT_BUNDLE.mainFiles} repository files, {ENT_BUNDLE.wikiFiles} wiki files and {ENT_BUNDLE.releaseAssets} release assets, with individual checksums and source links.</span></div></a>
            <a href="https://philarchive.org/rec/PAOQVJ" target="_blank" rel="noopener noreferrer"><div><strong>ENT practical applicability paper</strong><span>Coherence ratio and persistence equation</span></div></a>
            <a href="https://otexts.com/fpp3/tscv.html" target="_blank" rel="noopener noreferrer"><div><strong>Forecast evaluation</strong><span>Time-ordered tests</span></div></a>
            <a href="/ent-method.md" download><div><strong>Market model specification</strong><span>Financial mapping, source contracts and falsification criteria</span></div></a>
            <a href="/demo-audit.md" download><div><strong>Previous demo audit</strong><span>September repair record</span></div></a>
        </div><div className="open-source-panel"><div><h2>Application source</h2><p>Explore the forecast engine, wallet, tests and documentation on GitHub. The ZIP contains the source for this version of the app.</p><Button variant="outline" asChild><a href={appRepository} target="_blank" rel="noopener noreferrer">Open the GitHub repository</a></Button> <Button variant="outline" asChild><a href="/source/necessity-source.zip" download>Download complete source</a></Button></div></div>
    </>;
}
