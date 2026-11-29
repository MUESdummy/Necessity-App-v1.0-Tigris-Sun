// Each channel has one predeclared interpretation. Signs describe hypotheses about inflation pressure.
export const annualChannels = {
    currency: {name:'Exchange rate against the US dollar', floor:1, sign:1, unit:'local currency per USD'},
    rates: {name:'US overnight interest rate', floor:0.5, sign:-1, unit:'%'},
    oil: {name:'Brent crude oil', floor:5, sign:1, unit:'USD/barrel'},
    wheat: {name:'US hard red winter wheat', floor:5, sign:1, unit:'USD/metric ton'},
    gpr: {name:'Newspaper coverage of geopolitical risk', floor:5, sign:1, unit:'index points'},
} as const;
export type AnnualChannel=keyof typeof annualChannels;
export type ExternalChannel=Exclude<AnnualChannel,'currency'>;
export type ExternalSource={
    channel:ExternalChannel; provider:string; url:string; fingerprint:string; retrievedAt:string;
    from:string; through:string; monthsInWindow:number; months:number; latest:number; unit:string;
};
export const economicModelNames={
    unchanged:'carry the last inflation rate forward',
    local:'compare earlier years in the country’s own inflation history',
    signals:'compare similar years using the measured economic signals',
    structural:'compare similar years using the economic signals, an ENT threshold and its persistence',
} as const;
export type IssuedEconomicModel=keyof typeof economicModelNames;

/** Compare January through the same month of each year. Require every constituent month. */
export function completedAnnualMeans(points:{month:number;value:number}[],lastMonth:number) {
    const groups=new Map<number,number[]>();
    for(const [i,p] of points.entries()){
        if(!Number.isInteger(p.month)||!Number.isFinite(p.value)||(i>0&&p.month<=points[i-1].month))
            throw Error('An economic reference series has invalid or duplicated months.');
        const year=Math.floor(p.month/12);
        if(p.month>lastMonth||p.month%12>lastMonth%12)continue;
        const group=groups.get(year)??[];
        group.push(p.value);groups.set(year,group);
    }
    const means=new Map<number,number>();
    for(const [year,values] of groups)if(values.length===lastMonth%12+1)means.set(year,values.reduce((s,v)=>s+v,0)/values.length);
    return means;
}
