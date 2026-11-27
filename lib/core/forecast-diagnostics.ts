import type { ModelCase } from './ent-forecast.ts';

type Direction = Pick<ModelCase,'actual'|'reference'|'ent'|'standard'|'noChange'>;

/** Compare point estimates against the same observed close on each held-out origin. */
export function priceDiagnostics(cases: readonly Direction[]) {
    if (!cases.length) throw new Error('No resolved forecasts to compare.');
    const versusStandard={closer:0,tied:0,farther:0,meanGainPp:0};
    const versusNoChange={...versusStandard};
    let upActual=0,downActual=0,upForecast=0,downForecast=0,directionHits=0;
    for(const c of cases) {
        const values=[c.actual,c.reference,c.ent.estimate,c.standard.estimate,c.noChange.estimate];
        if(!values.every(x=>Number.isFinite(x)&&x>0))throw new Error('Invalid paired price forecast.');
        const observed=Math.sign(c.actual-c.reference);
        const forecast=Math.sign(c.ent.estimate-c.reference);
        if(observed===forecast)directionHits++;
        if(observed>0)upActual++;
        if(observed<0)downActual++;
        if(forecast>0)upForecast++;
        if(forecast<0)downForecast++;
        const entError=Math.abs(c.ent.estimate-c.actual);
        for(const [model,summary] of [[c.standard,versusStandard],[c.noChange,versusNoChange]] as const) {
            const gain=Math.abs(model.estimate-c.actual)-entError;
            // Decimal price midpoints can produce tiny roundoff on subtraction.
            const tolerance=4*Number.EPSILON*Math.max(c.actual,c.ent.estimate,model.estimate);
            if(Math.abs(gain)<=tolerance)summary.tied++;
            else if(gain>0)summary.closer++;
            else summary.farther++;
            summary.meanGainPp+=100*gain/c.actual;
        }
    }
    const n=cases.length;
    versusStandard.meanGainPp/=n;
    versusNoChange.meanGainPp/=n;
    return {cases:n,directionHits,upActual,downActual,flatActual:n-upActual-downActual,
        upForecast,downForecast,flatForecast:n-upForecast-downForecast,versusStandard,versusNoChange};
}
