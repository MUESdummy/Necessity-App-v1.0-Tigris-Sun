import checks from '@/public/validation/domain-comparisons.json';
import {ENT_BUNDLE} from '@/lib/core/ent-bundle';

const root=ENT_BUNDLE.repository;
const pinned=root+'/blob/'+ENT_BUNDLE.revision+'/';
const comparisons=[
    ['Stocks, ETFs and crypto','Do pressure and persistence add information to prices and external indicators?','Compare the same regression with the ENT features removed and with repeating the last close. Each receipt identifies the series and venue.'],
    ['Commodity prices','Do related commodity families and a persistent pressure state identify better historical comparisons?','Compare the same historical months with the structural distance removed. Score equal-width ranges and price error. Gold can also use interest rates, the dollar and a gold fund.'],
    ['Cost of living','Can domestic price changes and outside pressures improve a country’s inflation estimate?','Compare earlier forecasts with reported national inflation at the same lead. The receipt identifies which exchange rate, US interest rate, oil, wheat or geopolitical news records qualified.'],
    ['Proposed rules and earthquakes','Does a sustained change in a weekly count justify giving recent weeks more weight?','Compare the annual average, a blend of the recent and annual rates, and the same blend switched on only after a persistent change. Each choice uses 26 resolved weeks.'],
    ['Shipping','Does a sustained shift in vessel traffic signal a better rate to use for the next week?','Compare the 13-week rate, the four-week rate and a threshold rule on the same routes and weeks. Historical tests preserve the current reporting lag.'],
    ['Sunspots','Does the consistency of monthly sunspot changes add information when the radio flux also changes?','Remove the consistency check while keeping the radio measurement, extrapolation and fallback identical. Also test repeating the last reading and a six-month average.'],
    ['Local heat','Do two weather models keep the same location above its seasonal heat threshold on the same dates?','Compare each model with the local 1991–2020 climate record. Three shared days establish agreement in the outlook. Both models can miss together.'],
    ['Lunar phases','When does the next published orbital event occur?','Read the next four times from the NASA ephemeris. This is an astronomical calculation with no statistical ENT score.'],
] as const;

export function DomainMethods(){
    const {finance,solar,commodities}=checks;
    const gold=commodities.targets.gold;
    return <details className="research-detail">
        <summary>What does ENT contribute in each forecast?</summary>
        <p>The practical paper proposes measuring how strongly a system maintains a pattern under disruption. It leaves the observable quantities and thresholds to each field. In Necessity, the test is whether a particular choice improves a forecast whose outcome can be checked.</p>
        <div className="method-table-wrap"><table><caption>Measurements and historical comparisons</caption>
            <thead><tr><th scope="col">Subject</th><th scope="col">Question</th><th scope="col">How to check it</th></tr></thead>
            <tbody>{comparisons.map(([subject,question,comparison])=><tr key={subject}><th scope="row">{subject}</th><td>{question}</td><td>{comparison}</td></tr>)}</tbody>
        </table></div>
        <details><summary>Where did simpler forecasts do better?</summary>
            <p>In the {finance.checked} market check, the ENT price forecast had lower average percentage error than the same inputs without ENT for {finance.lowerPointErrorThanMatched} of {finance.scored} scored instruments. It beat repeating the last price for {finance.lowerPointErrorThanUnchanged}.</p>
            <p>Across {gold.cases} past gold months, the fixed-width price range included the observed average {gold.hits} times with the structural term and {gold.sameWidthNoStructureHits} times without it. Both used the same gold-fund and monetary inputs.</p>
            <p>Across {solar.tests} monthly sunspot forecasts ending {solar.latest}, the consistency threshold reduced average error by {solar.thresholdComparison.meanGain.toFixed(2)} index points relative to using the radio check alone. The method selected month by month missed by {solar.selectedMae.toFixed(2)} points. Simply repeating the last reading missed by {solar.unchangedMae.toFixed(2)}.</p>
        </details>
        <p>The upstream scripts include synthetic inputs and preset cutoffs. A simulated crossing can illustrate the arithmetic. Forecast performance comes from scoring the target’s own observations. The archived AI, neural and quantum examples supply no market prices, earthquake counts or weather outcomes.</p>
        <p><a href={pinned+encodeURIComponent('ENT Practical Application. .pdf')} target="_blank" rel="noreferrer">Practical Application, definitions 1–3 and section 5</a> · <a href={root+'/wiki/Home/'+ENT_BUNDLE.wikiRevision} target="_blank" rel="noreferrer">Research wiki</a> · <a href="/ent-bundle/documentary-errata.md">Upstream corrections and simulation provenance</a> · <a href="/validation/domain-comparisons.json">Dated numerical comparisons</a></p>
    </details>;
}
