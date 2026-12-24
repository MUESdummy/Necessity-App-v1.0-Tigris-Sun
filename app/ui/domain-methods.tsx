import audit from '@/public/validation/threshold-comparisons-2026-12-12.json';
import checks from '@/public/validation/domain-comparisons-2026-12-19.json';
import sensitivity from '@/public/validation/window-sensitivity-2026-12-19.json';
import {ENT_BUNDLE} from '@/lib/core/ent-bundle';
import {ENT_REVIEW} from '@/lib/core/ent-review';

const root=ENT_BUNDLE.repository;
const pinned=root+'/blob/'+ENT_REVIEW.revision+'/';
const comparisons=[
    ['Stocks, ETFs and crypto','Do pressure and persistence add information to prices and external indicators?','Compare the same regression with the ENT features removed and with repeating the last close. Each receipt identifies the series and venue.'],
    ['Commodity prices','Do related commodity families and a persistent pressure state identify better historical comparisons?','Compare the same historical months with the structural distance removed. Score equal-width ranges and price error. Gold can also use interest rates, the dollar and a gold fund.'],
    ['Cost of living','Can domestic price changes and outside pressures improve a country’s inflation estimate?','Compare repeating the last inflation rate, domestic trends, all measured pressures, and the same pressures with the ENT threshold and memory. The app issues the rule with the lowest recent error, and the receipt names it.'],
    ['Proposed rules and earthquakes','Does a sustained change in a weekly count justify giving recent weeks more weight?','Compare the annual average, a blend of the recent and annual rates, and the same blend switched on only after a persistent change. Each choice uses 26 resolved weeks.'],
    ['Shipping','Does a sustained shift in vessel traffic signal a better rate to use for the next week?','Compare the 13-week rate, the four-week rate and a threshold rule on the same routes and weeks. Historical tests preserve the current reporting lag.'],
    ['Sunspots','Does the consistency of monthly sunspot changes add information when the radio flux also changes?','Remove the consistency check while keeping the radio measurement, extrapolation and fallback identical. Also test repeating the last reading and a six-month average.'],
    ['Local heat','Do two weather models keep the same location above its seasonal heat threshold on the same dates?','Compare each model with the local 1991–2020 climate record. Three shared days establish agreement in the outlook. Both models can miss together.'],
    ['Global trends and economic pressures','Do Brent crude, the US 10-year Treasury yield and the euro exchange rate point to similar pressures?','The two questions use the same three indicators. They offer two readings of one dataset. Their agreement adds no independent evidence.'],
    ['Policy decisions','What publicly observable action would support or contradict the scenario?','These are dated judgments with a fixed deadline. A refresh checks for published notices. It does not recalculate the judgment or provide a statistical confidence score.'],
    ['Lunar phases','When does the next published orbital event occur?','Read the next four times from the NASA ephemeris. This is an astronomical calculation with no statistical ENT score.'],
] as const;

