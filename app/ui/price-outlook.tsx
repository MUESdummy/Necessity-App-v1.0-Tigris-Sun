import { useId, type ReactNode } from 'react';

import {isListedMarket,listing,listingCurrency,type Market} from '@/lib/core/forecast-markets';
import {horizonLabel} from './market-interests';
import type {PublicConsensus} from '@/lib/core/public-consensus';
import {ConsensusComparison} from './public-consensus';
import {PlainReading, ResearchDisclaimer} from './plain-reading';

type Coverage = {hits:number; count:number; low:number; high:number; recent?: {hits:number; count:number}};
type PriceOutlookProps = {
    period: string;
    range: string;
    unit?: string;
    reading: ReactNode;
    coverage?: Coverage | null;
    comparison?: ReactNode;
    publicConsensus?:PublicConsensus;
    marketContext?: ReactNode;
    outcome?: 'monthly average' | 'closing price';
};

export function PriceOutlook({period,range,unit,reading,coverage,comparison,publicConsensus,marketContext,outcome='closing price'}:PriceOutlookProps) {
    const heading=useId();
    return <>
        <section className="price-outlook" aria-labelledby={heading}>
            <PlainReading deferDisclaimer>
                <p>{reading}</p>
                <p className="price-outlook-period">{period}</p>
                <h3 id={heading}><strong>{range}</strong>{unit&&<span> {unit}</span>}</h3>
            </PlainReading>
            {marketContext}
            {coverage&&<div className="price-outlook-confidence">
                <h4>How reliable is this range?</h4>
                <p><strong>Under similar market conditions, about {coverage.low}% to {coverage.high}% of {outcome==='monthly average'?'monthly averages':'closing prices'} could land inside their forecast range.</strong></p>
                <p>In {coverage.count} earlier tests, the range caught the {outcome} {coverage.hits} {coverage.hits===1?'time':'times'} and missed {coverage.count-coverage.hits} {coverage.count-coverage.hits===1?'time':'times'}. {coverage.recent&&<>In the latest {coverage.recent.count} tests, <strong>{coverage.recent.hits} landed inside</strong>. </>}{coverage.hits*2<coverage.count?'A price outside the range was more common in these tests. ':''}{coverage.high-coverage.low>25?'That leaves considerable uncertainty about how often it will work again.':'Unexpected market changes can still move the price outside the range.'}</p>
            </div>}
            <ConsensusComparison value={publicConsensus}/>
            {comparison&&<p className="price-outlook-comparison">{comparison}</p>}
        </section>
        <ResearchDisclaimer/>
    </>;
}

export function PriceMarketContext({symbol,source,reference,referenceLabel,model,children}:{symbol:Market;source?:string|null;reference:string;referenceLabel:string;model:string;children?:ReactNode}){
    const venue=isListedMarket(symbol)?listing(symbol).venue:source;
    return <section className="price-market-context" aria-label="Market and forecast details">
        <span className="status-pill">{model}</span>
        <p className="market-window-line">{symbol}/{listingCurrency(symbol)} · {venue||'Venue unrecorded'} · {horizonLabel(symbol)}</p>
        <p className="market-reference">{referenceLabel} · {reference}{isListedMarket(symbol)&&source&&<> · Source: {source}</>}</p>
        {children}
    </section>;
}
