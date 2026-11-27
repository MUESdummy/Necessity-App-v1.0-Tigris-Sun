import {geopoliticalPublication} from './geopolitical-publication.ts';
import {regionalContext} from './gpr-context.ts';
import {shippingOutlook} from './shipping-data.ts';
import type {ShippingRoute} from '../core/shipping.ts';

const locations={
    suez:{country:'EGY',name:'Egypt'},cape:{country:'ZAF',name:'South Africa'},
    malacca:{country:'MYS',name:'Malaysia'},panama:{country:'PAN',name:'Panama'},
} as const;

export async function shippingReport(route:ShippingRoute,requestSignal:AbortSignal) {
    const issued=new Date(),location=locations[route];
    const signal=AbortSignal.any([requestSignal,AbortSignal.timeout(45_000)]);
    const optional=AbortSignal.any([signal,AbortSignal.timeout(12_000)]);
    const [shipping,context,press]=await Promise.all([
        shippingOutlook(route,fetch,issued.valueOf()),
        regionalContext(location.country,issued,optional),
        geopoliticalPublication('GLOBAL',issued,optional).then(r=>({description:'In '+r.latest+
            ', sampled newspapers gave geopolitical risks '+(r.reference>=100?'more':'less')+
            ' attention than their 1985–2019 average. This reflects editorial choices as well as real events.'})).catch(()=>null),
    ]);
    return {shipping,context,press,economy:location.name};
}
export type ShippingReport=Awaited<ReturnType<typeof shippingReport>>;
