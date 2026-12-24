import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {alternatePassage,shippingEstimate,shippingRoutes,type ShippingRoute} from '../core/shipping.ts';
import {parseShipping,shippingURL} from './shipping-observations.ts';
import {boundedText} from './response-size.ts';
import {withinResearchBudget} from './research-deadline.ts';
import saved from './shipping-publication-2026-12-19.json' with {type:'json'};
export {parseShipping,shippingURL};

const day=86_400_000;
const date=(time:number)=>new Date(time).toISOString().slice(0,10);
type Publication=typeof saved;

export function verifiedShippingPublication(route:ShippingRoute,now:number,archive:Publication=saved) {
    const checked=Date.parse(archive.checkedAt), today=Math.floor(now/day)*day;
    if(!Number.isFinite(checked)||checked>now||now-checked>7*day)throw Error('No recent verified PortWatch publication.');
    const row=archive.routes[route];
    if(!row||row.url!==shippingURL(route,date(checked)).href||!Number.isInteger(row.originalBytes)||
        row.originalBytes<1||row.originalBytes>700_000)throw Error('The saved PortWatch source does not match.');
    const raw=gunzipSync(Buffer.from(row.gzip,'base64'),{maxOutputLength:700_000});
    if(raw.length!==row.originalBytes||createHash('sha256').update(raw).digest('hex')!==row.sha256)
        throw Error('The saved PortWatch source failed verification.');
    const observations=parseShipping(JSON.parse(raw.toString('utf8')),route,Math.floor(checked/day)*day);
    if(date(observations.latest)!==row.through || today-observations.latest>14*day)
        throw Error('The last verified PortWatch observation is too old or inconsistent.');
    return {...observations,sourceUrl:row.url,sourceMode:'dated-publication' as const,sourceCheckedAt:archive.checkedAt};
}

async function routeHistory(route:ShippingRoute,request:typeof fetch,now:number,signal:AbortSignal){
    const today=Math.floor(now/day)*day,url=shippingURL(route,date(today));
    let raw:unknown=null;
    try{
        const response=await request(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(14_000)]),headers:{accept:'application/json'}});
        if(response.ok)raw=JSON.parse(await boundedText(response,700_000));
    }catch{signal.throwIfAborted();}
    // Wrong-route, duplicate or stale observations returned as a catalog fail validation.
    // A transport outage or an explicit provider error can use the dated original bytes.
    const unavailable=raw===null || (typeof raw==='object' && raw!==null && 'error' in raw && !('features' in raw));
    const data=unavailable?verifiedShippingPublication(route,now):{
        ...parseShipping(raw,route,today),sourceUrl:url.href,sourceMode:'live' as const,sourceCheckedAt:new Date(now).toISOString(),
    };
    return data;
}

export function shippingOutlook(route:ShippingRoute,request:typeof fetch=fetch,now=Date.now()){
    const today=Math.floor(now/day)*day,peer=alternatePassage[route];
    return withinResearchBudget(40_000,async signal=>{
        const [data,other]=await Promise.all([
            routeHistory(route,request,now,signal),
            peer?routeHistory(peer,request,now,signal).catch(()=>null):null,
        ]);
        const matched=other?.latest===data.latest && other.earliest===data.earliest?other:null;
        const publicationLagDays=(today-data.latest)/day;
        return {route,name:shippingRoutes[route].name,issuedAt:new Date(now).toISOString(),observedStart:date(data.earliest),observedEnd:date(data.latest),
            targetStart:date(today+day),targetEnd:date(today+7*day),publicationLagDays,sourceUrl:data.sourceUrl,
            alternateSource:matched&&peer?{route:peer,name:shippingRoutes[peer].name,url:matched.sourceUrl,
                sourceMode:matched.sourceMode,checkedAt:matched.sourceCheckedAt}:null,
            sourceMode:data.sourceMode,sourceCheckedAt:data.sourceCheckedAt,...shippingEstimate(data.counts,publicationLagDays,matched?.counts)};
    },()=>Error('PortWatch exceeded the research deadline.'));
}
export type ShippingOutlook=Awaited<ReturnType<typeof shippingOutlook>>;
