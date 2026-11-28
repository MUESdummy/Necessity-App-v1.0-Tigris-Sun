// Render the same controls served to visitors. Test the native links/forms in
// the HTML, including the wallet-only branch that previously disabled consent.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const root=fileURLToPath(new URL('../',import.meta.url));
const hooks=registerHooks({
    resolve(specifier,ctx,next){
        let path;
        if(specifier.startsWith('@/'))path=resolve(root,specifier.slice(2));
        else if(specifier.startsWith('.')&&ctx.parentURL?.startsWith(pathToFileURL(root).href)&&!ctx.parentURL.includes('/node_modules/'))path=resolve(dirname(fileURLToPath(ctx.parentURL)),specifier);
        if(path){
            const file=[path,path+'.ts',path+'.tsx'].find(p=>/\.tsx?$/.test(p)&&existsSync(p));
            if(file)return {url:pathToFileURL(file).href,shortCircuit:true};
        }
        return next(specifier,ctx);
    },
    load(url,ctx,next){
        if(url.endsWith('.module.css'))return {format:'module',source:'export default {};',shortCircuit:true};
        if(!url.startsWith('file:')||!url.match(/\.tsx?$/))return next(url,ctx);
        const file=fileURLToPath(url);
        const source=ts.transpileModule(readFileSync(file,'utf8'),{fileName:file,compilerOptions:{
            module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,
        }}).outputText;
        return {format:'module',source,shortCircuit:true};
    },
});
after(()=>hooks.deregister());

const {MarketInterests,BranchPicker,interestSelection}=await import('../app/ui/market-interests.tsx');
const {default:SignIn}=await import('../app/sign-in/page.tsx');
const {QuoteReview,CopperJobCard,CopperEvidence,ReceiptStatus,CopperTerms,WalletOverview}=await import('../app/ui/copper-wallet.tsx');
const {Method}=await import('../app/ui/method.tsx');
const {ENT_BUNDLE}=await import('../lib/core/ent-bundle.ts');
const {marketLenses}=await import('../lib/core/market-sources.ts');
const render=(Component,props)=>renderToStaticMarkup(createElement(Component,props));
const quote={id:'test-quote',instrument:'SPY',eligible:true,cases:20,jointHits:14,jointCoverage:70,toleranceCoverage:75,rangeCoverage:80,referenceAt:Date.now(),maturesAt:Date.now()+18*86400000,expiresAt:Date.now()+60000};
const wallet={available:1,mailReady:false};

