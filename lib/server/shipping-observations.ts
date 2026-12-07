import {shippingHistoryDays,shippingRoutes,type ShippingRoute} from '../core/shipping.ts';
const endpoint='https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Chokepoints_Data/FeatureServer/0/query';
const day=86400000;
const date=(at:number)=>new Date(at).toISOString().slice(0,10);
export function shippingURL(route:ShippingRoute,before:string, span:'latest'|'history'='history'){
    const url=new URL(endpoint);
    url.search=new URLSearchParams({where:"portid='"+shippingRoutes[route].portId+"' AND date < DATE '"+before+"'",
        orderByFields:'date DESC',resultRecordCount:span==='latest'?'1':String(shippingHistoryDays),returnGeometry:'false',
        outFields:'portid,date,n_total',f:'json'}).toString();
    return url;
}
export function parseShipping(raw:unknown,route:ShippingRoute,today:number, span:'latest'|'history'='history'){
    if(!raw||typeof raw!=='object'||!('features' in raw)||!Array.isArray(raw.features)||raw.features.length!==(span==='latest'?1:shippingHistoryDays))
        throw Error('Incomplete PortWatch response.');
    const t: number[]=[],counts:number[]=[];
    for(const row of [...raw.features].reverse()){
        const a=row?.attributes;
        if(a?.portid!==shippingRoutes[route].portId||typeof a.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(a.date)
            ||!Number.isSafeInteger(a.n_total)||a.n_total<0)throw Error('Missing or incorrect PortWatch observations.');
        const at=Date.parse(a.date+'T00:00:00Z');
        if(!Number.isFinite(at)||date(at)!==a.date||at>=today||(t.length>0&&at!==t[t.length-1]+day))throw Error('Dates are incomplete.');
        t.push(at);counts.push(a.n_total);
    }
    return {counts,earliest:t[0],latest:t[t.length-1]};
}
