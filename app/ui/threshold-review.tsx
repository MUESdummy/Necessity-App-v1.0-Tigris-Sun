import type { ThresholdReview } from '@/lib/core/threshold-review';

type Sample = ThresholdReview['all'];
const percent=(n:number)=>n.toFixed(2)+'%';
const groupLabel=(name:string)=>name.replaceAll('-',' ');

export function ErrorComparison({sample:s}:{sample:Sample}) {
    const matched=s.standard<=s.ent, flat=s.noChange<=s.ent;
    return <p><strong>{flat?'Keeping the last price did as well or better on average.':matched?'The simpler model did as well or better on average.':'ENT had the lowest average price error in this sample.'}</strong>{' '}
        Across {s.count} separate windows, average price error was {percent(s.ent)} for ENT, {percent(s.noChange)} for an unchanged price and {percent(s.standard)} for the same inputs without ENT. Lower is better.</p>;
}

export function ThresholdDetails({review:r}:{review:ThresholdReview}) {
    const side=r.above?'at or above':'below';
    return <details className="research-detail">
        <summary>How stable was the ENT threshold reading?</summary>
        <p>The model grouped {r.series} outside indicators into {r.groups} families. Support relative to disruption was {r.ratio.toFixed(4)}, {side} the fitted threshold of {r.boundary.toFixed(4)}.</p>
        <p>Using that same boundary for the recent history, the last {r.run} consecutive {r.run===1?'reading was':'readings were'} on this side.
            {r.transition?' The preceding reading was on the other side.':' The available continuous record ends before we can establish a change of sides.'} This alone does not tell us which way the price will move.</p>
        <p>Setting one family at a time to neutral changed sides in {r.singleFlips} of {r.groups} checks.
            {r.pairs>0&&<> Neutralizing two at once changed sides in {r.pairFlips} of {r.pairs} checks.</>}
            {Math.abs(r.largest.delta)>=0.00005&&<> The strongest single sensitivity was to {groupLabel(r.largest.groups[0])} ({r.largest.delta>0?'+':''}{r.largest.delta.toFixed(4)} in the ratio).</>}
            {' '}These are tests on the same data. They add no independent outcomes.</p>
        <p>Each earlier forecast used its own fitted boundary. {r.same?`When the reading was on this same side, both price tests passed in ${r.same.jointHits} of ${r.same.count} windows.`:'No prior window began on this side.'}
            {' '}{r.other?`On the other side they passed in ${r.other.jointHits} of ${r.other.count}.`:'No prior window began on the other side.'} The tests require the close to be inside the forecast range and within 12% of the estimate.</p>
    </details>;
}
