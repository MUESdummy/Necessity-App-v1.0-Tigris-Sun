import type { EntForecast } from './ent-forecast.ts';
import { eventTargets, type EventResult } from './event-count.ts';
import { usdPrice } from './predictions.ts';

export type ExplanationSource = {label:string; url:string};
export type ExplanationDetail = {label:string; terms:string[]; answer:string; source?:ExplanationSource};
export type ResultEvidence = {
    summary:string; mechanics:string; assumptions:string; counterevidence:string; connections:string; validation:string;
    sources?:ExplanationSource[]; details?:ExplanationDetail[];
};
export const resultQuestions = [
    {key:'mechanics', question:'How was the number calculated?'},
    {key:'assumptions', question:'What has to hold?'},
    {key:'counterevidence', question:'What could make it wrong?'},
    {key:'connections', question:'How could effects spread?'},
    {key:'validation', question:'How accurate was it before?'},
] as const;

type Answer = {heading:string; text:string; source?:ExplanationSource};
const clean = (text:string) => text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9%]+/g,' ').trim();
const topics = [
    {key:'validation', terms:/\b(accuracy|accurate|reliable|success|confidence|coverage|tested|backtest|benchmark|error rate|track record|past performance)\b/},
    {key:'counterevidence', terms:/\b(wrong|contradiction|conflict|against|falsify|refute|fail|weakness|contrary|miss|alternative|counterevidence)\b/},
    {key:'assumptions', terms:/\b(assumption|assumptions|assume|hold|limitation|limits|uncertainty|uncertain|premise|causal)\b/},
    {key:'connections', terms:/\b(cascade|cascades|spread|affect|connection|connections|connected|impacts|spillover|spillovers|ripple|geopolitics|markets)\b/},
    {key:'mechanics', terms:/\b(model|math|mechanics|ent|axiom|axioms|equation|number|calculation|calculate|calculated|forecast|estimate|threshold|computed)\b/},
] as const;

/** Search this receipt's evidence. Unrecognized questions leave the model's claims unchanged. */
export function answersFor(explanation:ResultEvidence, question:string, previousQuestion=''):Answer[] {
    const query=clean(question);
    if(!query)return [];
    if(previousQuestion&&/^(why|why so|how|how so|tell me more|go deeper|how does that work)$/.test(query)){
        const previous=answersFor(explanation,previousQuestion);
        if(previous.length){
            const topic=resultQuestions.find(q=>previous.some(a=>a.heading===q.question))?.key;
            const next=topic==='counterevidence'||topic==='validation'?'assumptions':
                topic==='mechanics'||topic==='assumptions'?'validation':'mechanics';
            return [{heading:previous[0].heading+' — '+resultQuestions.find(q=>q.key===next)!.question,text:explanation[next]}];
        }
    }
    const text=' '+query+' ';
    const matches=(explanation.details??[]).filter(d=>d.terms.some(term=>text.includes(' '+clean(term)+' ')));
    const answers:Answer[]=matches.slice(0,3).map(d=>({heading:d.label,text:d.answer,source:d.source}));
    const picked=resultQuestions.find(q=>clean(q.question)===query);
    const topical=picked?[picked.key]:topics.filter(t=>t.terms.test(query)).map(t=>t.key);
    for(const key of topical.slice(0,matches.length?1:2)){
        answers.push({heading:resultQuestions.find(q=>q.key===key)!.question,text:explanation[key]});
    }
    if(/\b(source|sources|data|evidence|records)\b/.test(query)&&!matches.length){
        for(const source of (explanation.sources??[]).slice(0,3))answers.push({heading:source.label,text:'Recorded source for this result.',source});
    }
    if(!answers.length&&/^(why|why this|why this result|why that number|how so|explain|explain this|what happened)$/.test(query)){
        answers.push({heading:'Why this result?',text:explanation.summary});
    }
    return answers;
}
const signed=(value:number)=>value.toFixed(2).replace(/^(?!-)/,'+');
const day=(time:number)=>new Date(time).toISOString().slice(0,10);

