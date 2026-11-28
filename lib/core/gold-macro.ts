import {monthKey, monthLabel} from './commodity-model.ts';

export const goldMacroDrivers = [
    {id: 'FII10', label: 'Yield on ten-year inflation-protected US Treasury bonds', sourceUrl: 'https://fred.stlouisfed.org/series/FII10'},
    {id: 'TWEXBGSMTH', label: 'US dollar against trading partners', sourceUrl: 'https://fred.stlouisfed.org/series/TWEXBGSMTH'},
    {id: 'FEDFUNDS', label: 'Overnight US interest rate', sourceUrl: 'https://fred.stlouisfed.org/series/FEDFUNDS'},
];
export const goldMacroUrl = 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=' + goldMacroDrivers.map(driver => driver.id).join(',');
export const goldMacroArchiveUrl = '/validation/gold-monthly-macro.json';

export type GoldMacroPanel = {
    rows: {month: number; features: number[]}[];
    drivers: typeof goldMacroDrivers;
    lagMonths: 0 | 1;
};
type SourceMode = 'provider' | 'archived-publication';
export type GoldMacroEvidence = {
    status: SourceMode | 'unavailable';
    through: string | null;
    lagMonths: 0 | 1 | null;
    retrievedAt: string | null;
    drivers: typeof goldMacroDrivers;
    downloadUrl: string;
    fingerprint: string | null;
    archiveUrl: string | null;
};
export type GoldMacroSource = {sourceUrl: string; retrievedAt: string; sha256: string; csv: string};

export function parseGoldMacro(csv: string, through: number) {
    const [header, ...lines] = csv.trim().split(/\r?\n/);
    if (header !== 'observation_date,FII10,TWEXBGSMTH,FEDFUNDS') throw new Error('Unexpected FRED series or order.');
    const rows: GoldMacroPanel['rows'] = [];
    let previous: {month: number; levels: number[]} | undefined;
    let lastSeen = -Infinity;
    for (const line of lines) {
        const cells = line.split(',');
        const date = /^(\d{4})-(0[1-9]|1[0-2])-01$/.exec(cells[0]);
        if (!date || cells.length !== 4) throw new Error('Invalid monthly FRED observation.');
        const month = Number(date[1]) * 12 + Number(date[2]) - 1;
        if (month <= lastSeen) throw new Error('FRED observation dates are not increasing.');
        lastSeen = month;
        if (month > through) continue;
        const raw = cells.slice(1);
        if (!previous && raw.some(value => value === '' || value === '.')) continue;
        if (!raw.every(value => /^-?\d+(\.\d+)?$/.test(value))) throw new Error('Missing or invalid FRED series value.');
        const levels = raw.map(Number);
        if (!levels.every(Number.isFinite) || levels[1] <= 0) throw new Error('Invalid monetary observation.');
        if (previous) {
            if (month !== previous.month + 1) throw new Error('Incomplete monthly FRED history.');
            // Yields are published in percent, so their first differences are percentage points.
            rows.push({month, features: [levels[0] - previous.levels[0], Math.log(levels[1] / previous.levels[1]), levels[2] - previous.levels[2]]});
        }
        previous = {month, levels};
    }
    return rows;
}

export async function goldMacroFingerprint(csv: string) {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(csv));
    return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function selectGoldMacro(now: number, provider: GoldMacroSource | null, archive: GoldMacroSource | null) {
    const referenceMonth = monthKey(now) - 1;
    // All three feeds publish completed market averages. Allow a fortnight for release.
    // Apply the identical lag in historical folds; original releases can still be revised.
    const eligibleMonth = referenceMonth - (new Date(now).getUTCDate() < 15 ? 1 : 0);
    const empty: GoldMacroEvidence = {
        status: 'unavailable', retrievedAt: null, through: null, fingerprint: null, archiveUrl: null,
        lagMonths: null, drivers: [], downloadUrl: goldMacroUrl,
    };
    let best: {panel: GoldMacroPanel | null; evidence: GoldMacroEvidence} = {panel: null, evidence: empty};
    const sources: [SourceMode, GoldMacroSource | null][] = [['provider', provider], ['archived-publication', archive]];
    for (const [status, source] of sources) {
        if (!source || source.sourceUrl !== goldMacroUrl) continue;
        const retrieved = Date.parse(source.retrievedAt);
        if (!Number.isFinite(retrieved) || retrieved > now || await goldMacroFingerprint(source.csv) !== source.sha256) continue;
        let rows: GoldMacroPanel['rows'];
        try { rows = parseGoldMacro(source.csv, eligibleMonth); } catch { continue; }
        const latest = rows.at(-1)?.month;
        if (latest === undefined || rows.length < 120) continue;
        const lag = referenceMonth - latest;
        if (lag !== 0 && lag !== 1) continue;
        if (!best.panel || lag < best.panel.lagMonths) {
            best = {
                panel: {rows, drivers: goldMacroDrivers, lagMonths: lag},
                evidence: {
                    status, through: monthLabel(latest), lagMonths: lag, retrievedAt: source.retrievedAt, drivers: goldMacroDrivers,
                    downloadUrl: source.sourceUrl, fingerprint: source.sha256,
                    archiveUrl: status === 'archived-publication' ? goldMacroArchiveUrl : null,
                },
            };
        }
        if (latest === eligibleMonth) break;
    }
    return best;
}
