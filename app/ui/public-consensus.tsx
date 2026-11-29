import type {PublicConsensus} from '@/lib/core/public-consensus';

const rate=(n:number)=>n.toLocaleString('en',{minimumFractionDigits:1,maximumFractionDigits:1});
function gap(points:number){
    const amount=rate(Math.abs(points));
    if(amount==='0.0')return 'within 0.05 percentage points of the panel';
    return amount+' percentage '+(amount==='1.0'?'point':'points')+' '+(points>0?'above':'below')+' the panel';
}
export function ConsensusComparison({value}:{value?:PublicConsensus}){
    const source=value?.status==='matched'?value.source:value?.status==='unavailable'?value.context?.source:undefined;
    return <section aria-label="Public forecast comparison" className="consensus-comparison">
        <h4>How does this compare with public forecasts?</h4>
        {value?.status==='matched'?<>
            <p>For {value.period}, the panel average is <strong>{rate(value.panelMean)}%</strong> annual inflation.</p>
            {value.ent?<>
                <p>The ENT structural forecast is <strong>{rate(value.ent.estimate)}%</strong>, {gap(value.ent.differencePoints)}.</p>
                {value.ent.issuedMethod==='structural'?<p>eNecessity used this ENT estimate for the issued outlook.</p>:
                    <p>The app issued <strong>{rate(value.estimate)}%</strong>, {gap(value.differencePoints)}. It selected {value.ent.issuedMethod==='local'?'a model based on the country’s own inflation history':value.ent.issuedMethod==='signals'?'a comparison of the measured economic signals':'the most recent annual inflation rate'} based on earlier forecast errors.</p>}
            </>:<p>The issued app estimate was <strong>{rate(value.estimate)}%</strong>, {gap(value.differencePoints)}. This comparison did not record a separate ENT estimate.</p>}
            <p>{value.explanation}</p>
        </>:value?<><p>{value.reason}</p>{value.status==='unavailable'&&value.context&&<p>{value.context.text}</p>}</>:<p>No public comparison was saved when this forecast was issued.</p>}
        {source&&<p><a href={source.url} target="_blank" rel="noopener noreferrer">{source.name} · {source.vintage}</a></p>}
    </section>;
}

export function CopperScope({gold=false}:{gold?:boolean}){
    return <p className="muted-note">Copper research is available for eligible stocks, ETFs and crypto. {gold&&'The gold ETF has its own closing price and forecast window. '}<a href="/?field=markets">Explore eligible markets</a></p>;
}
