'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { societalCountries, type SocietalCountry } from '@/lib/server/societal-countries';
import { societalOptions, type SocietalCategory, type SocietalMetric, type SocietalResult } from '@/lib/server/societal-options';
import { ResultExplanation } from './result-explanation';

const metrics = Object.keys(societalOptions) as SocietalMetric[];
const number = (value:number) => new Intl.NumberFormat('en-US',{maximumFractionDigits:3}).format(value);
const percent = (hits:number,total:number) => Math.round(100*hits/total) + '%';

export function SocietalDesk({category}:{category?:SocietalCategory}) {
    return <SocietalForm key={category ?? 'all'} category={category}/>;
}

function SocietalForm({category}:{category?:SocietalCategory}) {
    const [country,setCountry] = useState<SocietalCountry|''>('');
    const [metric,setMetric] = useState<SocietalMetric|''>('');
    const [result,setResult] = useState<SocietalResult|null>(null);
    const [error,setError] = useState('');
    const [busy,setBusy] = useState(false);
    const active = useRef<AbortController|null>(null);
    const [scores,setScores] = useState<Partial<Record<SocietalMetric,string>>>({});
    useEffect(() => () => active.current?.abort(),[]);
    useEffect(() => {
        if (!country) return;
        const controller = new AbortController();
        const seen = metrics.filter(key=>!category || societalOptions[key].category===category);
        for (const key of seen) {
            const query = new URLSearchParams({country,metric:key,view:'history'});
            void fetch('/api/societal?' + query,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(45_000)]),cache:'no-store'})
                .then(async response => {
                    if (!response.ok) throw new Error('Source unavailable.');
                    const data = await response.json() as SocietalResult;
                    if (data.country !== country || data.metric !== key) throw new Error('Unexpected series.');
                    const checked = data.validation;
                    const label = checked ? percent(checked.withinOne,checked.cases.length) + ' within 1 point (' +
                        checked.withinOne + '/' + checked.cases.length + ', through ' + checked.cases.at(-1)?.target + ')' :
                        'Unmeasured for this country and lead';
                    if (!controller.signal.aborted) setScores(previous=>({...previous,[key]:label + (data.fallback ? ' · saved release ' + data.updated : '')}));
                }).catch(()=>{
                    if (!controller.signal.aborted) setScores(previous=>({...previous,[key]:'History unavailable — retry on selection'}));
                });
        }
        return () => controller.abort();
    },[country,category]);
    const available = metrics.filter(key => !category || societalOptions[key].category === category);

    async function run() {
        if (!country || !metric) return;
        active.current?.abort();
        const controller = new AbortController();
        active.current = controller;
        const timer = setTimeout(() => controller.abort('deadline'),45_000);
        setBusy(true); setResult(null); setError('');
        try {
            const response = await fetch('/api/societal?' + new URLSearchParams({country,metric}),{cache:'no-store',signal:controller.signal});
            if (!response.ok) {
                const failure = await response.json() as {error?:string};
                throw new Error(failure.error || 'Could not verify the source data. Please try again.');
            }
            const payload = await response.json() as SocietalResult;
            if (payload.country !== country || payload.metric !== metric ||
                (payload.estimate !== null && !Number.isFinite(payload.estimate))) {
                throw new Error('The result did not match your selected country and indicator.');
            }
            if (!controller.signal.aborted) setResult(payload);
        } catch (issue) {
            if (controller.signal.reason === 'deadline') setError('The source took too long to respond. Please retry.');
            else if (!controller.signal.aborted) setError(issue instanceof Error ? issue.message : 'Could not load the indicator. Please retry.');
        } finally {
            clearTimeout(timer);
            if (active.current === controller && (!controller.signal.aborted || controller.signal.reason === 'deadline')) setBusy(false);
        }
    }
    function clear() { setResult(null); setError(''); }

    return <section className="trial-result" aria-labelledby="societal-title">
        <h2 id="societal-title">Country equality outlook</h2>
        <p>Choose one measure of equality. The forecast estimates how far the country will be from that measure’s equality reference next calendar year.</p>
        <label className="field-label" htmlFor="societal-country">Country or economy</label>
        <select id="societal-country" value={country} disabled={busy} onChange={e => {setCountry(e.target.value as SocietalCountry); setMetric(''); setScores({}); clear();}}>
            <option value="">Choose a country or economy</option>
            {Object.entries(societalCountries).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        <label className="field-label" htmlFor="societal-metric">Equality indicator</label>
        <select id="societal-metric" value={metric} disabled={busy || !country} onChange={e => {setMetric(e.target.value as SocietalMetric); clear();}}>
            <option value="">Choose an indicator</option>
            {(['social','economic'] as const).filter(group=>!category || category===group).map(group =>
                <optgroup key={group} label={group === 'social' ? 'Social equality' : 'Economic equality'}>
                    {available.filter(key=>societalOptions[key].category===group).map(key=>
                        <option key={key} value={key}>{societalOptions[key].title}{country ? ' · ' + (scores[key] ?? 'Checking country history…') : ''}</option>)}
                </optgroup>)}
        </select>
        {metric && <><p>{societalOptions[metric].definition}</p><p>Historical accuracy for {societalCountries[country as SocietalCountry]}: {scores[metric] ?? 'Checking this country’s published observations…'}</p></>}
        <Button className="calculate-button" disabled={!country || !metric || busy} onClick={run}>{busy ? 'Checking published observations…' : 'Forecast change and check past accuracy'}</Button>
        <div aria-live="polite" aria-busy={busy}>
            {error && <p role="alert" className="error">{error}</p>}
            {result && <SocietalReport result={result}/>}
        </div>
    </section>;
}

