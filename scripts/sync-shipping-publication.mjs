// Run from Node 22.13 or later, with public HTTPS access to IMF/Oxford PortWatch.
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {writeFileSync} from 'node:fs';
import {parseShipping,shippingURL} from '../lib/server/shipping-observations.ts';
import {shippingRoutes} from '../lib/core/shipping.ts';
import {boundedBytes} from '../lib/server/response-size.ts';

const now=new Date(), checkedAt=now.toISOString(), today=checkedAt.slice(0,10), midnight=Date.parse(today+'T00:00:00Z');
const records=await Promise.all(Object.keys(shippingRoutes).map(async route=>{
    const url=shippingURL(route,today);
    const response=await fetch(url,{headers:{accept:'application/json'},signal:AbortSignal.timeout(35_000),redirect:'error'});
    if(!response.ok)throw Error('PortWatch did not return the requested publication.');
    const raw=await boundedBytes(response,700_000);
    const {latest}=parseShipping(JSON.parse(new TextDecoder().decode(raw)),route,midnight);
    if(midnight-latest>14*86400000)throw Error('Publication is too far behind the retrieval date.');
    return [route,{url:url.href,through:new Date(latest).toISOString().slice(0,10),
        sha256:createHash('sha256').update(raw).digest('hex'),originalBytes:raw.length,
        gzip:gzipSync(raw,{level:9,mtime:0}).toString('base64')}];
}));
const payload={publisher:'IMF/Oxford PortWatch',checkedAt,routes:Object.fromEntries(records)};
// Never overwrite an archived edition. Adoption needs a separately reviewed change.
const dest = new URL(`../lib/server/shipping-publication-${today}.json`,import.meta.url);
writeFileSync(dest, JSON.stringify(payload)+'\n', {flag:'wx'});
console.log('Saved new candidate only', dest.pathname);
