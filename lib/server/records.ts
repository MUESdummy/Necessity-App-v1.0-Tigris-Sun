import { db } from './db';
import { cutoffTimestamp, type PredictionRecord } from '../core/predictions';
import { HttpError } from './http';
const columns = 'r.id,r.question,r.instrument,r.category,r.days,r.status,r.created_at,f.issued_at,f.matures_at,f.lower_bound,f.upper_bound,f.coverage,f.point_estimate,f.observed_value,f.observed_at,f.unit,f.outcome_source,f.metric';
export async function recordsFor(userId: string, params?: URLSearchParams) {
    let cutoff: number | null = null;
    try {
        cutoff = cutoffTimestamp(params?.get('through') ?? null);
    }
    catch (e) {
        throw new HttpError(400, (e as Error).message);
    }
    const id = params?.get('id');
    const values: (string | number)[] = [userId];
    let where = 'r.user_id=?';
    if (id) {
        where += ' AND r.id=?';
        values.push(id);
    }
    if (cutoff !== null) {
        where += ' AND r.created_at<=?';
        values.push(cutoff);
    }
    const result = await db().prepare(`SELECT ${columns} FROM research r LEFT JOIN forecast_results f ON f.research_id=r.id WHERE ${where} ORDER BY r.created_at DESC,r.id LIMIT 1001`).bind(...values).all<any>();
    if (result.results.length > 1000)
        throw new HttpError(422, 'This export exceeds 1,000 records. Choose an earlier cutoff date.');
    if (id && !result.results.length)
        throw new HttpError(404, 'Prediction not found.');
    return result.results as PredictionRecord[];
}