function SocietalReport({result}:{result:SocietalResult}) {
    const definition = societalOptions[result.metric], latest = result.latest;
    const title = societalCountries[result.country] + ' · ' + definition.title;
    const {estimate,validation} = result;
    const context=result.context;
    const contextNote=context ? (context.value !== null ? context.title + ' was ' + number(context.value) + '% in ' + context.year + ' (' + context.source + '). ' : context.title + ' could not be verified. ') + (context.fallback ? 'The saved WDI release dated ' + context.updated + ' was downloaded ' + context.fallback.downloaded + '. ' : '') + context.interpretation + ' This companion observation has no weight in the numerical forecast or accuracy test.' : '';
    const sourcePage = 'https://data.worldbank.org/indicator/' + definition.indicator;
    const sourceNotice=result.fallback && <p><strong>Using a verified saved World Bank release.</strong> The live request could not be verified. Released {result.updated}, downloaded {result.fallback.downloaded}. This copy expires at 00:00 UTC on {result.fallback.validUntil}. <a href={result.fallback.bulkUrl} target="_blank" rel="noopener noreferrer">Official bulk download</a> · <a href="/validation/wdi-release.json" target="_blank" rel="noopener noreferrer">Inspect the saved observations</a>.</p>;
    const evidence = <p>{definition.source}. The release was updated {result.updated} and contains {result.observations} usable annual observations for this selection. <a target="_blank" rel="noopener noreferrer" href={result.sourceUrl}>Inspect the country data</a>.</p>;
    if (result.reason || !latest || estimate === null || !validation) return <article>
        <h3>{title}</h3><p><strong>Forecast unavailable.</strong> {result.reason}</p>
        {latest && <p>Latest measured gap in {latest.year}: {number(latest.gap)} {definition.units}.</p>}
        <p>Historical accuracy is unmeasured for this forecast. Try an indicator or country with more recent, regular observations.</p>{sourceNotice}{evidence}
    </article>;

    const delta = estimate-latest.gap;
    const relative = latest.gap === 0 ? null : delta/latest.gap*100;
    const move = delta < 0 ? 'narrow' : delta > 0 ? 'widen' : 'stay unchanged';
    const n = validation.cases.length;
    const history = validation.withinOne + ' of ' + n + ' (' + percent(validation.withinOne,n) + ') past estimates landed within one ' +
        (result.metric === 'income-gini' ? 'Gini point' : 'percentage point') + ' of the later observation.';
    const validationText = history + ' The direction matched in ' + validation.directionHits + ' of ' + n +
        ' cases, counting an unchanged gap as its own outcome. The average absolute error was ' + number(validation.mae) +
        ' ' + definition.units + ', compared with ' + number(validation.unchangedMae) + ' holding the gap unchanged and ' +
        number(validation.ungatedMae) + ' extrapolating without the consistency adjustment.';
    const summary = 'The measured gap is expected to ' + move + ' between ' + latest.year + ' and ' + result.targetYear +
        '. A smaller gap means closer to the reference for this particular indicator.';
    return <article>
        <h3>{title}</h3>
        {sourceNotice}
        <p><strong>{result.targetYear} gap forecast: {number(estimate)} {definition.units}</strong></p>
        <p>{summary} The latest measured gap was {number(latest.gap)} {definition.units}. The projected change is {number(delta)} {definition.units}
            {relative === null ? '. Relative change is undefined because the starting gap is zero.' : ' (' + number(relative) + '% of the starting gap).'}</p>
        <p><strong>Historical accuracy.</strong> {history} Mean error was {number(validation.mae)} {definition.units}.
            {validation.mae < validation.unchangedMae ? ' This beat holding the value unchanged on these historical cases.' :
                ' Holding the value unchanged did as well or better on these historical cases.'}</p>
        <ResultExplanation explanation={{
            summary:'The recent changes in ' + societalCountries[result.country] + ' suggest the gap will ' + move + '. Reversals in previous years reduce the size of the projected change.',
            mechanics:'The forecast uses up to five observed changes in this gap. It divides each change by the years between surveys, gives recent changes more weight with a two-year half-life, and reduces the trend when successive changes disagree. This is an experimental translation of the ENT idea of persistence into an annual indicator forecast.',
            assumptions:definition.definition + ' ' + definition.limit + ' The calculation assumes the past pattern is informative over the next ' + result.horizon + ' years from the last observation.',
            counterevidence:'With a volatile series the direction may reverse. ' + (validation.mae < validation.unchangedMae ?
                'The measured error was lower than an unchanged-gap forecast in these cases. Whether that persists is unknown.' :
                'The unchanged-gap benchmark matched or beat the model in this country and indicator.') + ' These indicators do not combine into an overall measure of equality.',
            connections:[definition.connections,contextNote].filter(Boolean).join(' '), validation:validationText,
            details:[
                {label:'What the percent change means',terms:['percent change','percent difference','percentage point','percentage points','percentage difference'],
                    answer:relative === null ? 'A percentage change cannot be calculated from a zero baseline.' :
                        'The change of ' + number(delta) + ' ' + definition.units + ' is divided by the starting gap of ' + number(latest.gap) + ' and multiplied by 100. That gives ' + number(relative) + '% for the change in this particular gap.'},
                {label:'Publication and observation dates',terms:['how old','current data','release','revision','last updated'],
                    answer:'The source release was updated on ' + result.updated + '. The latest usable observation is for ' + latest.year + '. The forecast to ' + result.targetYear + ' spans ' + result.horizon + ' years.'},
            ],
            sources:[{label:'World Bank country observations',url:result.sourceUrl},{label:'Indicator definition and provider',url:sourcePage},...(context?[{label:context.title,url:context.url}]:[])],
        }}/>
        <details className="research-detail"><summary>Check the historical forecasts</summary>
            <p>{validationText} Each test used observations dated through its origin and checked the exact {result.horizon}-year lead. Up to 20 recent origins are shown. Some windows overlap. Today’s revised series can differ from the values available when each year ended.</p>
            <table><caption>Equality gaps in {definition.units}</caption><thead><tr><th>Origin</th><th>Target</th><th>Forecast</th><th>Observed</th><th>Unchanged</th></tr></thead>
                <tbody>{[...validation.cases].reverse().map(c=><tr key={c.origin}><td>{c.origin}</td><td>{c.target}</td><td>{number(c.estimate)}</td><td>{number(c.actual)}</td><td>{number(c.baseline)}</td></tr>)}</tbody>
            </table>
            {evidence}
        </details>
    </article>;
}