test('every field opens a genuine destination before client hydration',()=>{
    const html=render(MarketInterests,{onSelect(){}});
    for(const key of ['markets','events'])assert.ok(html.includes('href="/?field='+key+'"'));
    assert.equal((html.match(/class="interest-choice"/g)||[]).length,2);
    assert.doesNotMatch(html,/watch|geophys/i);
});
test('branches are confined to their category and old field links resolve to the new path',()=>{
    const markets=render(BranchPicker,{field:'markets',branch:'',onChange(){}});
    const events=render(BranchPicker,{field:'events',branch:'',onChange(){}});
    assert.match(markets,/Commodities/);
    assert.doesNotMatch(markets,/Geopolitics|regulations/);
    assert.match(events,/Geopolitics/);
    assert.doesNotMatch(events,/Commodities|crypto/);
    assert.deepEqual(interestSelection('equities',''),{field:'markets',branch:'equities'});
    assert.deepEqual(interestSelection('etfs',''),{field:'markets',branch:'etfs'});
    assert.deepEqual(interestSelection('societal','social'),{field:'',branch:''});
    for(const name of ['Weather','Sun and sky','Cost of living','Earthquakes','Geopolitics and trade'])assert.ok(events.includes(name));
    assert.deepEqual(interestSelection('events','crypto'),{field:'events',branch:''});
    assert.deepEqual(interestSelection('markets','crypto'),{field:'markets',branch:'crypto'});
    assert.deepEqual(interestSelection('toString',''),{field:'',branch:''});
});
test('the financial method lists the selected market inputs and links to the pinned ENT source inventory',()=>{
    for(const [field,market] of [['equities','MSFT'],['crypto','ETH']]){
        const html=render(Method,{field:'markets',branch:field,market});
        assert.ok(html.includes('checks '+marketLenses(market).length+' external measurements'));
        assert.equal(html.includes('Coin Metrics Community (ETH)'),market==='ETH');
        assert.ok(html.includes(ENT_BUNDLE.repository+'/tree/'+ENT_BUNDLE.revision));
        assert.ok(html.includes('href="'+ENT_BUNDLE.manifestPath+'"'));
    }
});
test('the event methods describe the catalog and validation for the chosen field',()=>{
    for(const [field,source] of [['politics','Federal Register'],['geophysics','USGS']]){
        const html=render(Method,{field:'events',branch:field});
        assert.ok(html.includes(source));
        assert.match(html,/counts|proposals/);
        assert.doesNotMatch(html,/The four checks before a price forecast/);
    }
});
test('registration and wallet terms explain the one-time grant and independent preview',()=>{
    const signup=render(SignIn,{});
    assert.match(signup,/two copper tokens/i);
    assert.match(signup,/same email/i);
    assert.match(signup,/type="email"/);
    const terms=render(CopperTerms,{});
    assert.match(terms,/two copper tokens/i);
    assert.match(terms,/free preview uses no copper/i);
    assert.match(terms,/if the research cannot issue a qualifying forecast/i);
});
test('wallet totals include released research even when the recent receipt list is empty',()=>{
    const html=render(WalletOverview,{wallet:{granted:2,available:1,held:0,consumed:1,returned:5,returnedBeforeIssue:4,jobs:[],forecasts:[]}});
    assert.match(html,/<dt>Available<\/dt><dd>1<\/dd>/);
    assert.match(html,/<dt>Reserved<\/dt><dd>0<\/dd>/);
    assert.match(html,/<dt>Used<\/dt><dd>1<\/dd>/);
    assert.match(html,/one-time grant of 2 copper tokens/);
    assert.match(html,/5 returns so far\.<\/strong> 4 before a forecast was issued and 1 after the market closed/);
    assert.match(html,/at least 10 minutes/i);
    assert.match(html,/free preview uses no copper/i);
});
test('a qualifying quote can be agreed to even if email delivery is unavailable',()=>{
    const html=render(QuoteReview,{quote,wallet,busy:false,onConfirm(){},onReset(){}});
    const consent=html.match(/<input[^>]*id="copper-agreement"[^>]*>/)?.[0];
    assert.match(consent,/type="checkbox"/);
    assert.match(consent,/required/);
    assert.doesNotMatch(consent,/disabled|checked/);
    assert.match(html,/type="radio"[^>]*value="wallet"/);
    assert.doesNotMatch(html,/type="radio"[^>]*value="email"/);
    assert.match(html,/12 trading sessions/);
});
test('email is offered only on a configured wallet and does not start selected',()=>{
    const html=render(QuoteReview,{quote,wallet:{...wallet,mailReady:true,email:'qa@example.org'},busy:false,onConfirm(){},onReset(){}});
    const email=html.match(/<input[^>]*value="email"[^>]*>/)?.[0];
    assert.ok(email);
    assert.doesNotMatch(email,/checked/);
});
test('stale or under-threshold quotes have no consent or commitment control',()=>{
    for(const patch of [{eligible:false},{jointHits:undefined},{expiresAt:Date.now()-60000}]){
        const html=render(QuoteReview,{quote:{...quote,...patch},wallet,busy:false,onConfirm(){},onReset(){}});
        assert.doesNotMatch(html,/id="copper-agreement"|Confirm and lock one copper/);
    }
});

test('copper explains the time commitment and return rule before consent',()=>{
    const html=render(QuoteReview,{quote,wallet,busy:false,onConfirm(){},onReset(){}});
    assert.match(html,/<strong>[^<]*at least 10 minutes/i);
    assert.match(html,/14 of 20 past closes met both conditions at once/);
    assert.match(html,/published price range/);
    assert.match(html,/Previous predictions/);
});
test('pending research reports measured work and never renders its price',()=>{
    const job={id:'test',instrument:'SPY',startedAt:Date.now(),maturesAt:quote.maturesAt,
        minimumResearchMs:600000,activeResearchMs:73000,completedChecks:2,status:'researching',delivery:'wallet'};
    const html=render(CopperJobCard,{job});
    assert.match(html,/1 min 13 sec/);
    assert.match(html,/Research in progress/);
    assert.match(html,/Previous predictions/);
    assert.doesNotMatch(html,/Forecast ready|Forecast estimate|notification sent/);
    const released=render(CopperJobCard,{job:{...job,status:'released',reason:'The data check could not be completed.'}});
    assert.match(released,/Copper returned/);
    assert.ok(released.includes('The data check could not be completed.'));
    assert.doesNotMatch(released,/Research in progress/);
});
test('the issued copper receipt shows actual research work and its price sensitivity',()=>{
    const groups=[{family:null,runs:2,lowCenter:103,highCenter:105,lowHits:14,highHits:16,lowToleranceHits:15,lowJointHits:14,cases:20},
        {family:'dollar',runs:2,lowCenter:101,highCenter:106,lowHits:13,highHits:15,lowToleranceHits:12,cases:20}];
    const forecast={instrument:'SPY',estimate:104,backtest:{ent:{count:20,rangeHits:15,toleranceHits:14}},
        copperResearch:{startedAt:1,completedAt:630001,evidenceAt:2,activeResearchMs:612000,completedChecks:4,jointHits:14,groups}};
    const html=render(CopperEvidence,{forecast});
    for(const fragment of ['10 min 12 sec','4 checks','$104.00','$101.00 to $106.00','Neutralizing dollar','13–15 of 20','14 of 20 earlier closes met both copper conditions at once','14 of 20 passed both conditions together in every replay','lowest 12% score was 15 of 20'])assert.ok(html.includes(fragment),fragment);
    assert.equal(render(CopperEvidence,{forecast:{...forecast,copperResearch:undefined}}),'');
});
test('settlement shows the issued rule and keeps older wallet contracts accurate',()=>{
    const item={id:'test',instrument:'SPY',forecast:{maturesAt:quote.maturesAt},status:'refunded',
        settledAt:Date.now(),observed:110,sourceUrl:null,emailStatus:'wallet_only',readyEmailStatus:'wallet_only',
        usesResearchTerms:true,settlementReason:'outside_range'};
    const html=render(ReceiptStatus,{item});
    assert.match(html,/outside the published price range/);
    assert.doesNotMatch(html,/missed ±12%/);
    const old=render(ReceiptStatus,{item:{...item,usesResearchTerms:false,settlementReason:null}});
    assert.match(old,/±12%/);
    assert.doesNotMatch(old,/outside the published price range/);
});