export function marketExplanation(f:EntForecast):ResultEvidence {
    const price=usdPrice, {ent,standard,noChange}=f.backtest;
    const condition=f.state.tau>=f.state.threshold?'above':'below';
    const strongest=[...f.sources].sort((a,b)=>Math.abs(b.score)-Math.abs(a.score));
    const positive=strongest.find(x=>x.score>0),negative=strongest.find(x=>x.score<0);
    const directions=[positive&&`${positive.domain} supplied the strongest supporting external reading (${signed(positive.score)})`,negative&&`${negative.domain} supplied the strongest opposing reading (${signed(negative.score)})`].filter(Boolean).join('. ');
    const comparison=`ENT mean price error was ${ent.mape.toFixed(2)}%, compared with ${standard.mape.toFixed(2)}% for the same inputs without ENT terms and ${noChange.mape.toFixed(2)}% for an unchanged price.`;
    const cascade=f.scenarios.find(s=>s.name.includes('→'));
    const sources:ExplanationSource[]=[{label:`${f.instrument} closing-price history`,url:f.historyUrl},...strongest.slice(0,2).map(s=>({label:s.domain,url:s.sourceUrl}))];
    const details:ExplanationDetail[]=strongest.map(s=>({label:s.domain,terms:[s.domain,s.id,s.family,s.provider],source:{label:s.provider,url:s.sourceUrl},
        answer:`${s.provider} recorded ${s.value} on ${day(s.latest)}. The input scored ${signed(s.score)} after its source-specific transformation and ${s.lag}-day publication lag. ${s.interpretation} Related inputs share a family when support and disruption are calculated.`}));
    for(const s of f.scenarios.slice(1))details.push({label:s.name,terms:[s.name],answer:`${s.assumption} Under those inputs the estimate was ${price(s.estimate)}, with a range of ${price(s.lower)}–${price(s.upper)}. The recorded base estimate was ${price(f.estimate)}.`});
    details.push({label:'ENT theory and its market adaptation', terms:['ent','axiom','axioms','theory','coherence','persistence','threshold','thresholds'],
        answer:`The Practical Application paper defines coherence as support divided by disruption plus a positive offset, and describes how a persistent state responds as coherence crosses a boundary. This financial model uses measured proxies and a seven-observation memory half-life. The paper requires a threshold greater than one and calibrates it using the maxima from null or baseline runs at a chosen false-alarm rate. The financial boundary of ${f.state.threshold.toFixed(3)} is the 75th percentile of ordinary training states. It can fall below one and carries no calibrated false-alarm rate.`,
        source:{label:'ENT Practical Application, sections 2 and 5',url:`https://github.com/MUESdummy/Emergent-Necessity-Theory-ENT/blob/${f.theoryRevision}/ENT%20Practical%20Application.%20.pdf`}});
    if(f.backtest.diagnostics){
        const d=f.backtest.diagnostics, flat=d.versusNoChange, matched=d.versusStandard;
        details.push({label:'Direction and benchmark results',terms:['direction','closer','wins','ties'],
            answer:`The model correctly anticipated an increase, decrease or unchanged close in ${d.directionHits} of ${d.cases} cases. Its estimated close was nearer the outcome than the last close in ${flat.closer} cases, tied in ${flat.tied} and farther away in ${flat.farther}. Compared with the fitted model using the same inputs without the ENT terms, those counts were ${matched.closer}, ${matched.tied} and ${matched.farther}.`});
    }
    if(f.evidenceReview){
        const manuscripts=f.evidenceReview.manuscripts;
        const {k84}=manuscripts;
        const ethicalPaper='ethicalStructurism' in manuscripts?manuscripts.ethicalStructurism:manuscripts.seri;
        details.push({label:'How the manuscript informs this forecast',terms:['k84','manuscript','resilience'],
            answer:`K84 distinguishes a system's state relative to a threshold from the way that state persists over time. This market adaptation fits its boundary from earlier observations. In this result the ratio to that boundary was ${f.state.resilience.toFixed(3)}, and the separate persistence state was ${f.state.persistence.toFixed(3)}. Both feed the price fit. The held-out comparison measures whether those extra terms helped.`,
            source:{label:`${k84.title}, pp. ${k84.pages}`,url:k84.url}},
        {label:'Testing contradiction in AI outputs',terms:['ethical structurism','ethics','contradiction entropy'],
            answer:'The Ethical Structurism paper proposes estimating how an AI system responds to contradictions by comparing its token probabilities on paired prompts. This market calculation uses prices and indicators. Response entropy remains unmeasured for this receipt.',
            source:{label:`${ethicalPaper.title}, Appendix A`,url:ethicalPaper.url}},
        {label:'Structural Ethics Readiness Index (SERI)',terms:['seri','structural ethics readiness index'],
            answer:'The companion SERI framework tests AI systems for recursion containment, susceptibility to drift, stability after a disturbance, symbolic overreach and traceability of external effects. This market run conducts no AI stress tests. SERI remains unmeasured for this receipt.',
            source:{label:'SERI v0.1 framework, abstract and §1',url:'https://github.com/MUESdummy/SERI-ENT-Structural-Ethics/blob/94026dac23143f902b0b96bbf755ff81fac59de8/SERI%E2%80%94%20AI%20Ethics%20Framework%20(ENT).pdf'}});
    }
    if(f.research){
        for(const check of f.research.checks){
            const records=f.research.records.filter(r=>r.source===check.source);
            details.push({label:check.source,terms:[check.source,...(check.source.startsWith('SEC EDGAR')?['SEC','filing','filings']:check.source.includes('Federal Register')?['Federal Register','legislation','regulation']:[])],
                answer:`This report checked ${check.source} on ${day(f.research.checkedAt)}. ${check.status==='unavailable'?'The source was unavailable.':check.status==='empty'?'It returned no matching records.':`It returned ${check.count} matching records.`}${records.length?' One recorded item was “'+records[0].title+'” ('+records[0].date+').':''} These context checks carry no fitted price coefficient or probability of a future action.`,
                source:{label:check.source,url:check.requestUrl}});
        }
    }
    const vintage=f.fit.protocol==='rolling-origin'?'At each historical forecast date, only target closes that had already occurred could enter training.':'This archived result retains its original fit and calibration dates.';
    return {
        summary:`At the reference close of ${price(f.referencePrice)}, the fitted relationships pointed to ${price(f.estimate)}, a ${Math.abs(f.changePercent).toFixed(2)}% ${f.changePercent>0?'increase':f.changePercent<0?'decrease':'change'}. ${directions}${directions?'. ':''}These readings describe the environment. Their sign alone does not determine the price direction.`,
        mechanics:`The model divides support (${f.state.support.toFixed(3)}) by disruption (${f.state.disruption.toFixed(3)}) plus 0.05. The ratio of ${f.state.tau.toFixed(3)} fell ${condition} the fitted threshold of ${f.state.threshold.toFixed(3)}. A ridge regression combines the signals, relative threshold and persistence to estimate a volatility-scaled log return. The matched regression estimated ${price(f.comparison.standard.estimate)}. Their difference measures the effect of adding all ENT terms together.`,
        assumptions:`The financial adaptation uses a historical 75th-percentile threshold. Its proxies, signs and stability over this ${f.days}-${f.horizonUnit==='trading sessions'?'session':'day'} horizon are hypotheses. Provider revisions and selection of the available panel can change historical scores.`,
        counterevidence:`${comparison} The ENT interval score was ${ent.intervalLoss.toFixed(3)}, versus ${standard.intervalLoss.toFixed(3)} and ${noChange.intervalLoss.toFixed(3)} for the two benchmarks. Lower is better. Outcomes after the recorded cutoff provide the prospective test.`,
        connections:cascade?`${cascade.name}. ${cascade.assumption} This scenario gave ${price(cascade.estimate)} versus ${price(f.estimate)} in the observed case. Company announcements and proposed rules are separate context records.`:'This receipt contains no fitted cross-domain transmission path. Its available scenario comparisons describe conditional responses to changed inputs.',
        validation:`Across ${ent.count} nonoverlapping historical targets, ${ent.rangeHits} fell inside the model range and ${ent.toleranceHits} finished within ±12% of its point estimate. ${vintage} ${comparison}`,
        sources,details,
    };
}

