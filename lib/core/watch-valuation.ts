import {alignLens, dateUTC, type LensData} from './forecast-evidence.ts';

const DAY=86400000;
export const CONDITIONS=['Unworn','Very good','Good','Fair'] as const;
export const CONTENTS=['Original box and papers','Original papers only','Watch only'] as const;
export const MAX_SALES=20;
type Obj=Record<string, unknown>;
export type WatchSale={date:string,at:number,usd:number,source:string,house:string};
export class WatchInputError extends Error {}
function fail(message:string):never {throw new WatchInputError(message);}
const textField=(v:unknown,max=100)=>typeof v==='string'&&v.trim().length<=max?v.trim():'';
const object=(v:unknown):Obj=>v&&typeof v==='object'&&!Array.isArray(v)?v as Obj:{};
const pick=(v:unknown,allowed:readonly string[])=>typeof v==='string'&&allowed.includes(v)?v:'';
function sourceLot(raw:unknown) {
    let u:URL;try {u=new URL(textField(raw,360));}catch{return null;}
    if(u.protocol!=='https:'||u.username||u.password||u.port)return null;
    const host=u.hostname.toLowerCase().replace(/^www\./,'');
    const path=u.pathname.replace(/\/+$/,'');
    // Require a lot identifier, not an index, search page, or an arbitrary hostname.
    // Never contact user-supplied URLs. The submitter, not a scraper, checks the sale.
    const patterns:[string,string,RegExp][]=[
        ['phillips.com','Phillips',/^\/(?:detail\/[^/]+\/((?:[a-z]{2})?\d{5,})|[^?#]*lot\/(\d+)(?:\/[\w-]+)?)$/i],
        ['christies.com',"Christie's",/^\/(?:en\/lot\/(?:[\w-]+-)?(\d{5,})|lot\/(?:[\w-]+-)?(\d{5,}))$/i],
        ['sothebys.com',"Sotheby's",/^\/en\/(?:buy\/auction\/\d{4}\/[^/]+\/([^/]+)|auctions\/ecatalogue\/\d{4}\/[^/]+\/lot\.(\d+)\.html)$/i],
        ['bonhams.com','Bonhams',/^\/(?:auction|auctions)\/\d+\/lot\/\d+[a-z]?(?:\/[\w-]+)?$/i],
    ];
    const p=patterns.find(([domain,,rx])=>domain===host&&rx.test(path));
    if(!p)return null;
    const matches=path.match(p[2])!;
    // Christie's lot IDs and classic Phillips product IDs identify a lot globally.
    const id=(host==='christies.com' || (host==='phillips.com' && /^\/detail\//i.test(path)))
        ? matches.slice(1).find(Boolean)!.toLowerCase()
        : host==='bonhams.com'?path.replace(/(\/lot\/\d+[a-z]?)\/.*$/i,'$1').toLowerCase():path.toLowerCase();
    return {house:p[1],key:host+':'+id,source:'https://www.'+host+path};
}
function q(values:number[],p:number){const a=[...values].sort((x,y)=>x-y),t=(a.length-1)*p,i=Math.floor(t);return a[i]+(a[Math.ceil(t)]-a[i])*(t-i);}
export function valueWatch(input:unknown,now=Date.now()) {
    const o=object(input),brand=textField(o.brand),reference=textField(o.reference),variant=textField(o.variant);
    const condition=pick(o.condition,CONDITIONS),contents=pick(o.contents,CONTENTS);
    if(!brand||!reference||!variant||!condition||!contents)fail('Specify the maker, exact reference, configuration, condition and delivery contents.');
    if(o.confirmed!==true)fail('Confirm that you checked each original sold-lot record against these criteria.');
    if(!Array.isArray(o.sales)||o.sales.length<5||o.sales.length>MAX_SALES)fail('Provide 5 to 20 different completed sales.');
    const anchor=Math.floor(now/DAY)*DAY, seen=new Set<string>();
    const sales:WatchSale[]=o.sales.map((v,index)=>{
        const row=object(v), prefix='Sale '+(index+1)+': ',date=textField(row.date,10),at=dateUTC(date),usd=row.usd;
        if(!Number.isFinite(at)||at>anchor||at<anchor-180*DAY)fail(prefix+'use a completed sale from the past 180 days (UTC).');
        if(typeof usd!=='number'||!Number.isFinite(usd)||usd<=0||usd>100_000_000||Math.abs(Math.round(usd*100)-usd*100)>0.0001)fail(prefix+'enter a positive USD sale price with at most two decimals.');
        if(row.currency!=='USD'||row.basis!=='sold-premium-ex-tax')fail(prefix+'only original USD sold prices including buyer’s premium, excluding tax and shipping, are comparable.');
        const lot=sourceLot(row.source);if(!lot)fail(prefix+'enter the official result URL for a supported auction lot.');
        if(seen.has(lot.key))fail(prefix+'this lot already appears in the comparison.');
        seen.add(lot.key);return {date,at,usd,source:lot.source,house:lot.house};
    });
    sales.sort((a,b)=>a.at-b.at||a.source.localeCompare(b.source));
    const dates=new Set(sales.map(x=>x.at)),houses=new Set(sales.map(x=>x.house));
    if(houses.size<2)fail('Use sales from at least two auction houses.');
    if(dates.size<3||sales.at(-1)!.at-sales[0].at<14*DAY)fail('The sample needs at least three sale dates spanning at least 14 days.');
    if(anchor-sales.at(-1)!.at>60*DAY)fail('At least one comparable must have sold within the past 60 days.');
    const prices=sales.map(x=>x.usd);
    return {method:'comparable-sales-v1' as const,brand,reference,variant,condition,contents,asOf:anchor,currency:'USD' as const,
        count:sales.length,houses:houses.size,median:q(prices,.5),p25:q(prices,.25),p75:q(prices,.75),sales};
}
export type WatchValuation=ReturnType<typeof valueWatch>;
export function watchContext(v: WatchValuation, input:LensData[], expected:readonly string[]) {
    const times=Array.from({length:305},(_,i)=>v.asOf+(i-304)*DAY);
    const used=input.filter(x=>expected.includes(x.lens.id)).map(d=>({d,...alignLens(d,times)})).filter(x=>x.aligned.at(-1)!=null && x.scores.at(-1)!=null);
    const series=used.map(({d,aligned})=>({id:d.lens.id,name:d.lens.domain,provider:d.lens.provider,url:d.lens.sourceUrl,observed:aligned.at(-1)!.at,value:aligned.at(-1)!.value,lag:d.lens.lag,retrievedAt:d.retrievedAt}));
    const result=(reason:string,matched:null|{median:number;count:number;houses:number;sources:string[]}=null)=>({series,expected:expected.length,reason,matched});
    if(expected.length<3||new Set(expected).size!==expected.length||new Set(used.map(c=>c.d.lens.id)).size!==expected.length||used.length!==expected.length)return result('Incomplete context. No adjustment or zero-fill was applied.');
    if(v.count<10)return result('At least ten comparable sales are needed for the additional context comparison.');
    const groups=new Set(used.map(c=>c.d.lens.family));
    if(groups.size<3)return result('Fewer than three distinct context families are available.');
    const distance=(at:number)=>{
        const i=times.indexOf(at), sums=new Map<string,number[]>();
        for(const c of used){
            const a=c.scores[i],b=c.scores.at(-1);if(a==null||b==null)return null;
            const key=c.d.lens.family;const vals=sums.get(key)??[];vals.push((a-b)**2);sums.set(key,vals);
        }
        // Equal weight per family (not per feed); lagged point-in-time alignment.
        return [...sums.values()].reduce((s,distances)=>s+distances.reduce((t,x)=>t+x,0)/distances.length,0)/sums.size;
    };
    const scored=v.sales.map(s=>({s,d:distance(s.at)})).filter((x):x is {s:WatchSale;d:number}=>x.d!==null).sort((a,b)=>a.d-b.d || b.s.at-a.s.at || a.s.source.localeCompare(b.s.source));
    if(scored.length<10)return result('Fewer than ten sales have complete dated context.');
    const k=Math.ceil(scored.length/2), cutoff=scored[k-1].d;
    // Include ties rather than selecting arbitrary sales at the boundary.
    const nearest=scored.filter(x=>x.d<=cutoff).map(x=>x.s);
    if(nearest.length===scored.length)return result('The context does not separate the sales.');
    const hs=new Set(nearest.map(s=>s.house));
    if(hs.size<2)return result('The closest market conditions are represented by only one auction house.');
    return result('Descriptive sensitivity to historical market conditions; predictive accuracy has not been measured.',{median:q(nearest.map(s=>s.usd),.5),count:nearest.length,houses:hs.size,sources:nearest.map(s=>s.source)});
}
