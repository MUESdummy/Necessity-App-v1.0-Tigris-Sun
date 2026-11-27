import type { SocietalCountry } from './societal-countries.ts';

export const societalOptions = {
    'labor-parity': {
        category: 'social', title: 'Gender gap in labor-force participation', indicator: 'SL.TLF.CACT.FM.ZS',
        reference: 100, rawMaximum: null, maxGap: null, units: 'percentage points',
        definition: 'A ratio of 100% means that women and men participate in the labor force at equal rates. The gap is the distance of the female-to-male ratio from 100%.',
        source: 'ILO modeled estimates via the World Bank',
        limit: 'Participation includes people working or seeking work. It omits unpaid work, differences in pay and working conditions.',
        connections: 'Caregiving, access to education and labor-market policy can affect participation. This estimate uses the resulting participation series and does not separately identify those effects.',
    },
    'representation': {
        category: 'social', title: 'Gender gap in parliamentary seats', indicator: 'SG.GEN.PARL.ZS',
        reference: 50, rawMaximum: 100, maxGap: 50, units: 'percentage points',
        definition: 'The gap is the distance between women’s share of seats in the single or lower house of parliament and a 50% reference.',
        source: 'Inter-Parliamentary Union via the World Bank',
        limit: 'Seat counts measure representation in one chamber. Elections and changes to reserved seats can cause abrupt changes.',
        connections: 'Election calendars, candidate selection and representation rules can change seat shares. They are possible explanations rather than separately modeled causes.',
    },
    'income-gini': {
        category: 'economic', title: 'Income or consumption inequality (Gini)', indicator: 'SI.POV.GINI',
        reference: 0, rawMaximum: 100, maxGap: 100, units: 'Gini points',
        definition: 'The World Bank’s Gini index runs from 0 (complete equality) to 100 (complete inequality). The gap shown is the Gini index itself.',
        source: 'World Bank Poverty and Inequality Platform',
        limit: 'National surveys can measure income or consumption and use different definitions. These estimates do not measure wealth inequality.',
        connections: 'Taxes, transfers, labor income and survey design can all change the index. Their individual effects are outside this forecast.',
    },
    'bottom-fifth': {
        category: 'economic', title: 'Income share of the lowest fifth', indicator: 'SI.DST.FRST.20',
        reference: 20, rawMaximum: 20, maxGap: 20, units: 'percentage points',
        definition: 'Under equal distribution, the lowest-income 20% would receive 20% of income or consumption. The gap is how far their measured share falls short.',
        source: 'World Bank Poverty and Inequality Platform',
        limit: 'The bottom fifth is identified separately in each survey. Survey concepts and household coverage can change over time.',
        connections: 'Employment, social transfers and price changes may affect the lowest fifth. This model observes the final distribution and does not estimate policy effects.',
    },
} as const;

export type SocietalMetric = keyof typeof societalOptions;
export type SocietalCategory = 'social' | 'economic';
export type SocialObservation = { year:number; raw:number; gap:number };
export type SocietalCase = { origin:number; target:number; baseline:number; estimate:number; actual:number; ungated:number };
export type SocietalValidation = {
    cases:SocietalCase[]; withinOne:number; directionHits:number; mae:number; unchangedMae:number; ungatedMae:number;
};
export type WdiFallback = {downloaded:string; validUntil:string; bulkUrl:string};
export type SocietalContext = {
    title:string; source:string; url:string; interpretation:string; year:number|null; value:number|null; updated:string|null; fallback:WdiFallback|null;
};
export type SocietalResult = {
    country:SocietalCountry; metric:SocietalMetric; targetYear:number; sourceUrl:string; updated:string; fallback:WdiFallback|null;
    observations:number; latest:SocialObservation | null; horizon:number | null; estimate:number | null;
    validation:SocietalValidation | null; reason:string | null; context:SocietalContext|null;
};
