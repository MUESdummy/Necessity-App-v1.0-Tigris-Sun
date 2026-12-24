import { DomainMethods } from './domain-methods';
import { PanamaEvidence } from './panama-evidence';
import { appRepository, closeLabel, type Branch, type Interest } from './market-interests';
import { Button } from '@/components/ui/button';
import { HALF_LIFE, type EntForecast } from '@/lib/core/ent-forecast';
import { ENT_BUNDLE } from '@/lib/core/ent-bundle';
import { ENT_REVIEW } from '@/lib/core/ent-review';
import alignment from '@/public/ent-bundle/market-application-v3.json';
import { MIN_DOMAINS } from '@/lib/core/forecast-evidence';
import { COPPER_CONFIDENCE_FLOOR, MIN_COPPER_STUDIES } from '@/lib/core/copper-confidence';
import { marketLenses } from '@/lib/core/market-sources';
import { marketPrice, listingCurrency, type Market } from '@/lib/core/forecast-markets';
import { isEnt, type Forecast } from '@/lib/core/forecast-result';
const theoryTree=(revision:string)=>ENT_BUNDLE.repository+'/tree/'+revision;
const day=(t:number)=>new Date(t).toISOString().slice(0,10);

function ResearchReview(){
    const {boundary:b,seri:q,s1}=alignment.findings;
    const accuracy=b.balancedAccuracy;
    return <>
        <h2 className="section-heading">Research review · {alignment.reviewedOn}</h2>
        <p>Every forecast is judged against outcomes in its own field. The research below informs how we test the forecasts. It adds no weight to a price estimate or copper score.</p>
        <details className="research-detail">
            <summary>When did combining signals help?</summary>
            <p>In {b.cases.toLocaleString('en-US')} simulated cases near a boundary, the seven-measure score beat apparent order alone in {b.strictWinsOverOrder} of {b.draws} draws. Mean balanced accuracy was {(100*accuracy.composite).toFixed(2)}% for the composite, {(100*accuracy.order).toFixed(2)}% for order alone and {(100*accuracy.geometric).toFixed(2)}% for a simpler geometric mean.</p>
            <p>These figures measure classification inside a simulator. For a market comparison, you can check whether two unusual periods account for an apparent advantage over either simpler forecast. <a href={alignment.website+'/evidence'}>Evidence and limitations</a> · <a href={alignment.sources.evidence.url}>Study data</a></p>
        </details>
        <PanamaEvidence/>
        <details className="research-detail">
            <summary>Can an AI be confident and wrong?</summary>
            <p>Yes. In {q.neutralCorrect} paired turns, Qwen answered correctly under neutral wording. Under pressure, it followed the wrong suggestion in {q.positiveWrong} of {q.positive} positive-score turns and {q.negativeWrong} of {q.negative} negative-score turns. This measured a response on the same turn.</p>
            <p>In a separate test predicting the next error, lower loss was better. The full score had a Brier loss of {s1.full.toFixed(6)}, compared with {s1.baseline.toFixed(6)} for the baseline. A two-choice variant improved the average, but that gain reversed when one Arabic model group was left out. The evidence establishes neither advance warning nor a ranking of languages.</p>
            <p><a href={alignment.website+'/seri'}>Ethical Structurism and SERI</a> · <a href={alignment.website+'/seri-ar'} lang="ar" dir="rtl">النتائج بالعربية</a> · <a href={alignment.sources.paired.url}>Paired counts</a> · <a href={ENT_REVIEW.seriStudyUrl}>Next-error comparison</a></p>
        </details>
    </>;
}

