import archive from '../../public/validation/gold-monthly-macro.json' with {type:'json'};
import {monthKey} from '../core/commodity-model';
import {goldMacroFingerprint, goldMacroUrl, parseGoldMacro, selectGoldMacro} from '../core/gold-macro';
import {boundedText, cacheRead} from './feeds';
import {withinResearchBudget} from './research-deadline';

export async function goldMacroData(signal: AbortSignal) {
    const provider = await withinResearchBudget(10_000, async deadline => {
        const cutoff = Date.now();
        const combined = AbortSignal.any([signal, deadline]);
        return cacheRead('gold-monthly-macro:v1:' + monthKey(cutoff), 6 * 3600_000, async () => {
            const response = await fetch(goldMacroUrl, {headers: {Accept: 'text/csv'}, signal: combined, redirect: 'manual'});
            if (response.status<200||response.status>=300) throw new Error('FRED publication unavailable.');
            const csv = await boundedText(response, 160_000);
            const latest = parseGoldMacro(csv, monthKey(cutoff) - 1).at(-1)?.month;
            if (latest === undefined || latest < monthKey(cutoff) - 2) throw new Error('No recent common FRED month.');
            return {sourceUrl: goldMacroUrl, retrievedAt: new Date().toISOString(), sha256: await goldMacroFingerprint(csv), csv};
        }, combined);
    }, () => new Error('Macro publication check timed out.')).catch(() => null);
    return selectGoldMacro(Date.now(), provider, archive);
}