test('each collectible picker has a separate text label linked to its select',()=>{
    const filename=resolve(root,'app/ui/collectibles-desk.tsx');
    const source=ts.createSourceFile(filename,readFileSync(filename,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
    const labels=new Set(),selects=new Set();
    function visit(node){
        if(ts.isJsxElement(node)){
            const opening=node.openingElement;
            const tag=opening.tagName.getText(source);
            if(tag==='label'||tag==='select'){
                const attribute=opening.attributes.properties.find(prop=>ts.isJsxAttribute(prop)&&prop.name.getText(source)===(tag==='label'?'htmlFor':'id'));
                const value=attribute?.initializer;
                if(value&&ts.isStringLiteral(value)&&value.text.startsWith('collectible-')){
                    if(tag==='label') {
                        assert.ok(node.children.every(child=>ts.isJsxText(child)||ts.isJsxExpression(child)),value.text+' label includes a nested control');
                        labels.add(value.text);
                    }else selects.add(value.text);
                }
            }
        }
        ts.forEachChild(node,visit);
    }
    visit(source);
    const fields=new Set(['collectible-category','collectible-brand','collectible-item']);
    assert.deepEqual(labels,fields);
    assert.deepEqual(selects,fields);
});

test('commodity receipts show their own period, price range and coverage for new and frozen forecasts',async()=>{
    const {CommodityOutcome}=await import('../app/ui/commodity-desk.tsx');
    const {precisionForecast}=await import('../lib/core/commodity-precision.ts');
    const {forecastCommodity}=await import('../lib/core/commodity-model.ts');
    const archive=JSON.parse(readFileSync(resolve(root,'public/validation/commodity-pink-sheet-2026-10.json'),'utf8'));
    const now=Date.UTC(2026,10,28);
    const source={sourceUrl:'https://www.worldbank.org/en/research/commodity-markets',downloadUrl:archive.downloadUrl,retrievedAt:'2026-11-27T00:00:00Z'};
    const original={...source,...forecastCommodity(archive.rows,'gold',now)};
    const old=render(CommodityOutcome,{result:original});
    assert.match(old,/1–31 December 2026/);
    assert.match(old,/\$3,801\.41 to \$4,585\.02/);
    assert.match(old,/24 times and missed 12 times/);
    assert.doesNotMatch(old,/Compare with the original price forecast/);
    const precision=precisionForecast(archive.rows,'gold',now);
    const current=render(CommodityOutcome,{result:{...original,precision}});
    const {publishedCommodityForecast}=await import('../lib/core/commodity-receipt.ts');
    const publishedForecast=publishedCommodityForecast(original,precision);
    const v2=render(CommodityOutcome,{result:{...original,precision,publishedForecast}});
    assert.equal(v2,current);
    // For new receipts, rendering reads the exact public summary used by the download.
    const distinctPublished={...publishedForecast,lower:3001,upper:3201,estimate:3101};
    const distinct=render(CommodityOutcome,{result:{...original,precision,publishedForecast:distinctPublished}});
    assert.match(distinct.slice(0,distinct.indexOf('Research proof of concept')),/\$3,001 to \$3,201/);
    const price=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:0,maximumFractionDigits:2});
    const headline=current.slice(0,current.indexOf('Research proof of concept'));
    assert.ok(headline.includes(price.format(precision.lower)+' to '+price.format(precision.upper)));
    assert.ok(headline.includes(precision.confidenceLow+'% to '+precision.confidenceHigh+'%'));
    assert.ok(headline.includes(precision.hits+' times and missed '+(precision.count-precision.hits)+' times'));
    assert.match(current,/Compare with the original price forecast/);
    assert.match(current,/investment decisions or betting/);
    assert.equal(current.indexOf('Compare with the original price forecast')>current.indexOf('Research proof of concept'),true);
    assert.match(current,/per troy ounce/);
    assert.ok(current.includes('What entered the ENT calculation?'));
    assert.ok(current.includes(precision.entDynamics.tau.toFixed(3)));
    assert.ok(current.includes(precision.entDynamics.threshold.toFixed(3)));
    assert.ok(current.includes('threshold '+precision.entDynamics.crossingsLast12+' '));
    assert.ok(current.includes('ENT%20Practical%20Application.%20.pdf'));
    assert.ok(current.includes('at or above its threshold'));
    const earlierPrecision={...precision};
    delete earlierPrecision.entDynamics;
    delete earlierPrecision.noStructureEstimate;
    const earlier=render(CommodityOutcome,{result:{...original,precision:earlierPrecision}});
    assert.ok(earlier.includes(price.format(precision.lower)+' to '+price.format(precision.upper)));
    assert.doesNotMatch(earlier,/What entered the ENT calculation|at or above its threshold|undefined|NaN/);
    assert.doesNotMatch(current,/invalid date|undefined|NaN|gave equal weight to.*GLD/i);
});