export function DomainMethods(){
    const {finance,solar,commodities}=checks;
    const latest=audit.summary;
    const gold=commodities.targets.gold;
    return <details className="research-detail">
        <summary>What does ENT contribute in each forecast?</summary>
        <p>For market prices and commodities, eNecessity measures pressure for and against a trend, learns a threshold from earlier data, and tracks how long the pressure lasts. The cost-of-living outlook tests that approach alongside simpler rules. For event counts, shipping, heat and sunspots, the app tests field-specific signs of persistence. Moon dates come directly from NASA’s astronomical tables.</p>
        <div className="method-table-wrap"><table><caption>Measurements and historical comparisons</caption>
            <thead><tr><th scope="col">Subject</th><th scope="col">Question</th><th scope="col">How to check it</th></tr></thead>
            <tbody>{comparisons.map(([subject,question,comparison])=><tr key={subject}><th scope="row">{subject}</th><td>{question}</td><td>{comparison}</td></tr>)}</tbody>
        </table></div>
        <details><summary>Where did simpler forecasts do better?</summary>
            <p><strong>Market comparison · {audit.date}</strong> · On {latest.returned} markets, the lowest average price error came from keeping the last price in {latest.lowestMapeCount.noChange}, ENT in {latest.lowestMapeCount.ent} and the same inputs without ENT in {latest.lowestMapeCount.standard}. Only {latest.aboveOrAtThreshold} of {latest.windowCount} historical windows started at or above their fitted threshold. That leaves too little evidence to judge forecasts in that state.</p>
            <p><a href="/validation/threshold-comparisons-2026-12-12.json">Results for all {latest.attempted} market checks</a> · <a href="/validation/public-issuance-2026-12-12.json">Separate test of all public options</a>. The two checks used separate data collections. Gaps in available exchange history can change which venue is used.</p>
            <p>In the {finance.checked} market check, the ENT price forecast had lower average percentage error than the same inputs without ENT for {finance.lowerPointErrorThanMatched} of {finance.scored} scored instruments. It beat repeating the last price for {finance.lowerPointErrorThanUnchanged} of {finance.scored}. It beat both on the same instrument for {finance.lowerPointErrorThanBoth} of {finance.scored}. The other {finance.offered-finance.scored} listed instruments had no comparable score. Several markets moved through the same dates, so the results can overlap.</p>
            <p>We repeated the {finance.checked} comparisons after leaving out every possible pair of windows in turn. ENT kept a lower error every time in {sensitivity.summary.matched} of {finance.scored} markets against the same inputs without ENT, and in {sensitivity.summary.unchanged} against the last price. The {sensitivity.summary.pairs.toLocaleString('en')} comparisons reuse the same {sensitivity.summary.cases} outcomes. <a href="/validation/window-sensitivity-2026-12-19.json">Check each market</a></p>
            <p>The published copper review also tested {finance.rollingStarts.toLocaleString('en')} dated starts across those markets. It used {finance.disjointWindows.toLocaleString('en')} nonoverlapping outcomes, counted within each market, for the confidence calculation. {finance.eligible} of {finance.offered} instruments qualified that day. <a href={finance.originArchive} download>Download the dated forecasts and observed closes (compressed CSV)</a></p>
            <p>Across {gold.cases} past gold months, the fixed-width price range included the observed average {gold.hits} times with the structural term and {gold.sameWidthNoStructureHits} times without it. Both used the same gold-fund and monetary inputs.</p>
            <p>Across {solar.tests} monthly sunspot forecasts ending {solar.latest}, the consistency threshold reduced average error by {solar.thresholdComparison.meanGain.toFixed(2)} index points relative to using the radio check alone. The method selected month by month missed by {solar.selectedMae.toFixed(2)} points. Simply repeating the last reading missed by {solar.unchangedMae.toFixed(2)}.</p>
        </details>
        <p>The upstream scripts include synthetic inputs and preset cutoffs. A simulated crossing can illustrate the arithmetic. Forecast performance comes from scoring the target’s own observations. The archived AI, neural and quantum examples supply no market prices, earthquake counts or weather outcomes.</p>
        <p>Shipping checks use crossing counts through {checks.shipping.routes.panama.observedThrough}. At Panama, the app’s selected method missed by {checks.shipping.routes.panama.selectedMae.toFixed(2)} crossings per week on average across {checks.shipping.routes.panama.thresholdComparison.cases} weeks. The four-week mean missed by {checks.shipping.routes.panama.fourWeekMae.toFixed(2)}. This comparison uses traffic counts alone.</p>
        <p><a href={pinned+encodeURIComponent('ENT Practical Application. .pdf')} target="_blank" rel="noreferrer">Practical Application, definitions 1–3 and section 5</a> · <a href={root+'/wiki/Home/'+ENT_REVIEW.wikiRevision} target="_blank" rel="noreferrer">Research wiki</a> · <a href="/ent-bundle/documentary-errata.md">October errata</a> · <a href="/validation/domain-comparisons-2026-12-19.json">Dated numerical comparisons</a></p>
    </details>;
}
