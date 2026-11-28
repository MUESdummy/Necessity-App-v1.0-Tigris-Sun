'use client';
import { useId, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { answersFor, resultQuestions, type ResultEvidence } from '@/lib/core/result-explanation';
import styles from './result-explanation.module.css';

export function ResultExplanation({explanation,children}:{explanation:ResultEvidence;children?:ReactNode}) {
    return <ExplanationPanel key={explanation.summary+explanation.mechanics} evidence={explanation}>{children}</ExplanationPanel>;
}

function ExplanationPanel({evidence,children}:{evidence:ResultEvidence;children?:ReactNode}) {
    const id=useId();
    const [question,setQuestion]=useState('');
    const [submitted,setSubmitted]=useState('');
    const [previous,setPrevious]=useState('');
    const answers=answersFor(evidence,submitted,previous);
    function ask(value:string){setPrevious(submitted);setQuestion(value);setSubmitted(value.trim());}
    return <section className={styles.panel} aria-labelledby={id+'-title'}>
        <h3 id={id+'-title'}>Why this result?</h3>
        <p>{evidence.summary}</p>
        <details className="research-detail"><summary>How was this calculated?</summary>
            <p>{evidence.mechanics}</p>{children}<p>{evidence.assumptions}</p>
            <p><strong>Evidence against the estimate. </strong>{evidence.counterevidence}</p>
            <p><strong>Connections to other domains. </strong>{evidence.connections}</p>
            {!!evidence.sources?.length&&<ul className="source-check-list">{evidence.sources.map(s=><li key={s.label+s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.label}</a></li>)}</ul>}
        </details>
        <form className={styles.form} onSubmit={e=>{e.preventDefault();ask(question);}}>
            <label htmlFor={id+'-question'}>Ask about this result</label>
            <p id={id+'-help'}>Ask why, check a source, or see what could change the forecast.</p>
            <div className={styles.entry}><input id={id+'-question'} value={question} maxLength={240} aria-describedby={id+'-help'} placeholder="What could make this estimate wrong?" onChange={e=>setQuestion(e.target.value)}/><Button type="submit" disabled={!question.trim()}>Ask</Button></div>
        </form>
        <div className={styles.questions} aria-label="Suggested questions">{resultQuestions.map(q=><button type="button" key={q.key} onClick={()=>ask(q.question)}>{q.question}</button>)}</div>
        <div role="status" aria-live="polite" aria-atomic="true" className={styles.answer}>{submitted&&(answers.length?answers.map((a,i)=><div key={a.heading+i}><h4>{a.heading}</h4><p>{a.text}</p>{a.source&&<a href={a.source.url} target="_blank" rel="noopener noreferrer">{a.source.label}</a>}</div>):<p>This result contains no recorded answer to that question. Try one of the suggested questions or the name of a source.</p>)}</div>
    </section>;
}
