import { cacheRead, fetchJSON, boundedText, marketQuotes, newsDiscovery } from './feeds';
import { INSTRUMENTS, type Instrument } from '../core/research';
import { ANALYSIS_VERSION, families, reviews, scenarios, sha256, validateCandles, type Analysis, type Candle, type Observation } from '../core/analysis';

async function worldBank(id: string, family: number, label: string, indicator: string, unit: string): Promise<Observation> {
  const url=`https://api.worldbank.org/v2/country/WLD/indicator/${indicator}?format=json&per_page=5&mrnev=3`;
  const base={id,family,label,source:'World Bank',url,role:'context' as const,origin:'worldbank',limitation:'Annual world aggregate; not real-time or an asset-specific causal signal. Publication vintage is not captured.'};
  const c=await cacheRead(`context:${indicator}`,86400000,async()=>{
    const data=await fetchJSON(url);
    if(!Array.isArray(data?.[1]))throw new Error('Invalid indicator');
    const row=data[1].find((r:any)=>typeof r.value==='number'&&Number.isFinite(r.value)&&/^\d{4}$/.test(r.date));
    if(!row)throw new Error('No indicator value');
    return {value:`${row.value.toFixed(3)} ${unit}`,observedAt:String(row.date),fetchedAt:new Date().toISOString()};
  });
  return c?{...base,...c,status:Date.now()-Date.parse(c.fetchedAt)>2*86400000?'stale':'available'}:{...base,value:'Unavailable',observedAt:null,fetchedAt:null,status:'unavailable'};
}
async function fx():Promise<Observation>{
  const url='https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';
  const base={id:'ecb-fx',family:1,label:'EUR / USD reference',source:'European Central Bank',url,role:'context' as const,origin:'ecb',limitation:'Daily reference rate, not a tradable quote. Latest publication may precede weekends and holidays.'};
  const c=await cacheRead('context:ecb',3600000,async()=>{
    const r=await fetch(url,{signal:AbortSignal.timeout(6500)});if(!r.ok)throw new Error('FX unavailable');
    const xml=await boundedText(r), date=xml.match(/time=['"](\d{4}-\d{2}-\d{2})['"]/)?.[1],rate=xml.match(/currency=['"]USD['"]\s+rate=['"]([\d.]+)['"]/)?.[1];
    if(!date||!rate||!Number.isFinite(Number(rate))||Number(rate)<=0)throw new Error('Invalid FX');
    return {value:`${rate} USD per EUR`,observedAt:date,fetchedAt:new Date().toISOString()};
  });
  return c?{...base,...c,status:Date.now()-Date.parse(c.observedAt)>5*86400000?'stale':'available'}:{...base,value:'Unavailable',observedAt:null,fetchedAt:null,status:'unavailable'};
}
async function hazards():Promise<Observation>{
  const url='https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/significant_week.geojson';
  const base={id:'usgs-events',family:3,label:'Significant earthquakes · past week',source:'USGS',url,role:'context' as const,origin:'usgs',limitation:'Hazard context only. No price effect is inferred without verified geographical and supply-chain exposure.'};
  const c=await cacheRead('context:usgs',900000,async()=>{
    const data=await fetchJSON(url);if(!Array.isArray(data.features)||!Number.isFinite(data.metadata?.generated))throw new Error('Invalid hazards');
    return {value:`${data.features.length} events`,observedAt:new Date(data.metadata.generated).toISOString(),fetchedAt:new Date().toISOString()};
  });
  return c?{...base,...c,status:Date.now()-Date.parse(c.observedAt)>3600000?'stale':'available'}:{...base,value:'Unavailable',observedAt:null,fetchedAt:null,status:'unavailable'};
}
async function history(instrument:Instrument){
  const product=INSTRUMENTS[instrument].product;
  if(!product)return null;
  return cacheRead('history:'+instrument,3600000,async()=>{
    const end=Math.floor(Date.now()/86400000)*86400000,start=end-180*86400000;
    const url=`https://api.exchange.coinbase.com/products/${product}/candles?`+new URLSearchParams({granularity:'86400',start:new Date(start).toISOString(),end:new Date(end).toISOString()});
    const data=await fetchJSON(url);if(!Array.isArray(data))throw new Error('Invalid candles');
    const rows:Candle[]=data.filter((r:any)=>Array.isArray(r)&&r.length>=5&&r[0]*1000>=start&&r[0]*1000<end).map((r:any)=>({at:Number(r[0])*1000,close:Number(r[4])}));
    return {rows:validateCandles(rows,Date.now()),url,fetchedAt:new Date().toISOString()};
  });
}

