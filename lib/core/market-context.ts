import { MARKETS, marketField, type Market } from './forecast-markets.ts';

export type ContextRecord = {kind:'company'|'policy'|'coverage'; title:string; date:string; url:string; source:string};
export type ContextResearch = {
    checkedAt:number;
    records:ContextRecord[];
    checks:Array<{source:string; requestUrl:string; status:'available'|'empty'|'unavailable'; count:number}>;
};

const company:Record<string,{cik:string;term:string}>={
    AAPL:{cik:'0000320193',term:'consumer electronics'},
    MSFT:{cik:'0000789019',term:'cloud computing'},
    JPM:{cik:'0000019617',term:'banking'},
    NVDA:{cik:'0001045810',term:'semiconductors'},
};
const etfThemes:Record<string,string>={
    'CSPX.L':'equity markets', 'EIMI.L':'emerging market equities', '1306.T':'Japanese equities',
    '2800.HK':'Hong Kong equities', '2828.HK':'Chinese equities', 'XIU.TO':'Canadian equities', 'IOZ.AX':'Australian equities',
    SPY:'equity markets', QQQ:'technology sector', IWM:'small businesses',
    XLP:'consumer staples', XLV:'health care', IEF:'Treasury securities',
    GLD:'gold market', XLE:'energy sector', TLT:'Treasury securities',
};
type Plan={kind:ContextRecord['kind'];source:string;url:string;cik?:string};
const iso=(ms:number)=>new Date(ms).toISOString().slice(0,10);

export function contextPlan(symbol:Market, now:number):Plan[] {
    const entity=company[symbol], topic=entity?.term??etfThemes[symbol]??'digital assets';
    const q=new URLSearchParams({per_page:'6',order:'newest','conditions[term]':topic,
        'conditions[publication_date][gte]':iso(now-90*86400000),'conditions[publication_date][lte]':iso(now)});
    for(const field of ['title','type','publication_date','html_url'])q.append('fields[]',field);
    q.append('conditions[type][]','PRORULE');q.append('conditions[type][]','RULE');
    const name=MARKETS[symbol].replace(/["()]/g,'').trim();
    const newsQuery=marketField(symbol)==='crypto'?`"${name}" (blockchain OR cryptocurrency OR regulation)`:
        entity?`"${name}" (earnings OR investment OR regulation)`:`"${topic}"`;
    const news=new URLSearchParams({query:newsQuery,mode:'ArtList',format:'json',timespan:'14d',sort:'DateDesc',maxrecords:'12'});
    const plans:Plan[]=[
        {kind:'policy',source:'US Federal Register',url:'https://www.federalregister.gov/api/v1/documents.json?'+q},
        {kind:'coverage',source:'GDELT international coverage',url:'https://api.gdeltproject.org/api/v2/doc/doc?'+news},
    ];
    // Intermediary filings are context for a connected business. They never
    // stand in for a token issuer's action or a fund constituent's decision.
    const filer=entity ?? (marketField(symbol)==='crypto'?{cik:'0001679788'}:null);
    if(filer) plans.push({kind:'company',source:entity?'SEC EDGAR · selected issuer':'SEC EDGAR · Coinbase, US trading venue',
        url:'https://data.sec.gov/submissions/CIK'+filer.cik+'.json',cik:filer.cik});
    return plans;
}

type Raw=Record<string,unknown>;
const object=(v:unknown):Raw=>v&&typeof v==='object'?v as Raw:{};
function sourceLink(v:unknown,host?:string) {
    if(typeof v!=='string')return null;
    try {
        const u=new URL(v);
        if(u.protocol!=='https:'||u.username||u.password||u.port||(host&&u.hostname!==host))return null;
        return u;
    }catch{return null;}
}
export function parseContext(plan:Plan,raw:unknown,now:number):ContextRecord[] {
    const data=object(raw), result:ContextRecord[]=[], seen=new Set<string>(), domains=new Set<string>();
    function note(title:unknown, date:unknown, url:URL|null, label:string) {
        if(!url||typeof title!=='string'||!title.trim()||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return;
        const t=Date.parse(date+'T00:00:00Z');
        if(!Number.isFinite(t)||iso(t)!==date||t>now||now-t>(plan.kind==='coverage'?15:91)*86400000||seen.has(url.href))return;
        if(plan.kind==='coverage'&&domains.has(url.hostname))return;
        seen.add(url.href);domains.add(url.hostname);
        result.push({kind:plan.kind,title:title.slice(0,300),date,url:url.href,source:label});
    }
    if(plan.kind==='policy') {
        if(!Array.isArray(data.results))throw new Error('Invalid regulatory response');
        for(const item of data.results) {
            const row=object(item);
            if(row.type!=='Proposed Rule'&&row.type!=='Rule')continue;
            note(row.type+' · '+String(row.title??''),row.publication_date,sourceLink(row.html_url,'www.federalregister.gov'),plan.source);
        }
    } else if(plan.kind==='company') {
        if(!plan.cik||Number(data.cik)!==Number(plan.cik))throw new Error('Filer identity mismatch');
        const f=object(object(data.filings).recent);
        if(!Array.isArray(f.form)||!Array.isArray(f.filingDate)||!Array.isArray(f.accessionNumber)||!Array.isArray(f.primaryDocument))throw new Error('Missing filing table');
        for(let i=0;i<f.form.length&&result.length<4;i++){
            const form=f.form[i],accession=f.accessionNumber[i],document=f.primaryDocument[i];
            if(!['8-K','10-K','10-Q'].includes(form)||typeof accession!=='string'||!/^\d{10}-\d{2}-\d{6}$/.test(accession)||typeof document!=='string'||!/^[\w.-]+\.htm[l]?$/i.test(document))continue;
            note(String(data.name??'Issuer')+' · '+form,f.filingDate[i],sourceLink('https://www.sec.gov/Archives/edgar/data/'+Number(plan.cik)+'/'+accession.replaceAll('-','')+'/'+document),plan.source);
        }
    } else {
        if(!Array.isArray(data.articles))throw new Error('Invalid coverage list');
        for(const entry of data.articles){
            const row=object(entry), url=sourceLink(row.url);
            const day=typeof row.seendate==='string'?row.seendate.replace(/^(\d{4})(\d{2})(\d{2})T\d{6}Z$/,'$1-$2-$3'):null;
            note(row.title,day,url,url?.hostname??plan.source);
        }
    }
    return result.slice(0,4);
}