export function eventExplanation(r:EventResult):ResultEvidence {
    const target=eventTargets[r.target], source={label:r.source,url:r.sourceUrl};
    const isQuake=target.domain==='geophysics';
    return {
        summary:`The last eight complete weeks averaged ${r.estimate.toFixed(2)} ${target.unit} per week. The latest complete week had ${r.lastWeek}. The estimate carries that eight-week rate into ${r.targetStart} through ${r.targetEnd}.`,
        mechanics:`The backend checked ${r.observed} dated ${target.unit} from ${r.observedStart} through ${r.observedEnd} and grouped them by day. Each historical target starts after a one-day gap that mirrors the incomplete issue day. Its signed forecast errors give the current range of ${r.lower}–${r.upper}.`,
        assumptions:`The frequency and coverage of ${source.label} must remain comparable. ${isQuake?'Changes in detection and aftershock clustering can change the event rate.':'Agency scheduling, holidays and editorial backlogs can bunch publications within a week.'} The ENT concepts of persistence and disruption are an interpretation of these assumptions. The calculation uses the observed event rate.`,
        counterevidence:`Using the previous week alone produced a mean error of ${r.previousWeekMae.toFixed(2)} events. The eight-week average missed by ${r.mae.toFixed(2)}. ${r.previousWeekMae<r.mae?'The shorter baseline had lower error in this sample.':r.previousWeekMae>r.mae?'The longer baseline had lower error in this sample.':'The two benchmarks tied in this sample.'} The next published weekly count tests the estimate.`,
        connections:target.context+' These possible channels are unscored and require exposure-specific evidence.',
        validation:`The app evaluated ${r.cases} disjoint target weeks. Average absolute error was ${r.mae.toFixed(2)} events. The interval applies historical signed-error quantiles to the current estimate. The catalog may revise prior records.`,sources:[source],
        details:[{label:target.title,terms:[target.title,isQuake?'magnitude':'agency',isQuake?'earthquake':'rule'],source,answer:`The selected series is ${target.title}. The latest included record is dated ${r.latestEvent}. Its target is an aggregate count of ${target.unit} over seven dates.`}],
    };
}