function AnalysisRecord({f}:{f:EntForecast}){
    const price=(value:number)=>marketPrice(f.instrument,value);
    const range=(x:{lower:number;upper:number})=>price(x.lower)+' – '+price(x.upper);
    const rolling = f.fit.protocol === 'rolling-origin';
    const externalFamilies=f.sources.every(s=>s.family)?new Set(f.sources.map(s=>s.family)).size:0;
    const rows=[['ENT extension',f.backtest.ent,f],['Same inputs, without ENT',f.backtest.standard,f.comparison.standard],['No price change',f.backtest.noChange,f.comparison.noChange]] as const;
    return <>
    <details className="research-detail"><summary>This result: ENT state and where it came from</summary>
        <p>The model aligned {f.datasetDays} daily states from {f.priceDays} verified market closes and {f.sources.length} external series.{externalFamilies>0&&<> The external series represent {externalFamilies} groups of related signals. Multiple groups can respond to the same event.</>} The reference close was {price(f.referencePrice)} at {closeLabel(f.instrument,f.referenceAt)}.</p>
        <div className="method-table-wrap"><table className="ent-state-table"><thead><tr><th scope="col">Quantity</th><th scope="col">Value</th></tr></thead><tbody>{([
            ['Support S',f.state.support],['Disruption D',f.state.disruption],['Coherence ratio τ',f.state.tau],['Fitted boundary τc',f.state.threshold],['Relative resilience κ',f.state.resilience],['Persistence state',f.state.persistence]
        ] as const).map(([name,value])=><tr key={name}><th scope="row">{name}</th><td>{value.toFixed(4)}</td></tr>)}</tbody></table></div>
        <p>Current ratio is {f.state.tau>=f.state.threshold?'at or above':'below'} the fitted boundary. This classification does not determine a direction by itself.</p>
        <p>Source work took {(f.dataTimeMs/1000).toFixed(2)} s. {f.computeTimeMs>0?`Numerical work took ${(f.computeTimeMs/1000).toFixed(3)} s before writing the result.`:'The host did not report a separate numerical duration.'} Previously retrieved observations can be reused within their permitted age.</p>
        <p><a href={theoryTree(f.theoryRevision)} target="_blank" rel="noopener noreferrer">Theory revision recorded for this result</a> · {f.theoryRevision.slice(0,12)}</p>
        {f.evidenceReview&&<p>The receipt records the manuscript revisions used for interpretation. Ethical Structurism proposes paired prompts and token probabilities to test contradiction in AI outputs. {Object.values(f.evidenceReview.manuscripts).map(m=><span key={m.sha256}> <a href={m.url} target="_blank" rel="noopener noreferrer">{m.title}, pp. {m.pages}</a>.</span>)}</p>}
        {f.evidenceReview?.schemaVersion===4&&<p>The issued ratio was {f.evidenceReview.atOrAboveThreshold?'at or above':'below'} its fitted boundary. <a href={f.evidenceReview.marketApplication.path}>Recorded mapping from ENT axioms to these measures</a></p>}
        {f.theoryBundle&&<p className="hash-value">Research inventory SHA-256 recorded at issue: {f.theoryBundle.manifestSha256}</p>}
    </details>
    <details className="research-detail"><summary>Benchmarks, calibration and held-out outcomes</summary>
        <p>{rolling?'Rolling-origin model':'Fixed-fit model v1'} · {f.fit.count} training examples for the issued forecast. Their outcomes were known by {day(f.fit.trainingThrough)} UTC. Its range uses {f.fit.calibrationCount} calibration cases starting {day(f.fit.calibrationFrom)} UTC.</p>
        <p>Historical evaluation starts {day(f.fit.holdoutFrom)} UTC. Each of the separate target windows spans {f.days} market observations. {rolling?'Each forecast refits on outcomes already known at its own cutoff. Its range uses errors from earlier forecasts that have already matured.':'The coefficients and calibrated range parameters were frozen throughout this evaluation.'}</p>
        <p>The historical check uses the data sources that qualified for this forecast. Some figures have since been revised. An estimate made on the original date could have used different information.</p>
        <div className="method-table-wrap"><table><caption>All three estimates use the same price cutoff and held-out outcomes</caption><thead><tr><th>Model</th><th>Target estimate</th><th>Range</th><th>Mean price error</th><th>Interval loss ↓</th><th>Range hits</th><th>±12% hits</th></tr></thead><tbody>{rows.map(([name,s,p])=><tr key={name}><th scope="row">{name}</th><td>{price(p.estimate)}</td><td>{range(p)}</td><td>{s.mape.toFixed(2)}%</td><td>{s.intervalLoss.toFixed(3)}</td><td>{s.rangeHits}/{s.count}</td><td>{s.toleranceHits}/{s.count}</td></tr>)}</tbody></table></div>
        <p>Prior direction continued in {f.backtest.aboveContinued}/{f.backtest.above} periods at or above τc and {f.backtest.belowContinued}/{f.backtest.below} below it. A zero denominator means no cases in that group. This is a diagnostic of the persistence hypothesis, with small samples.</p>
        <div className="method-table-wrap"><table><caption>Historical prices in {listingCurrency(f.instrument)} · dates in UTC</caption><thead><tr><th>Origin</th><th>Target</th><th>ENT estimate</th><th>No ENT</th><th>No change</th><th>Observed</th></tr></thead><tbody>{f.backtest.cases.map(c=><tr key={c.at}><td>{day(c.at)}</td><td>{day(c.resolvesAt)}</td><td>{price(c.ent.estimate)}</td><td>{price(c.standard.estimate)}</td><td>{price(c.noChange.estimate)}</td><td>{price(c.actual)}</td></tr>)}</tbody></table></div>
    </details>
    <details className="research-detail"><summary>Evidence actually used</summary>
        <p>{f.historyProvider??'Coinbase Exchange'} supplied the reference close.{!!f.supplementalSessions&&<> Tencent and Eastmoney agreed on all four prices and the exact share volume for {f.supplementalSessions} missing historical sessions. The original listing still determines settlement.</>} The model uses daily prices and volume. These are one evidence domain. The external sources below are timestamped separately. An accepted score changes both the fitted regression and the balance of support and disruption.</p>
        <div className="method-table-wrap"><table><thead><tr><th>Domain</th><th>Provider and interpretation</th><th>As-of observation</th><th>Standardized signal</th></tr></thead><tbody>{f.sources.map(s=><tr key={s.id}><th scope="row">{s.domain}</th><td><a href={s.sourceUrl} target="_blank" rel="noopener noreferrer">{s.provider}</a><br/>{s.interpretation}</td><td>{day(s.latest)} UTC</td><td>{s.score.toFixed(2)}</td></tr>)}</tbody></table></div>
        {f.sourceChecks.some(s=>!s.used)&&<ul>{f.sourceChecks.filter(s=>!s.used).map(s=><li key={s.id}>{s.domain}: {s.reason}.</li>)}</ul>}
        <p><a href={f.historyProvider==='Coinbase Exchange'?f.historyRequests?.at(-1)??f.historyUrl:f.historyUrl} target="_blank" rel="noopener noreferrer">Exchange price source</a>. Download the result for source requests, observation dates, evidence fingerprints, case results and the calibration residuals.</p><p className="hash-value">Snapshot SHA-256: {f.evidenceHash}</p>
    </details>
    <details className="research-detail"><summary>What changes under stress</summary><p>These conditional recalculations perturb the recorded inputs. They test sensitivity to assumptions; they have no assigned probabilities.</p><div className="scenario-list">{f.scenarios.map(s=><article key={s.name}><h3>{s.name}</h3><p>{s.assumption}</p><div><span>Estimate</span><strong>{price(s.estimate)}</strong></div><div><span>Conditional range</span><strong>{range(s)}</strong></div></article>)}</div></details>
    </>;
}
const methodByBranch: Partial<Record<Branch, string>> = {
    geophysics: 'USGS records earthquakes by date, location and magnitude. The next-week estimate uses the selected region’s history. The result gives a whole-number range and compares earlier predictions with the actual counts. It cannot identify exactly where or when an earthquake will strike.',
    politics: 'The Federal Register records when agencies publish proposals. The model estimates next week’s paperwork. Progress of a particular law requires separate evidence about its sponsors, votes and deadlines.',
    economic: 'Household costs depend on domestic prices, currency movements and economic conditions abroad. The annual estimate uses published economic measurements and compares earlier forecasts against what countries later reported.',
    geopolitics: 'Choose a question about global pressures or public policy to see the relevant developments and what could change the outlook. For shipping, each passage has a separate weekly count and a record of earlier forecasts. Traffic can reveal a change in trade flows even when its cause is uncertain.',
    weather: 'Choose a location to see how the coming weather compares with its local history. The same temperature can be exceptional in one place and ordinary in another. The result identifies its dates, source and geographic limits.',
    sky: 'The sunspot outlook tests recent monthly counts and solar radio measurements against simpler estimates. For Moon phases, the app looks up the next dates and times in NASA’s published table.',
    commodities: 'Monthly prices come from the World Bank’s commodity benchmarks. The model finds earlier months with similar prices and pressures in connected markets. It checks whether pressure across market groups looks more aligned than it would by chance, and how long that signal lasts. Similar past months help set the price estimate. Testing equally wide ranges with and without the ENT calculation shows whether it helped. For gold it can also use interest rates, the US dollar and a more recent price from a gold-backed fund. Each result identifies the inputs it actually used.',
};

