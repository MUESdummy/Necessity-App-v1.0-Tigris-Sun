import { archiveRevision, catalog, type Sale } from './catalog.ts';

const median = (x:number[]) => {
    const sorted = [...x].sort((a,b) => a-b);
    const i = Math.floor(sorted.length/2);
    return sorted.length % 2 ? sorted[i] : (sorted[i-1]+sorted[i])/2;
};
const DAY = 86_400_000;
export function analyzeSales(sales:Sale[],now:number) {
    const asOfDay=Math.floor(now/DAY)*DAY;
    const ordered = sales.filter(s=>Date.parse(s.date+'T00:00:00Z')<=asOfDay).sort((a,b) => a.date.localeCompare(b.date));
    const byDate = new Map<string,number[]>();
    for (const s of ordered) byDate.set(s.date,[...(byDate.get(s.date) ?? []),s.usd]);
    const daily = [...byDate].map(([date,prices]) => ({date,price:median(prices)}));
    const dayPrice = (past:typeof daily, asOf:number) => {
        const recent = past.filter(d=>asOf-Date.parse(d.date+'T00:00:00Z')<=365*DAY);
        if(recent.length<3 || asOf-Date.parse(recent.at(-1)!.date+'T00:00:00Z')>90*DAY)return null;
        return median(recent.slice(-5).map(d=>d.price));
    };
    const errors:number[] = [];
    let hits=0, directionHits=0, modelAbs=0, flatAbs=0;
    for(let i=1;i<daily.length;i++) {
        // Issue after the preceding sale date closes. The next sale may occur at
        // any later date, so its timing cannot select which predictions are scored.
        const issueDay=Date.parse(daily[i-1].date+'T00:00:00Z');
        const estimated=dayPrice(daily.slice(0,i),issueDay);
        if(estimated===null)continue;
        const actual=daily[i].price,miss=Math.abs(actual-estimated);
        if(miss<=.12*estimated)hits++;
        const previous=daily[i-1].price;
        if(Math.sign(estimated-previous)===Math.sign(actual-previous))directionHits++;
        errors.push(100*miss/actual);
        modelAbs+=miss;
        flatAbs+=Math.abs(actual-daily[i-1].price);
    }
    const last=daily.at(-1),estimate=dayPrice(daily,asOfDay);
    return {
        sales:ordered,dates:daily.length,latest:last?.date??null,
        issuedAt:new Date(now).toISOString(),archiveRevision,estimate,
        nextChange:estimate!==null && last ? 100*(estimate/last.price-1) : null,
        latestPrice:last?.price??null, skipped:Math.max(0,daily.length-1-errors.length),
        hits,directionHits,tests:errors.length,medianError:errors.length?median(errors):null,
        mae:errors.length?modelAbs/errors.length:null,flatMae:errors.length?flatAbs/errors.length:null,
        historicalMedian:daily.length ? median(daily.map(d=>d.price)) : null,
        firstDate:daily[0]?.date ?? null,
        observedChange:daily.length>=2 ? 100*(last!.price/daily[0].price-1) : null,
    };
}
export type Valuation = ReturnType<typeof analyzeSales>;
const lotPatterns:[RegExp,RegExp,string][]=[
    [/(?:^|\.)ha\.com$/, /\/a\/(\d+-\d+)\.s$/i, ''],
    [/(?:^|\.)ebay\.com$/, /^\/itm\/(?:[^/]+\/)?(\d{8,})$/i, 'ebay-'],
    [/(?:^|\.)getbezel\.com$/, /^\/listings\/(\d+)$/i, 'Bezel '],
    [/(?:^|\.)phillips\.com$/, /^\/detail\/[^/]+\/((?:[a-z]{2})?\d+)$/i, 'Phillips '],
    [/(?:^|\.)christies\.com$/, /^\/(?:en\/)?lot\/(?:[^/]*-)?(\d+)$/i, 'Christies '],
    [/(?:^|\.)bonhams\.com$/, /^\/auctions?\/(\d+\/lot\/\d+[a-z]?)(?:\/.*)?$/i, 'Bonhams '],
];

// Auction venues can expose the same lot under different host or title aliases.
function lotKey(url:URL) {
    const host=url.hostname.toLowerCase().replace(/^www\./,'');
    const path=url.pathname.replace(/\/+$/,'');
    for (const [domain, pattern, prefix] of lotPatterns) {
        const match=domain.test(host) && path.match(pattern);
        if(match)return prefix+match[1].toLowerCase();
    }
    return host+path;
}

export function reportFor(id:unknown, rows:unknown, attested:unknown, now=Date.now()):Valuation {
    const target = catalog.find(x=>x.id===id);
    if(!target) throw new Error('Choose a listed collectible.');
    if(!Array.isArray(rows) || rows.length>20) throw new Error('Add up to 20 completed sales.');
    if(rows.length && attested!==true) throw new Error('Confirm that the sales match the selected specification.');
    const seen=new Set(target.sales.map(s=>s.source));
    const lots=new Set(target.sales.flatMap(s=>[s.lot,lotKey(new URL(s.source))]));
    const extra:Sale[]=rows.map((row,i) => {
        const bad = (msg:string):never=>{throw new Error('Sale '+(i+1)+': '+msg);};
        if(!row || typeof row!=='object')return bad('invalid record.');
        if(target.priceBasis==='winning-bid' && row.priceBasis!=='winning-bid')return bad('use the winning bid before all fees for this reference.');
        const {date,usd,source}=row, time=Date.parse(date+'T00:00:00Z');
        if(typeof date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(time)||time>now||new Date(time).toISOString().slice(0,10)!==date)return bad('choose a valid completed sale date.');
        if(typeof usd!=='number'||!Number.isFinite(usd)||usd<=0||usd>100_000_000||Math.abs(usd*100-Math.round(usd*100))>.00001)return bad('enter a positive USD price with at most two decimals.');
        let u:URL;
        try {u=new URL(typeof source==='string' && source.length<=500 ? source : '');} catch {return bad('enter the original HTTPS lot URL.');}
        const host=u.hostname.toLowerCase();
        if(u.protocol!=='https:'||u.username||u.password||u.port||!/(^|\.)(ha\.com|phillips\.com|sothebys\.com|christies\.com|bonhams\.com|stacksbowers\.com|getbezel\.com|ebay\.com)$/.test(host))return bad('use an original sale URL from a listed venue.');
        if(!/\d/.test(u.pathname)||u.pathname.length<6||/(?:\/search|\/sch\/|\/results)/i.test(u.pathname))return bad('use an individual sold lot rather than search results.');
        u.search='';u.hash='';
        const link=u.href.replace(/\/$/,'');
        const lot=lotKey(u);
        if(seen.has(link)||lots.has(lot))return bad('this lot is already included.');
        seen.add(link);lots.add(lot);
        return {date,usd,source:link,lot,origin:'user',priceBasis:target.priceBasis};
    });
    return analyzeSales([...target.sales,...extra],now);
}
