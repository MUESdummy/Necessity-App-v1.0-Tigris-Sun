import {publicPolicyEdition,type PolicyQuestion} from '../core/policy-outlook.ts';
import snapshot from './policy-index-snapshot.json' with {type:'json'};
import {boundedText} from './response-size.ts';

type Index = 'opec' | 'kyiv' | 'treasury';
const catalogs = {
    opec:{name:'OPEC press releases',url:'https://www.opec.org/press-releases.html'},
    kyiv:{name:'Ukraine presidential statements',url:'https://www.president.gov.ua/en/news/all'},
    treasury:{name:'US Treasury sanctions notices',url:'https://ofac.treasury.gov/recent-actions'},
} as const;
type Entry={date:string;title:string;url:string};
const months=['january','february','march','april','may','june','july','august','september','october','november','december'];
function indexDate(day:string,month:string,year:string) {
    const m=months.indexOf(month.toLowerCase())+1;
    return year+'-'+String(m).padStart(2,'0')+'-'+day.padStart(2,'0');
}
function label(html:string) {
    return html.replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&nbsp;/g,' ').replace(/&#039;|&apos;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim();
}

/** Only a dated, allowlisted publisher link can enter the public update list. */
export function policyIndexEntries(index:Index,html:string,now:number):Entry[]{
    let total=0;
    const entries:Entry[]=[];
    const record=(date:string,title:string,href:string,relevant:boolean)=>{
        const day=Date.parse(date+'T00:00:00Z');
        if(!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==date||day>now)return;
        const url=new URL(href,catalogs[index].url);
        if(url.origin!==new URL(catalogs[index].url).origin)return;
        total++;
        if(relevant&&title&&now-day<=45*86_400_000)entries.push({date,title,url:url.href});
    };
    if(index==='opec'){
        for(const block of html.split(/class="[^"]*\bpritem\b[^"]*"/).slice(1)){
            const title=label(block.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]??'');
            const link=block.match(/href="(\.\/pr-detail\/\d+-(\d{1,2})-([a-z]+)-(\d{4})\.html)"/i);
            if(link)record(indexDate(link[2],link[3],link[4]),title,link[1],/production|ministerial meeting|market stability|voluntary adjustment/i.test(title));
        }
    }else if(index==='kyiv'){
        for(const block of html.split('class="item_stat_headline"').slice(1)){
            const anchor=block.match(/<h3>\s*<a href="(https:\/\/www\.president\.gov\.ua\/en\/news\/[a-z0-9-]+-\d+)">([\s\S]*?)<\/a>/i);
            const date=block.match(/class="date [^"]*">[\s\S]*?(\d{1,2}) ([A-Za-z]+) (\d{4})/);
            if(!anchor||!date)continue;
            const title=label(anchor[2]);
            record(indexDate(date[1],date[2],date[3]),title,anchor[1],/peace|negotiat|diploma|reconstruction|security guarantee|settlement/i.test(title));
        }
    }else{
        for(const match of html.matchAll(/<a\b[^>]*href="(\/recent-actions\/(\d{4})(\d{2})(\d{2})(?:_\d+)?)"[^>]*>([^<]+)<\/a>/gi)){
            const title=label(match[5]);
            record(match[2]+'-'+match[3]+'-'+match[4],title,match[1],/\bIran(?:ian)?\b/i.test(title));
        }
    }
    if(!total)throw Error('No valid dated entries in publisher index.');
    return entries.sort((a,b)=>b.date.localeCompare(a.date)).filter((row,i,all)=>all.findIndex(x=>x.url===row.url)===i).slice(0,3);
}
export async function policyReport(question:PolicyQuestion,now=Date.now(),request:typeof fetch=fetch){
    const edition=publicPolicyEdition(question,now);
    const index:Index=question==='opec'?'opec':question==='ukraine'?'kyiv':'treasury';
    const catalog=catalogs[index];
    let entries:Entry[]|null=null;
    let status:'publisher'|'dated index'|'unavailable'='unavailable';
    let observedAt:string|null=null;
    try{
        const response=await request(catalog.url,{signal:AbortSignal.timeout(10_000),headers:{Accept:'text/html'}});
        if(response.ok){
            entries=policyIndexEntries(index,await boundedText(response,800_000),now);
            status='publisher';observedAt=new Date(now).toISOString();
        }
    }catch{/* A publisher outage does not alter the dated research record. */}
    if(entries===null){
        const saved=snapshot[index], age=now-Date.parse(saved.checkedAt);
        if(age>=0&&age<7*86_400_000){
            entries=saved.entries;status='dated index';observedAt=saved.checkedAt;
        }
    }
    return {...edition,monitor:{...catalog,status,observedAt,checkedAt:new Date(now).toISOString(),entries}};
}
export type PolicyReport=Awaited<ReturnType<typeof policyReport>>;