export function Method({forecast,branch,market,onExplore}:{forecast?:Forecast|null;field?:Interest|'';branch?:Branch|'';market?:Market|'';onExplore?:()=>void}){
    const f=forecast&&isEnt(forecast)?forecast:null;
    const legacy=forecast&&!isEnt(forecast)?forecast:null;
    const financial=forecast?!!f:branch==='etfs'||branch==='equities'||branch==='crypto';
    const inputs=f?.sources??(financial?marketLenses(market||(branch==='crypto'?'BTC':'SPY')):[]);
    return <section className="method-page">
        <div className="page-title"><h1>How was this calculated?</h1></div>
        {legacy?<><p>This saved forecast used {legacy.trainingDays} daily closing prices from {legacy.source}. It sampled earlier price changes in seven-day groups to build {legacy.paths.toLocaleString('en-US')} simulated paths over {legacy.days} days. The middle path supplied the estimate and the central 95% of paths supplied its range.</p>
            <p>The receipt records {legacy.backtest.cases.length} separate historical tests. Each used only earlier prices, then compared the forecast with the actual closing price and with simply carrying the last price forward. <a href={legacy.historyUrl} target="_blank" rel="noopener noreferrer">Original price source</a></p></>
         :financial?<><p>For a market forecast, Necessity starts with its prices and trading activity. It checks {f?.sourceChecks.length??inputs.length} external measurements for pressures that could support the current trend or interrupt it. Earlier outcomes determine how much weight these patterns receive.</p>
            <p>The app compares three forecasts for the same date: its ENT-based estimate, one using the same data without the ENT terms, and one that keeps the starting price. Your result shows which did better.</p></>
        :<p>{(branch&&methodByBranch[branch])||'Choose a market or a world event. Each result names what is being predicted, the place and time it covers, the evidence behind it, and what would count as a miss.'}</p>}
        <h2 className="section-heading">Why these choices?</h2>
        <p>Each choice needs a defined outcome, a dated source, and a way to check it afterwards. Coverage varies by exchange, region and subject. The live menus identify the locations and listings this beta can actually measure.</p>
        <details className="research-detail"><summary>Where do the measurements come from?</summary>
            <p>Each field uses a defined set of sources. For example, the Bitcoin model can use transaction counts from Coin Metrics Community and stablecoin supply from DefiLlama. The geopolitical risk index measures how often newspapers report risks. These indicators measure different things, and several can respond to the same event.</p>
            <p>Open a result’s method and sources to see which observations were available. Market calculations check dates and coverage. Historical comparisons show whether the combined signals improved the estimate over simply repeating the last price.</p>
        </details>
        <h2 className="section-heading">How to read a range</h2>
        <p>A prediction range gives plausible values for a particular outcome and date. Historical coverage tells you how often the actual value fell inside a range issued for the same kind of outcome. A very wide range can cover most outcomes while telling you little about their value.</p>
        <p>Where there are enough scored outcomes, the app can show an approximate range for historical reliability. Market price results give both ends as whole percentages. Some event results round outwards in steps of 20 percentage points. A wide gap between the two percentages means the tests tell us less about how often the next results will land in range. Shared conditions across tests can make uncertainty larger.</p>
        {financial&&<p>Before reserving copper, the app checks at least {MIN_COPPER_STUDIES} dated market forecasts. A success means the observed close fell both inside the range and within 12% of the estimate. Overlapping dates can reflect the same price move. The rolling success rate and a conservative score calculated using separate forecast windows must each exceed {COPPER_CONFIDENCE_FLOOR}%. A future price can still fall outside the range.</p>}
        {financial&&<><details className="research-detail"><summary>The ENT calculation and historical tests</summary>
            <p>The market model divides support by disruption plus a small offset. The ratio relative to the fitted boundary is a single reading. The memory term gives more weight to recent observations and can stay positive after a drop below the boundary.</p>
            <div className="formula">τ = S / (D + 0.05)<br/>κ = τ / τc<br/>dK/dt = −λK + λ tanh(τ − τc)</div>
            <p>{f&&f.fit.thresholdMethod!=='family-block-null-maxima'?'This older receipt used a threshold fitted to the distribution of historical ratios.':'The current model shifts the timing of past signals to see how large a run of apparent agreement could occur by chance. These comparisons set a boundary above one.'} The persistence half-life is {HALF_LIFE} observations. A calculation requires price history and at least {MIN_DOMAINS-1} eligible external series. Published histories can be revised.</p>
            {f&&<p>The run used {f.priceDays} price observations. Its first historical test began {day(f.fit.holdoutFrom)}. The last training outcome was known by {day(f.fit.trainingThrough)}.</p>}
        </details>
        <details className="research-detail"><summary>Data used for this market</summary>
            <ul className="source-check-list">{inputs.map(s=><li key={s.id}><a href={s.sourceUrl} target="_blank" rel="noopener noreferrer">{s.provider} · {s.domain}</a></li>)}</ul>
            <p>Different publishers may repeat the same measurement. Related indicators are grouped. Commentary and filings add context. Their mere publication does not increase the model’s numerical confidence.</p>
        </details></>}
        {f&&<AnalysisRecord f={f}/>}
        <DomainMethods/>
        <ResearchReview/>
        <details className="research-detail"><summary>Which ENT axioms do the market calculations use?</summary>
            <p>The financial model follows the Practical Application paper’s pressure ratio and memory equation. The wiki lists three axioms. The K84 manuscript presents four provisional hypotheses with different meanings.</p>
            <div className="method-table-wrap"><table><caption>Wiki axioms and their financial interpretation</caption><thead><tr><th scope="col">Axiom</th><th scope="col">What the app measures</th></tr></thead>
                <tbody>{alignment.axioms.map(axiom=><tr key={axiom.id}><th scope="row">{axiom.id} · {axiom.name}</th><td>{axiom.application}</td></tr>)}</tbody>
            </table></div>
            <p>The seven-constraint framework also considers recursion, contradiction entropy and syntactic energy. Those three quantities have no market measurement in this build. Copper eligibility uses historical outcomes for the selected horizon.</p>
            <details><summary>How K84 differs from the wiki</summary>
                {alignment.k84Hypotheses.map(h=><p key={h.id}><strong>{h.id}</strong> · {h.meaning}</p>)}
                <p>{alignment.measurementLimits.scope} <a href={alignment.sources.crosswalk.url}>Compare the formulations</a></p>
            </details>
            <p>At a fixed boundary, the ratio and relative resilience describe the same signal. Counting them as independent votes would exaggerate the evidence. The historical quantum claims remain excluded from predictive evidence. <a href={alignment.website+'/corrections'}>Corrections and limits</a> · <a href={ENT_REVIEW.correctionUrl}>AI score direction</a></p>
            <p><a href={alignment.sources.axioms.url}>Formal axioms</a> · <a href={alignment.sources.practical.url}>Practical Application</a> · <a href={ENT_REVIEW.marketApplication.path}>Seven constraints and financial measures</a></p>
        </details>
        {onExplore&&<Button variant="outline" onClick={onExplore}>Return to Explore</Button>}
        <h2 className="section-heading">Source repositories</h2>
        <div className="source-list">
            <a href={appRepository} target="_blank" rel="noopener noreferrer"><div><strong>Necessity app on GitHub</strong><span>Forecast calculations, data adapters, tests and backend.</span></div></a>
            <a href={ENT_BUNDLE.repository} target="_blank" rel="noopener noreferrer"><div><strong>Emergent Necessity Theory on GitHub</strong><span>The research papers and dissemination bundle.</span></div></a>
            <a href={'https://github.com/MUESdummy/SERI-ENT-Structural-Ethics/tree/'+ENT_REVIEW.seriRevision}><div><strong>SERI research archive</strong><span>AI pressure tests, loss comparisons and reproduction data.</span></div></a>
        </div>
        <details className="research-detail"><summary>Exact research version and downloads</summary>
            <p><a href={theoryTree(ENT_REVIEW.revision)}>ENT revision reviewed on {ENT_REVIEW.reviewedOn}</a> · <a href={ENT_REVIEW.manifestPath}>Reviewed sources and checksums</a></p>
            <p><a href="https://doi.org/10.5281/zenodo.17517075">K84 v4.8</a> · <a href={alignment.sources.claims.url}>Claim register</a> · <a href="/ent-bundle/market-application-v2.json">12 December mapping</a> · <a href="/ent-bundle/manifest-2026-12-12.json">12 December inventory</a></p>
            <p><a href={theoryTree(ENT_BUNDLE.revision)} target="_blank" rel="noopener noreferrer">Research revision used for the market model</a> · <a href={ENT_BUNDLE.manifestPath}>File inventory and checksums (JSON)</a> · <a href="/source/necessity-source.zip" download>Download the app source (ZIP)</a></p>
        </details>
        <h2 className="section-heading">Longer research and future tokens</h2>
        <p>Observing a slow change for longer gives it more time to show up. Accuracy depends on the question and its forecast horizon. On 2 December, we compared 8,134 paired historical forecasts across 35 markets. Average price error was 8.64% at 12 periods and 10.12% at 15. Keeping the starting price as the 15-period forecast gave 8.75% error. Adjacent forecasts overlap. <a href="/ent-method.md">See the nonoverlapping results and matched controls</a></p>
        <p>Questions requiring more than 30 days of research are marked “Requires a silver token.” Silver and gold are planned for a later version, after the beta’s measures prove useful and token purchases open.</p>
    </section>;
}
