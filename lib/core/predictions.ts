import { PRICE_SCORE_METRIC } from './token-policy.ts';
/** Reporting rules. Probabilities and realized price error are different measures. */
export const FIELDS = {
    crypto: 'Cryptocurrencies', equities: 'Stocks / ETFs', commodities: 'Commodities',
    science: 'Geophysics / cosmology', events: 'World current events',
} as const;
export type Field = keyof typeof FIELDS;
export const HORIZONS = [{ days: 12, metal: 'copper' }, { days: 28, metal: 'silver' }, { days: 84, metal: 'gold' }] as const;
export type PredictionRecord = {
    id: string;
    question: string;
    instrument: string;
    category: Field;
    days: number;
    status: string;
    created_at: number;
    issued_at: number | null;
    matures_at: number | null;
    lower_bound: string | number | null;
    upper_bound: string | number | null;
    coverage: string | number | null;
    point_estimate: string | number | null;
    observed_value: string | number | null;
    observed_at: number | null;
    unit: string | null;
    outcome_source: string | null;
    metric: string | null;
};
export function meccaTime(value: number | string | null | undefined) {
    if (value == null)
        return 'Not yet available';
    return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date(value)) + ' · Mecca (UTC+03:00)';
}
/** Only a resolved positive-valued target with this declared metric can be scored. */
function decimal(value: string | number) {
    const match = String(value).match(/^([+-]?)(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i);
    if (!match || String(value).length > 150)
        throw new Error('Invalid decimal');
    const digits = BigInt(match[2] + (match[3] || '')) * (match[1] === '-' ? BigInt(-1) : BigInt(1));
    const scale = (match[3]?.length || 0) - Number(match[4] || 0);
    if (Math.abs(scale) > 100)
        throw new Error('Decimal scale exceeded');
    return { digits, scale };
}
export function accuracy(record: Pick<PredictionRecord, 'point_estimate' | 'observed_value' | 'observed_at' | 'metric' | 'status'>) {
    const pending = { label: 'Awaiting outcome', below: false, exactFraction: null as string | null };
    if (record.status !== 'resolved' || !['relative_price_closeness_v1', PRICE_SCORE_METRIC].includes(record.metric || '') || record.observed_at == null || record.point_estimate == null || record.observed_value == null) return pending;
    try {
        const f=decimal(record.point_estimate),a=decimal(record.observed_value),scale=Math.max(f.scale,a.scale);
        const F=f.digits*BigInt(10)**BigInt(scale-f.scale),A=a.digits*BigInt(10)**BigInt(scale-a.scale);
        if(F<BigInt(0)||A<=BigInt(0)||(record.metric===PRICE_SCORE_METRIC&&F===BigInt(0)))return pending;
        const error=F>A?F-A:A-F;
        // Retain the original denominator for historical v1 records; never reinterpret them.
        const base=record.metric===PRICE_SCORE_METRIC?F:A;
        let n=(error>=base?BigInt(0):base-error)*BigInt(100),d=base;
        let x=n,y=d;while(y){const r=x%y;x=y;y=r;}n/=x;d/=x;
        const whole=n/d;let rem=n%d,tail='';
        // Terminating decimals are exact; recurring/very long expansions retain an exact rational record.
        while(rem&&tail.length<24){rem*=BigInt(10);tail+=(rem/d).toString();rem%=d;}
        const label=whole.toString()+(tail?'.'+tail:'')+(rem?'…':'')+'%';
        return {label,below:n<BigInt(50)*d,exactFraction:n.toString()+'/'+d.toString()+'%'};
    } catch {return pending;}
}
export function usdPrice(price: number) {
    return new Intl.NumberFormat('en-US', price >= 1 ? {style:'currency',currency:'USD',maximumFractionDigits:2} : {style:'currency',currency:'USD',maximumSignificantDigits:5}).format(price);
}
export function rangeLabel(r: PredictionRecord) {
    if (r.issued_at == null || r.lower_bound == null || r.upper_bound == null || r.coverage == null)
        return 'Not yet issued';
    return `${r.lower_bound}–${r.upper_bound} ${r.unit || ''} · ${r.coverage}% ${r.status==='experimental'?(Number(r.coverage)===80?'calibration target (experimental)':'simulation range (uncalibrated)'):'forecast interval'}`;
}
export function cutoffTimestamp(value: string | null) {
    if (!value)
        return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
        throw new Error('Choose a valid cutoff date.');
    const timestamp = Date.parse(value + 'T23:59:59.999+03:00');
    if (!Number.isFinite(timestamp) || new Date(timestamp + 3 * 3600000).toISOString().slice(0, 10) !== value)
        throw new Error('Choose a valid cutoff date.');
    return timestamp;
}
export function exportRecord(r: PredictionRecord) {
    return { id: r.id, question: r.question, field: FIELDS[r.category] || r.category, horizonDays: r.days, status: r.status,
        askedAtUTC: new Date(r.created_at).toISOString(), askedAtMecca: meccaTime(r.created_at),
        predictionIssuedAtUTC: r.issued_at == null ? null : new Date(r.issued_at).toISOString(), predictionIssuedAtMecca: meccaTime(r.issued_at),
        maturesAtMecca: meccaTime(r.matures_at), forecastInterval: rangeLabel(r), measuredAccuracy: accuracy(r).label,
        accuracyExactFraction: accuracy(r).exactFraction, accuracyMetric: r.metric, pointEstimate: r.point_estimate, observedValue: r.observed_value, unit: r.unit,
        observedAtMecca: meccaTime(r.observed_at), outcomeSource: r.outcome_source };
}