export async function analyze(instrument: Instrument, days: number, scenarioCount: number):Promise<Analysis>{
  if(!Object.hasOwn(INSTRUMENTS,instrument)||![12,28,84].includes(days)||!Number.isInteger(scenarioCount)||scenarioCount<4||scenarioCount>8)throw new Error('Invalid analysis input');
  const startedAt=new Date().toISOString();
  const [quoteList,hist,news,...context]=await Promise.all([
    marketQuotes(),history(instrument),newsDiscovery(instrument),fx(),
    worldBank('world-inflation',1,'World consumer inflation','FP.CPI.TOTL.ZG','% annual'),
    worldBank('world-consumption',4,'World household consumption per capita growth','NE.CON.PRVT.PC.KD.ZG','% annual'),
    worldBank('world-internet',5,'World internet use','IT.NET.USER.ZS','% of population'),hazards(),
  ]);
  const q=quoteList.find(x=>x.instrument===instrument),spot=q?.status==='live'?q.price:null;
  const observations:Observation[]=[...context as Observation[]];
  if(q)observations.unshift({id:'reference-price',family:0,label:INSTRUMENTS[instrument].name+' / USD',source:q.source,url:q.sourceUrl,value:q.price===null?'Unavailable':String(q.price)+' USD',observedAt:q.observedAt,fetchedAt:q.fetchedAt,status:q.status==='live'?'available':q.status,role:'measurement',origin:'coinbase',limitation:'Single exchange observation; independent corroboration and production data rights still required.'});
  const lastPrice=hist?.rows.at(-1);
  if(hist&&lastPrice)observations.push({id:'price-history',family:0,label:'Completed daily prices',source:'Coinbase Exchange',url:hist.url,value:`${hist.rows.length} daily observations`,observedAt:new Date(lastPrice.at).toISOString(),fetchedAt:hist.fetchedAt,status:Date.now()-Date.parse(hist.fetchedAt)>7200000?'stale':'available',role:'measurement',origin:'coinbase',limitation:'Same source as the reference price. Not a second independent origin. Candle time is bucket start.'});
  const unique=new Set<string>();
  for(const article of news.articles||[]){
    // Exact URL deduplication is not a claim of semantic or publisher independence.
    if(unique.has(article.url))continue;unique.add(article.url);
    observations.push({id:'news-'+unique.size,family:3,label:article.title,source:article.domain||'GDELT discovery',url:article.url,value:'Unverified report',observedAt:article.seenAt||null,fetchedAt:news.fetchedAt,status:news.status==='stale'?'stale':'available',role:'discovery',origin:article.domain||'unknown',limitation:'First-seen timestamp, not necessarily publication time. Title only; claim extraction, political-bias review, corroboration and syndication checks are not completed.'});
  }
  if(!unique.size)observations.push({id:'news-missing',family:3,label:'Instrument news discovery',source:'GDELT',url:'https://www.gdeltproject.org/',value:'Unavailable',observedAt:null,fetchedAt:news.fetchedAt,status:'unavailable',role:'discovery',origin:'gdelt',limitation:news.reason||'No reports returned; absence of reports does not prove absence of events.'});
  let historyIssue:string|null=null,runs:Analysis['scenarios']=[];
  const seed=Number.parseInt((await sha256({instrument,days,rows:hist?.rows||[]})).slice(0,8),16);
  try {if(!hist)throw new Error('Complete daily history is unavailable for this target.');if(spot==null)throw new Error('A fresh positive reference price is required.');runs=scenarios(hist.rows,spot,days,scenarioCount,seed,Date.now());}
  catch(e){historyIssue=(e as Error).message;}
  const content={version:ANALYSIS_VERSION,instrument,days,startedAt,completedAt:new Date().toISOString(),
    target:`${INSTRUMENTS[instrument].name} · ${INSTRUMENTS[instrument].symbol} · research only`,
    outcomeWindow:'Proposed: nearest eligible quote within ±15 minutes of fixed maturity, using a predeclared source and tie-break. No live settlement contract exists.',
    observations,families:families(observations),reviews:reviews(observations,runs,historyIssue),scenarios:runs,pathsPerScenario:2048,scenarioCount,candles:hist?.rows||[],seed,spot:spot??null,spotAt:q?.observedAt||null,historyIssue,
    ent:{tau:null,threshold:null,reason:'Financial S, D, ε and τc are not empirically calibrated. No proxy values or probabilities are invented.'},
    release:{status:'withheld' as const,probability:null,reason:'Research scenarios are not a calibrated ENT forecast. Your token remains available.'},
  };
  return {...content,receipt:{hash:await sha256(content),network:'off-chain',previousHash:null}};
}
