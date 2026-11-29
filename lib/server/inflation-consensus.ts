import type {IssuedEconomicModel} from '../core/economic-evidence.ts';
import {noSurvey, type PublicConsensus} from '../core/public-consensus.ts';
import {boundedText} from './response-size.ts';

type Survey = {country:string; year:number; mean:number; name:string; url:string; vintage:string; publicDate:string; verifiedFrom?:string; note?:string};
const canadaBase='https://www.canada.ca/en/department-finance/services/publications/private-sector-survey';
const canadaName='Department of Finance Canada · private sector survey';
const swissUrl='https://kof.ethz.ch/en/news-and-events/media/press-releases/2026/09/kof-consensus-forecast-2026-09.html';
const spanishUrl='https://www.funcas.es/textointegro/panel-de-previsiones-de-la-economia-espanola-septiembre-2026/';
const southAfricanUrl='https://www.ber.ac.za/Documents/ViewMode/7ee19c12-cb29-45fe-9a3c-498e000c2f87';
const maxSurveyAge=180*86_400_000;
// Dates, exact table columns and forecast definitions are checked against the linked publications.
const archive:Survey[]=[
    ...[{country:'CAN',mean:2.2},{country:'USA',mean:2.4}].map(row=>({...row,year:2027,name:canadaName,url:canadaBase+'/2026/09.html',vintage:'September 2026',publicDate:'2026-11-05'})),
    {country:'ESP',year:2027,mean:2.5,name:'Funcas · economic forecasts panel',url:spanishUrl,vintage:'September 2026',publicDate:'2026-09-16',note:'Funcas takes the arithmetic mean of 19 research teams’ forecasts.'},
    {country:'ZAF',year:2027,mean:4.1,name:'Bureau for Economic Research · professional survey',url:southAfricanUrl,vintage:'Third quarter 2026, corrected report',publicDate:'2026-09-16',verifiedFrom:'2026-11-28T03:10:20Z',note:'The Bureau combines expectations from analysts, businesses and trade unions. Its corrected report gives 4.1% for 2027.'},
    {country:'CHE',year:2027,mean:0.7,name:'KOF Swiss Economic Institute · consensus survey',url:swissUrl,vintage:'September 2026',publicDate:'2026-09-25'},
];
type Projection = {estimate:number; selected:IssuedEconomicModel; calls:{structural:number}};
const cells=(row:string)=>Array.from(row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi),m=>
    m[1].replace(/<[^>]+>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/\s+/g,' ').trim());

export function parseCanadianSurvey(html:string,url:string,country:'USA'|'CAN',year:number):Survey|null {
    if(!html.includes('Average of Private Sector Forecasts')||!html.includes('Annual Growth or Average Rate'))return null;
    const date=html.match(/<meta\s+name="dcterms\.modified"[^>]*content="(\d{4}-\d{2}-\d{2})"/i)?.[1];
    const surveyDate=url.match(/\/(\d{4})\/(0[1-9]|1[0-2])\.html$/);
    if(!date||!surveyDate)return null;
    for(const table of html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)){
        const [header,...rows]=Array.from(table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi),m=>cells(m[1]));
        if(!header)continue;
        const column=header.indexOf(country==='CAN'?'CPI Inflation':'US CPI Inflation');
        const matches=rows.filter(row=>row[0]===String(year)&&row.length===header.length);
        if(column<0||matches.length!==1||!/^[-+]?\d+(\.\d+)?$/.test(matches[0][column]))continue;
        const vintage=new Date(surveyDate[1]+'-'+surveyDate[2]+'-01T00:00:00Z').toLocaleDateString('en-GB',{year:'numeric',month:'long',timeZone:'UTC'});
        return {country,year,mean:Number(matches[0][column]),name:canadaName,url,vintage,publicDate:date};
    }
    return null;
}

function available(s:Survey,issuedAt:number) {
    // The publication gives a date without a time. Use it starting the next UTC day.
    const age=issuedAt-Date.parse(s.publicDate+'T00:00:00Z');
    return age>=86_400_000&&age<=maxSurveyAge&&(!s.verifiedFrom||issuedAt>=Date.parse(s.verifiedFrom));
}
async function liveCanadianSurvey(country:'USA'|'CAN',year:number,issuedAt:number,signal:AbortSignal,request:typeof fetch) {
    async function read(url:string){
        const r=await request(url,{signal,redirect:'manual'});
        if(r.status<200||r.status>=300)throw Error('Survey unavailable');
        return boundedText(r,350_000);
    }
    const index=await read(canadaBase+'.html');
    const suffixes=[...new Set(Array.from(index.matchAll(/href="(?:https:\/\/www\.canada\.ca)?\/en\/department-finance\/services\/publications\/private-sector-survey\/(\d{4}\/(?:0[1-9]|1[0-2])\.html)"/gi),m=>m[1]))].sort().reverse();
    const suffix=suffixes.find(s=>Date.parse(s.slice(0,4)+'-'+s.slice(5,7)+'-01T00:00:00Z')<=issuedAt);
    if(!suffix)return null;
    const url=canadaBase+'/'+suffix;
    const survey=parseCanadianSurvey(await read(url),url,country,year);
    return survey&&available(survey,issuedAt)?survey:null;
}
export async function inflationConsensus(country:string,year:number,projection:Projection,issuedAt:number,signal:AbortSignal,request:typeof fetch=fetch):Promise<PublicConsensus> {
    let survey=archive.find(s=>s.country===country&&s.year===year&&available(s,issuedAt));
    if(country==='USA'||country==='CAN'){
        try{
            const live=await liveCanadianSurvey(country,year,issuedAt,AbortSignal.any([signal,AbortSignal.timeout(4_000)]),request);
            if(live&&(!survey||live.publicDate>=survey.publicDate))survey=live;
        }catch{signal.throwIfAborted();}
    }
    if(!survey)return noSurvey('The app has no verified panel average for this country’s full calendar-year change in average consumer prices.');
    return {status:'matched',source:{name:survey.name,url:survey.url,vintage:survey.vintage},period:String(year),
        panelMean:survey.mean,estimate:projection.estimate,differencePoints:projection.estimate-survey.mean,
        ent:{estimate:projection.calls.structural,differencePoints:projection.calls.structural-survey.mean,issuedMethod:projection.selected},
        explanation:(survey.note??'The panel averages professional forecasts for annual consumer price inflation.')+' The ENT model looks for earlier years with similar domestic and global inflation and economic growth, then uses what happened next. The survey reports the panel’s combined judgment. It does not tell us exactly which assumption explains the gap.'};
}
