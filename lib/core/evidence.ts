/** Point-in-time evidence checks; domain calibration remains an explicit research input. */
export type Evidence = {
    id: string;
    domain: string;
    sourceUrl: string;
    originCluster: string;
    incentiveCluster: string;
    eventAt: number;
    publishedAt: number;
    ingestedAt: number;
    expiresAt: number;
    verified: boolean;
    licensed: boolean;
    supports: 'supports' | 'contradicts' | 'context';
};
export function assessEvidence(rows: Evidence[], cutoff: number) {
    const ids = new Set<string>();
    const eligible = rows.filter(row => {
        let https = false;
        try {
            https = new URL(row.sourceUrl).protocol === 'https:';
        }
        catch { }
        const valid = row.id.length > 0 && !ids.has(row.id) && row.domain.length > 0 && row.originCluster.length > 0 && row.incentiveCluster.length > 0 && https && row.verified && row.licensed && [row.eventAt, row.publishedAt, row.ingestedAt, row.expiresAt].every(Number.isFinite) && row.eventAt <= cutoff && row.publishedAt <= cutoff && row.ingestedAt <= cutoff && row.expiresAt >= cutoff;
        if (valid)
            ids.add(row.id);
        return valid;
    });
    const origins = new Set(eligible.map(x => x.originCluster));
    const incentives = new Set(eligible.map(x => x.incentiveCluster));
    return { eligibleIds: eligible.map(x => x.id), independentOrigins: origins.size, incentiveGroups: incentives.size, contradictionIds: eligible.filter(x => x.supports === 'contradicts').map(x => x.id), passesMinimum: origins.size >= 2 && incentives.size >= 2 };
}
