import type { ContextRecord } from './market-context.ts';

export type FeedPlan={source:string;url:string;kind:'company'|'coverage'|'policy';format:'rss'|'atom'|'govuk'|'releases';hosts:string[];topic?:string};
const issuer:Record<string,[string,string,string,FeedPlan['format']]>={
    AAPL:['Apple Newsroom','https://www.apple.com/newsroom/rss-feed.rss','apple.com','atom'],
    MSFT:['Microsoft Source','https://news.microsoft.com/source/feed/','microsoft.com','rss'],
    NVDA:['NVIDIA corporate blog','https://blogs.nvidia.com/feed/','nvidia.com','rss'],
};
export function additionalSources(symbol:string,topic:string):FeedPlan[]{
    const ukTopic=topic==='digital assets'?'cryptoassets':topic==='equity markets'?'equity investment':topic;
    const query=new URLSearchParams({q:ukTopic,count:'12',order:'-public_timestamp',fields:'title,description,link,public_timestamp,format'});
    for(const format of ['consultation','consultation_outcome','policy_paper'])query.append('filter_format',format);
    const feeds:FeedPlan[]=[{source:'UK government policy and consultations',url:'https://www.gov.uk/api/search.json?'+query,kind:'policy',format:'govuk',hosts:['gov.uk'],topic:ukTopic},
        {source:'BBC Business · trade and geopolitical coverage',url:'https://feeds.bbci.co.uk/news/business/rss.xml',kind:'coverage',format:'rss',hosts:['bbc.co.uk','bbc.com']}];
    const project=symbol==='ETH'?'ethereum/go-ethereum':symbol==='BTC'?'bitcoin/bitcoin':null;
    if(project)feeds.push({source:project+' · software releases',url:'https://api.github.com/repos/'+project+'/releases?per_page=6',kind:'coverage',format:'releases',hosts:['github.com'],topic:project});
    const item=issuer[symbol];
    if(item)feeds.push({source:item[0],url:item[1],kind:'company',format:item[3],hosts:[item[2]]});
    return feeds;
}
const entities:Record<string,string>={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
function clean(v:string){
    return v.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&(?:amp|lt|gt|quot|apos);/g,k=>entities[k.slice(1,-1)]).trim();
}
export function feedRecords(plan:FeedPlan,text:string,now:number):ContextRecord[]{
    const records:ContextRecord[]=[],seen=new Set<string>();
    function add(title:string,link:string,date:string){
        let url:URL;try{url=new URL(link);}catch{return;}
        const t=Date.parse(date);
        if(!title||!Number.isFinite(t)||t>now||now-t>(plan.format==='rss'&&plan.kind==='coverage'?14:90)*86400000||url.protocol!=='https:'||url.username||url.password||url.port||
            !plan.hosts.some(h=>url.hostname===h||url.hostname.endsWith('.'+h))||seen.has(url.href))return;
        seen.add(url.href);records.push({kind:plan.kind,title:title.slice(0,300),date:new Date(t).toISOString().slice(0,10),url:url.href,source:plan.source});
    }
    if(plan.format==='releases'){
        const releases=JSON.parse(text);
        if(!Array.isArray(releases))throw new Error('Invalid release history');
        for(const row of releases){
            if(row?.draft!==false || row.prerelease!==false || typeof row.tag_name!=='string' || typeof row.html_url!=='string' ||
                !row.html_url.startsWith('https://github.com/'+plan.topic+'/releases/tag/'))continue;
            add('Software release · '+row.tag_name,row.html_url,row.published_at);
        }
    }else if(plan.format==='govuk'){
        const data=JSON.parse(text);
        if(!Array.isArray(data.results))throw new Error('Invalid GOV.UK search results');
        const keywords=(plan.topic??'').toLowerCase().split(' ').map(s=>s==='cryptoassets'?'crypto':s.replace(/s$/,'')).filter(s=>s.length>2);
        for(const row of data.results){
            if(!['policy_paper','consultation','consultation_outcome'].includes(row?.format)||typeof row.title!=='string'||typeof row.link!=='string'||!/^\/[a-z]/.test(row.link))continue;
            if(!keywords.some(s=>(row.title+' '+(row.description??'')).toLowerCase().includes(s)))continue;
            add(row.format.replaceAll('_',' ')+' · '+row.title,'https://www.gov.uk'+row.link,row.public_timestamp);
        }
    } else {
        if(!/<(?:rss|feed)(?:\s|>)/i.test(text)||/<!DOCTYPE|<!ENTITY/i.test(text))throw new Error('Invalid syndication feed');
        const blocks=plan.format==='rss'?text.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi):text.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi);
        for(const [,entry] of blocks){
            const field=(name:string)=>clean(entry.match(new RegExp('<'+name+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+name+'>','i'))?.[1]??'');
            const title=field('title');
            if(plan.kind==='coverage'&&!/\b(tariffs?|sanctions?|trade|exports?|imports?|war|oil|global|central banks?|inflation|interest rates?|geopolitical|energy|supply chains?)\b/i.test(title+' '+field('description')))continue;
            const link=plan.format==='rss'?field('link'):clean(entry.match(/<link\b[^>]*\bhref=["']([^"']+)["']/i)?.[1]??'');
            add(title,link,field('pubDate')||field('published')||field('updated'));
        }
    }
    return records.sort((a,b)=>b.date.localeCompare(a.date)).slice(0,4);
}