test('a narrow scenario that missed more than it hit explains that outcome upfront',async()=>{
    const {PriceOutlook}=await import('../app/ui/price-outlook.tsx');
    const html=render(PriceOutlook,{period:'January 2027',range:'$50 to $55',reading:'Estimate',coverage:{low:8,high:26,hits:12,count:76}});
    assert.match(html,/outside the range was more common/);
    assert.match(html,/12 times and missed 64 times/);
    const untested=render(PriceOutlook,{period:'January 2027',range:'$50 to $55',reading:'Untested range'});
    assert.doesNotMatch(untested,/markets|%|similar market conditions/);
});

test('older statistical receipts distinguish their simulation coverage from tested closing prices',async()=>{
    const {TrialResult}=await import('../app/ui/trial-result.tsx');
    const source={instrument:'ETH',estimate:3200,lower:2900,upper:3500,referencePrice:3300,
        issuedAt:Date.UTC(2026,10,28),maturesAt:Date.UTC(2026,11,10),
        backtest:{modelErrorPercent:4,baselineErrorPercent:5,toleranceHits:5,intervalHits:6,cases:Array(7).fill({})}};
    const archived=render(TrialResult,{forecast:source,onMethod(){}});
    assert.match(archived,/95% of its simulated outcomes/);
    assert.match(archived,/6 times and missed 1 time/);
    const missing=render(TrialResult,{forecast:{...source,backtest:{...source.backtest,intervalHits:undefined}},onMethod(){}});
    assert.match(missing,/no range hit count/);
    assert.doesNotMatch(missing,/6 times|How reliable is this range/);
});

test('the method for a saved price-only trial describes its original inputs and replay',()=>{
    const trial={id:'sample',model:'price-block-bootstrap-v1',instrument:'ETH',days:12,paths:2048,trainingDays:90,
        source:'Coinbase Exchange',historyUrl:'https://api.exchange.coinbase.com/products/ETH-USD/candles',
        backtest:{cases:Array(7).fill({}),intervalHits:6}};
    const html=render(Method,{forecast:trial,field:'markets',branch:'crypto',market:'ETH'});
    assert.match(html,/2,048 simulated paths/);
    assert.match(html,/90 daily closing prices/);
    assert.ok(html.includes(trial.historyUrl));
    assert.doesNotMatch(html,/The ENT calculation and historical tests|checks .* external measurements/);
});

test('all forecast desks can distinguish a host error page from an application response',async()=>{
    const {readForecastResponse}=await import('../app/ui/forecast-response.ts');
    const fallback='The forecast service is temporarily unavailable.';
    for(const status of [200,502]){
        await assert.rejects(readForecastResponse(new Response('<html>Unavailable</html>',{status}),fallback),e=>e.message===fallback);
    }
    for(const body of ['null','[]']){
        await assert.rejects(readForecastResponse(new Response(body),fallback),e=>e.message===fallback);
    }
    await assert.rejects(readForecastResponse(Response.json({error:'Your demo has already been used.'},{status:409}),fallback),/Your demo has already been used/);
    assert.deepEqual(await readForecastResponse(Response.json({estimate:0}),fallback),{estimate:0});
});
