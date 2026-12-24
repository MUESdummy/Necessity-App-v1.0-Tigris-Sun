// Render the same controls served to visitors. Test the native links/forms in
// the HTML, including the wallet-only branch that previously disabled consent.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { runInNewContext } from 'node:vm';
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
            if(path.endsWith('.json')&&existsSync(path))return {url:pathToFileURL(path).href,importAttributes:{type:'json'},shortCircuit:true};
            const file=[path,path+'.ts',path+'.tsx'].find(p=>/\.tsx?$/.test(p)&&existsSync(p));
            if(file)return {url:pathToFileURL(file).href,shortCircuit:true};
        }
        return next(specifier,ctx);
    },
    load(url,ctx,next){
        if(url.endsWith('.module.css')||url.endsWith('/app/globals.css'))return {format:'module',source:'export default {};',shortCircuit:true};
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
const {QuoteReview,CopperReserved,CopperJobCard,CopperEvidence,ReceiptStatus,CopperTerms,WalletOverview}=await import('../app/ui/copper-wallet.tsx');
const {GuestCompletion}=await import('../app/ui/preview-access.tsx');
const {Method}=await import('../app/ui/method.tsx');
const {ENT_BUNDLE}=await import('../lib/core/ent-bundle.ts');
const {marketLenses}=await import('../lib/core/market-sources.ts');
const render=(Component,props)=>renderToStaticMarkup(createElement(Component,props));
function reading(html) {
    const start=html.indexOf('In plain language'),end=html.indexOf('</section>',start);
    assert.ok(start>=0&&end>start);
    const after=html.slice(end);
    assert.match(html.slice(start,end),/<small>A black swan is a rare, unexpected event with a large impact\./);
    assert.equal(html.split('Research proof of concept. Do not use this forecast for investment decisions or betting.').length-1,1,'Every result carries one research-use notice');
    assert.doesNotMatch(html.slice(0,start),/How was this calculated|Why this result|How often did earlier ranges|Economic and newspaper context/);
    assert.doesNotMatch(after,/In plain language/);
    return html.slice(start,end);
}
const {copperConfidence}=await import('../lib/core/copper-confidence.ts');
const quote={...copperConfidence(18,20,{count:200,jointHits:180}),days:15,id:'test-quote',instrument:'SPY',eligible:true,cases:20,jointHits:18,jointCoverage:90,toleranceCoverage:90,rangeCoverage:90,referenceAt:Date.now(),maturesAt:Date.now()+18*86400000,expiresAt:Date.now()+60000};
const wallet={available:1,mailReady:false};

test('every field opens a genuine destination before client hydration',()=>{
    const html=render(MarketInterests,{onSelect(){}});
    for(const key of ['markets','events'])assert.ok(html.includes('href="/?field='+key+'"'));
    assert.equal((html.match(/class="interest-choice"/g)||[]).length,2);
    assert.doesNotMatch(html,/watch|geophys/i);
    assert.match(html,/<aside class="planned-fields".*?More research fields are coming.*?<a href="https:\/\/github.com\/MUESdummy\/Necessity-App-v1.0-Tigris-Sun">GitHub repository<\/a>/);
});
test('the shared logo links to the home route before hydration',async()=>{
    const {Brand}=await import('../app/ui/brand.tsx');
    for(const html of [render(Brand,{}),render(SignIn,{})]){
        assert.match(html,/<a class="brand" href="\/">/);
        assert.match(html,/<span>necessity<span class="brand-period">\.<\/span><span class="sr-only"> home<\/span><\/span>/);
    }
});
test('the home footer identifies the early beta and release name',async()=>{
    const {default:Workspace}=await import('../app/workspace.tsx');
    const html=render(Workspace,{});
    const footer=html.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/)?.[1];
    assert.ok(footer,'home footer is present before hydration');
    assert.match(footer.replace(/<[^>]*>/g,''),/^Necessity • Early Beta \(Tigris Sun\)\./);
});
test('appearance starts dark and honors saved choices before hydration',async()=>{
    const {default:Layout}=await import('../app/layout.tsx');
    const html=render(Layout,{children:'App'});
    assert.match(html,/<html[^>]*class="dark"/);
    const script=html.match(/<head>[\s\S]*?<script>([\s\S]*?)<\/script>/)?.[1];
    assert.ok(script);
    for(const [saved,deviceDark,expected] of [[null,false,true],['invalid',false,true],['dark',false,true],['light',true,false],['system',false,false],['system',true,true]]){
        let dark=true,change;
        const device={matches:deviceDark,addEventListener:(_,listener)=>{change=listener;}};
        const root={dataset:{},classList:{toggle:(_,value)=>{dark=value;}}};
        runInNewContext(script,{document:{documentElement:root},localStorage:{getItem:()=>saved},matchMedia:()=>device});
        assert.equal(dark,expected);
        device.matches=!deviceDark;change();
        assert.equal(dark,saved==='system'?!deviceDark:expected);
    }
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
    for(const name of ['Weather','Astronomy','Cost of living','Earthquakes','Geopolitics and trade'])assert.ok(events.includes(name));
    assert.deepEqual(interestSelection('sky',''),{field:'events',branch:'sky'});
    assert.deepEqual(interestSelection('events','crypto'),{field:'events',branch:''});
    assert.deepEqual(interestSelection('markets','crypto'),{field:'markets',branch:'crypto'});
    assert.deepEqual(interestSelection('toString',''),{field:'',branch:''});
});
test('server-rendered forecast controls wait for their event handlers before accepting a selection',async()=>{
    const {default:Workspace}=await import('../app/workspace.tsx');
    const html=render(Workspace,{initialField:'events',initialBranch:'economic'});
    assert.match(html,/<fieldset[^>]*class="workspace-controls"[^>]*aria-busy="true"[^>]*disabled/);
    assert.match(html,/Opening forecast controls/);
});
test('market selectors include every trial-supported instrument before any ranking request',async()=>{
    const {default:Workspace}=await import('../app/workspace.tsx');
    const {ETF_LISTINGS,LISTED_MARKETS,VERIFIED_MARKETS}=await import('../lib/core/forecast-markets.ts');
    const expected={crypto:[...VERIFIED_MARKETS],etfs:Object.keys(ETF_LISTINGS),equities:Object.keys(LISTED_MARKETS).filter(s=>!Object.hasOwn(ETF_LISTINGS,s))};
    for(const [branch,symbols] of Object.entries(expected)){
        const html=render(Workspace,{initialField:'markets',initialBranch:branch});
        const select=html.match(/<select\b[^>]*id="market-selector"[^>]*>([\s\S]*?)<\/select>/)?.[0];
        assert.ok(select);
        assert.doesNotMatch(select,/disabled/);
        const choices=[...select.matchAll(/<option value="([^"]+)"/g)].map(match=>match[1]);
        assert.deepEqual(choices.sort(),symbols.sort());
        if(branch==='crypto'){
            const {publishedTurnover}=await import('../lib/core/option-accuracy.ts');
            for(const symbol of symbols){
                const record=publishedTurnover(symbol);
                if(!record)continue;
                const label=select.match(new RegExp('<option value="'+symbol+'">([^<]+)</option>'))?.[1];
                assert.ok(label?.includes((record.meetsMinimum?'Met turnover minimum':'Below turnover minimum')+' on '+record.checkedOn),symbol);
            }
        }
    }
});
test('a fresh passing copper screen appears in the first render of the stock selector',async t=>{
    const {default:Workspace}=await import('../app/workspace.tsx');
    const publication=await import('../public/validation/market-accuracy-2026-12-02.json',{with:{type:'json'}});
    const now=Date.parse(publication.default.replay.lastRetrievedAt)+60000;
    t.mock.method(Date,'now',()=>now);
    const {catalogCopperScreens}=await import('../lib/server/market-monitoring.ts');
    const html=render(Workspace,{initialField:'markets',initialBranch:'equities',initialScreens:catalogCopperScreens(null,now)});
    assert.match(html,/<optgroup label="Passed the latest copper check"><option value="AAPL">[^<]*Passed copper check/);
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
    assert.match(signup,/two regular copper tokens and one free demo trial copper/i);
    assert.match(signup,/same email/i);
    assert.match(signup,/type="email"/);
    const terms=render(CopperTerms,{});
    assert.match(terms,/two regular copper tokens and one free demo trial copper/i);
    assert.doesNotMatch(terms,/free preview/i);
    assert.match(terms,/ends without a forecast, the reserved token becomes available again/i);
    assert.match(terms,/trial is used even if the final score is below 70%/i);
});
test('wallet totals include released research even when the recent receipt list is empty',()=>{
    const html=render(WalletOverview,{wallet:{granted:2,available:1,held:0,consumed:1,returned:5,returnedBeforeIssue:4,jobs:[],forecasts:[]}});
    assert.match(html,/<dt>Available<\/dt><dd>1<\/dd>/);
    assert.match(html,/<dt>Reserved<\/dt><dd>0<\/dd>/);
    assert.match(html,/<dt>Used<\/dt><dd>1<\/dd>/);
    assert.match(html,/receives 2 regular copper tokens once/);
    assert.match(html,/<dt>Silver<\/dt><dd>Research requiring more than 30 days<\/dd>/);
    assert.match(html,/<dt>Gold<\/dt><dd>48-day forecast<\/dd>/);
    assert.match(html,/once the measures prove useful and token purchases open/);
    assert.match(html,/Each forecast window needs its own accuracy test/);
    assert.match(html,/5 returns so far\.<\/strong> 4 before a forecast was issued and 1 after the market closed/);
    assert.match(html,/at least 10 minutes/i);
    assert.doesNotMatch(html,/free preview/i);
});

test('the research trial is displayed separately from regular copper in every wallet state',()=>{
    for(const [key,label] of [['available','1 trial copper available'],['held','1 trial copper reserved'],['used','Trial copper used']]){
        const trialCopper={granted:1,available:0,held:0,used:0,[key]:1};
        const wallet={granted:2,available:2,held:0,consumed:0,returned:0,returnedBeforeIssue:0,trialCopper};
        const html=render(WalletOverview,{wallet,onExplore(){}});
        assert.match(html,/Free demo trial copper/);
        assert.ok(html.includes(label),label);
        assert.equal(html.includes('Choose a market for trial copper'),key==='available');
        assert.match(html,/<dt>Available<\/dt><dd>2<\/dd>/);
    }
});
function renderReview(overrides={}){
    return render(QuoteReview,{quote,instrument:'SPY',wallet,busy:false,onConfirm(){},onReset(){},onCheck(){},onChooseMarket(){},...overrides});
}
function confirmButton(html){
    return [...html.matchAll(/<button\b[^>]*>Confirm reservation<\/button>/g)][0]?.[0];
}
test('paid review opens on a single explicit decision with price window, timezone and settlement terms',()=>{
    const html=renderReview();
    assert.match(html,/<dialog[^>]*aria-labelledby="copper-dialog-title"/);
    assert.match(html,/>Back<\/button>/);
    assert.doesNotMatch(confirmButton(html),/ disabled=""/);
    const text=html.replace(/<[^>]+>/g,'');
    for(const information of ['15 trading sessions','Forecast starts at the reference close','Target close','UTC','1 regular copper','from 1 to 0','at least 10 minutes','cannot undo','70% or higher uses','Below 70%, it returns','close is unavailable','18 of 20 separate, nonoverlapping windows','200 dated forecasts','Historical confidence score'])assert.ok(text.includes(information),information);
    assert.doesNotMatch(html,/type="radio"|type="checkbox"/);
    assert.match(renderReview({quote:{...quote,instrument:'ETH'}}),/15 calendar days/);
});
test('a pending, stale, incomplete or failing market check and an empty wallet cannot be confirmed',()=>{
    for(const patch of [{quote:null},{quote:{...quote,eligible:false}},{quote:{...quote,jointHits:undefined}},{quote:{...quote,jointHits:13}},{quote:{...quote,cases:0,jointHits:0}},{quote:{...quote,expiresAt:Date.now()-1000}},{wallet:{...wallet,available:0}}]){
        assert.equal(confirmButton(renderReview(patch)),undefined);
    }
    assert.match(renderReview({quote:null}),/Checking this market/);
    assert.match(renderReview({wallet:{...wallet,available:0}}),/no copper available/);
    const declined=renderReview({screens:{BTC:{state:'passed',checkedAt:Date.now(),validUntil:Date.now()+60_000},QNT:{state:'below',checkedAt:Date.now(),validUntil:Date.now()+60_000}},
        quote:{...quote,...copperConfidence(13,21,{count:200,jointHits:130}),instrument:'ETH',eligible:false,cases:21,jointHits:13}});
    assert.match(declined,/13 of 21 separate, nonoverlapping windows/);
    assert.match(declined,/Choose another market/);
    assert.match(declined,/>Check BTC</);
    assert.match(declined,/above 70%/);
    assert.doesNotMatch(declined,/>Check QNT</);
    assert.doesNotMatch(renderReview({quote:{...quote,instrument:'ETH',eligible:false,cases:21,jointHits:14}}),/>Check BTC</);
    assert.match(renderReview({quote:null,error:'The market check timed out.'}),/Retry market check/);
});
test('a trial can be reviewed independently of the regular wallet and explains the issued outcome',()=>{
    const trial=renderReview({funding:'trial',quote:{...quote,funding:'trial'},wallet:{...wallet,available:0,trialCopper:{granted:1,available:1,held:0,used:0}}});
    assert.ok(confirmButton(trial));
    assert.match(trial,/Reserve 1 demo trial copper/);
    assert.match(trial,/trial stays reserved until the close is verified.*used even if the score is below 70%/);
});
test('email remains opt-in when available',()=>{
    const html=renderReview({wallet:{...wallet,mailReady:true}});
    assert.match(html,/<input[^>]*checked=""[^>]*value="wallet"/);
    const email=html.match(/<input[^>]*value="email"[^>]*>/)?.[0];
    assert.ok(email);
    assert.doesNotMatch(email,/checked/);
});
test('the transaction receipt uses the updated wallet balance and actual job state',()=>{
    const item={id:'job',instrument:'ETH',status:'researching',startedAt:quote.referenceAt,maturesAt:quote.maturesAt};
    const receipt=(status,available)=>render(CopperReserved,{item:{...item,status},wallet:{...wallet,available},onDone(){}}).replace(/<[^>]+>/g,'');
    assert.match(receipt('researching',0),/1 copper reserved for this prediction · 0 available/);
    assert.match(receipt('researching',1),/Research started.*Target close.*Previous predictions/);
    assert.match(receipt('released',2),/1 copper returned · 2 available/);
});

test('the quote and reserved receipt distinguish the closing session from when copper can settle',()=>{
    const cutoff=Date.UTC(2026,11,16);
    const review=renderReview({quote:{...quote,maturesAt:cutoff}});
    const receipt=render(CopperReserved,{item:{id:'job',instrument:'SPY',status:'researching',startedAt:quote.referenceAt,maturesAt:cutoff},wallet,onDone(){}});
    for(const html of [review,receipt]){
        assert.match(html,/<strong><time dateTime="2026-12-16T00:00:00.000Z">[^<]*Wednesday, 16 December 2026[^<]*03:00[^<]*Mecca \(UTC\+03:00\)<\/time><\/strong>/);
        const plain=html.replace(/<[^>]+>/g,'');
        assert.match(plain,/trading session on Tuesday, 15 December 2026/);
        assert.match(plain,/source publishes the closing price/);
        assert.match(plain,/cannot issue a forecast, your copper returns early/);
        assert.match(plain,/70% or higher uses the copper.*Below 70%, it returns/);
        assert.match(plain,/close is unavailable, your copper stays reserved/);
    }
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
    for(const fragment of ['10 min 12 sec','4 checks','$104.00','$101.00 to $106.00','Neutralizing dollar','13–15 of 20','14 of 20 earlier closes met both historical eligibility checks at once','14 of 20 passed both conditions together in every replay','lowest 12% score was 15 of 20'])assert.ok(html.includes(fragment),fragment);
    assert.equal(render(CopperEvidence,{forecast:{...forecast,copperResearch:undefined}}),'');
});
test('issued and returned copper show the four-stage record, with measurements and a downloadable abstention',()=>{
    const names=['sources','structure','stress','validation'];
    const audit={version:1,status:'pass',reason:'All four checks completed.',lock:{version:1,sourceHash:'a'.repeat(64),panelHash:'b'.repeat(64)},
        stages:names.map((stage,i)=>({stage,status:'pass',detail:'Measured '+stage,metrics:i===3?{heldOutCloses:23}:undefined}))};
    const copperResearch={startedAt:1,completedAt:601001,evidenceAt:2,activeResearchMs:600000,completedChecks:10,groups:[{family:null,runs:10,lowCenter:103,highCenter:105,lowHits:16,highHits:16,lowToleranceHits:17,lowJointHits:16,cases:23}]};
    const forecast={instrument:'SPY',estimate:104,backtest:{ent:{count:23,rangeHits:16,toleranceHits:17}},copperResearch};
    assert.doesNotMatch(render(CopperEvidence,{forecast}),/Four-stage ENT research audit/);
    const issued=render(CopperEvidence,{forecast:{...forecast,copperResearch:{...copperResearch,audit}}});
    for(const fragment of ['Source and time integrity','Structural threshold and memory','Cross-field stress tests','Chronological validation and controls','Held-out closes','23','a'.repeat(64),'b'.repeat(64)])assert.ok(issued.includes(fragment),fragment);
    assert.equal((issued.match(/· Passed/g)||[]).length,4);
    const job={id:'closed',instrument:'SPY',startedAt:1,maturesAt:quote.maturesAt,releasedAt:2,status:'released',delivery:'wallet',reason:'Incomplete source data.'};
    assert.doesNotMatch(render(CopperJobCard,{job}),/Download research audit/);
    const returned=render(CopperJobCard,{job:{...job,audit:{...audit,status:'abstain',reason:'Source records differed.',stages:names.map((stage,i)=>({stage,status:i?'not-run':'abstain',detail:'Incomplete'}))}}});
    for(const fragment of ['Source records differed.','Source and time integrity · Withheld','Chronological validation and controls · Not completed','Download research audit'])assert.ok(returned.includes(fragment),fragment);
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

test('the receipt distinguishes terminal unconfirmed email from queued or accepted delivery',()=>{
    const item={id:'mail-state',instrument:'ETH',forecast:{maturesAt:quote.maturesAt},status:'refunded',settledAt:Date.now(),usesScoreTerms:true};
    for(const [status,expected] of [['unconfirmed','delivery could not be confirmed'],['queued','queued for sending'],['sent','accepted by the mail provider']]){
        const text=render(ReceiptStatus,{item:{...item,emailStatus:status,readyEmailStatus:status}}).replace(/<[^>]+>/g,'');
        assert.ok(text.includes('Result email: '+expected));
        assert.ok(text.includes('Forecast-ready email: '+expected));
    }
});

test('trial receipts explain the outcome without implying a regular copper debit or refund',()=>{
    const base={id:'trial',instrument:'SPY',forecast:{maturesAt:quote.maturesAt},maturesAt:quote.maturesAt,
        settledAt:Date.now(),observed:100,usesScoreTerms:true,emailStatus:'wallet_only',funding:'trial'};
    const open=render(ReceiptStatus,{item:{...base,status:'held'}});
    assert.match(open,/Trial forecast ready · awaiting close/);
    assert.match(open,/trial stays used even if the forecast scores below 70%/);
    const missed=render(ReceiptStatus,{item:{...base,status:'consumed',realizedScore:{met:false,label:'69%'}}});
    assert.match(missed,/final score fell below 70%/);
    assert.match(missed,/Trial copper used/);
    assert.doesNotMatch(missed,/One copper was returned|one regular copper was used/i);
    const hit=render(ReceiptStatus,{item:{...base,status:'consumed',realizedScore:{met:true,label:'70%'}}});
    assert.match(hit,/regular copper balance was unaffected/);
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
    assert.match(reading(old),/Gold could average/);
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
    assert.match(html,/<strong>In 76 earlier tests,[^<]*12 times and missed 64 times\.<\/strong>/);
    assert.match(html,/95% interval for the historical hit rate is 8% to 26%/);
    assert.match(html,/similar periods can make the uncertainty wider/i);
    assert.doesNotMatch(html,/could land inside their forecast range/);
    const untested=render(PriceOutlook,{period:'January 2027',range:'$50 to $55',reading:'Untested range'});
    assert.doesNotMatch(untested,/markets|%|similar market conditions/);
});

test('older statistical receipts distinguish their simulation coverage from tested closing prices',async()=>{
    const {TrialResult}=await import('../app/ui/trial-result.tsx');
    const source={instrument:'ETH',estimate:3200,lower:2900,upper:3500,referencePrice:3300,
        issuedAt:Date.UTC(2026,10,28),maturesAt:Date.UTC(2026,11,10),
        backtest:{modelErrorPercent:4,baselineErrorPercent:5,toleranceHits:5,intervalHits:6,cases:Array(7).fill({})}};
    const archived=render(TrialResult,{forecast:{...source,historyUrl:'https://api.kraken.com/0/public/OHLC?pair=ETHUSD&interval=1440'},walletContext:'Wallet balance',onMethod(){}});
    assert.match(archived,/ETH\/USD · Kraken · 12 calendar days/);
    assert.match(archived,/In plain language[\s\S]*Market and forecast details[\s\S]*Wallet balance[\s\S]*How often did earlier ranges/);
    assert.match(reading(archived),/below the starting price/);
    assert.match(archived,/95% of its simulated outcomes/);
    assert.match(archived,/6 times and missed 1 time/);
    const missing=render(TrialResult,{forecast:{...source,backtest:{...source.backtest,intervalHits:undefined}},onMethod(){}});
    assert.match(missing,/no range hit count/);
    assert.doesNotMatch(missing,/6 times|How often did earlier ranges/);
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

test('policy notices are distinguished from the fixed assessment before opening details',async()=>{
    const {PolicyReading}=await import('../app/ui/geopolitical-desk.tsx');
    const {policyReport}=await import('../lib/server/policy-monitor.ts');
    const offline=async()=>new Response(null,{status:503});
    const dated=await policyReport('opec',Date.parse('2026-12-03'),offline);
    const unavailable=await policyReport('opec',Date.parse('2026-12-12'),offline);
    const archived=await policyReport('opec',Date.parse(unavailable.cutoff),offline);
    const current=await policyReport('us',Date.parse('2026-12-12'),async()=>new Response('<a href="/recent-actions/20261208">Iran notice</a>'));
    const plain=report=>reading(render(PolicyReading,{report}));
    assert.match(plain(dated),/Saved notices.*2 December 2026/);
    assert.match(plain(unavailable),/Could not check.*OPEC press releases.*Try again/);
    assert.match(plain(current),/Newer notice.*8 December 2026/);
    assert.match(plain(archived),/Archived policy outlook.*window has closed/);
    assert.equal(archived.expectation,dated.expectation);
});

test('event, weather and sky readings explain the outcome before historical or technical evidence',async()=>{
    const {EventOutcome}=await import('../app/ui/event-desk.tsx');
    const {eventEstimate,EVENT_DAYS}=await import('../lib/core/event-count.ts');
    const count={...eventEstimate(Array(EVENT_DAYS).fill(1)),targetStart:'2026-12-01',targetEnd:'2026-12-07',
        observedStart:'2023-01-01',observedEnd:'2026-11-29',latestEvent:'2026-11-29',source:'Test catalog',sourceUrl:'https://example.test/records'};
    for(const [target,expected] of [['epa-proposals',/notices about proposed rules/],['japan-m50',/time or location of an individual earthquake/]]){
        const plain=reading(render(EventOutcome,{result:{...count,target}}));
        assert.match(plain,expected);
        assert.match(plain,/2026-12-01 to 2026-12-07/);
    }
    const {ShippingResult}=await import('../app/ui/geopolitical-desk.tsx');
    const {shippingEstimate,shippingHistoryDays}=await import('../lib/core/shipping.ts');
    const shipping={...count,...shippingEstimate(Array(shippingHistoryDays).fill(4),2),route:'suez',name:'Suez Canal'};
    assert.match(reading(render(ShippingResult,{report:{shipping,context:[],press:null,economy:'Egypt'}})),/28 commercial crossings at Suez Canal/);

    const {WeatherOutlook}=await import('../app/ui/weather-desk.tsx');
    const {compareForecast,weatherLocations}=await import('../lib/core/weather.ts');
    const days=Array.from({length:7},(_,i)=>({date:'2026-12-0'+(i+1),european:i<3?26:19,american:i>3?26:19}));
    const comparison=compareForecast(days,()=>[18,24]);
    // Old receipts have separate model runs but no shared-run field.
    const {sharedRun,...old}=comparison;
    for(const data of [comparison,old]){
        const plain=reading(render(WeatherOutlook,{result:{...data,location:weatherLocations.riyadh,checkedAt:'2026-11-29',forecastUrl:'https://example.test/model',archiveUrl:'https://example.test/archive'}}));
        assert.match(plain,/disagree on which three days/);
    }
    const met={kind:'met',location:weatherLocations.riyadh,days:days.map(d=>({date:d.date,high:24,low:15,precipitation:1})),issuedAt:'2026-11-29',sourceUrl:'https://example.test/met'};
    assert.match(reading(render(WeatherOutlook,{result:met})),/One forecast was available/);

    const {SkyOutcome}=await import('../app/ui/sky-desk.tsx');
    const {forecastSunspots,monthIndex}=await import('../lib/core/sky.ts');
    const issue=new Date('2026-11-29T00:00Z');
    const sun=forecastSunspots(Array.from({length:660},(_,i)=>({month:monthIndex(issue)-660+i,spots:50,flux:110})),issue);
    assert.match(reading(render(SkyOutcome,{result:sun})),/higher number means greater solar activity/);
    const moon=reading(render(SkyOutcome,{result:{kind:'moon',phases:[{phase:'Last quarter',at:'2026-12-01T06:09:00Z'}]}}));
    assert.match(moon,/Last quarter.*?1 December 2026/);
    assert.match(moon,/disrupt local viewing plans/);
    assert.doesNotMatch(moon,/outside this estimate/);
});

test('a used preview links to history only when the server says this viewer can reopen it',async()=>{
    const {ForecastErrorMessage}=await import('../app/ui/forecast-error-message.tsx');
    const {readForecastResponse}=await import('../app/ui/forecast-response.ts');
    for(const [code,canOpenPrevious,link] of [['DEMO_USED',true,true],['DEMO_USED',false,false],['DEMO_BUSY',true,false]]){
        await assert.rejects(readForecastResponse(Response.json({code,canOpenPrevious,error:'Request ended.'},{status:409}),'Unavailable'),err=>{
            const html=render(ForecastErrorMessage,{error:err});
            assert.equal(html.includes('href="/?view=previous"'),link);
            return true;
        });
    }
});

test('financial and economic results explain the issued value before the model details',async()=>{
    const {EntResult}=await import('../app/ui/ent-result.tsx');
    const {EconomicResult}=await import('../app/ui/economic-desk.tsx');
    const {economicOutlook}=await import('../lib/core/economic-outlook.ts');
    const range={count:20,rangeHits:12,toleranceHits:12,mape:2,intervalLoss:1};
    const forecast={id:'fixture',instrument:'MSFT',days:12,priceDays:500,maturesAt:Date.UTC(2026,11,10),referenceAt:Date.UTC(2026,10,26),
        estimate:104,lower:98,upper:110,referencePrice:100,historyProvider:'Exchange',historyUrl:'https://example.test/prices',
        backtest:{ent:range,standard:range,noChange:range},fit:{protocol:'rolling-origin'},state:{tau:1,threshold:1.2,support:.5,disruption:.45},
        scenarios:[],sources:[],comparison:{standard:{estimate:101}},confidence:{status:'no-added-skill'}};
    const html=render(EntResult,{forecast,withWalletReceipt:true,onMethod(){},children:'Account settlement status'});
    assert.match(reading(html),/above its last recorded close/);
    const cross={source:'Nasdaq',url:'https://api.nasdaq.com/api/quote/JPM/historical',sessions:10,from:'2026-11-12',through:'2026-11-25',maxDifferenceUsd:0};
    const publicCopy={url:'https://raw.githubusercontent.com/MUESdummy/Necessity-App-v1.0-Tigris-Sun/weather-data/market-nasdaq.json',
        capturedAt:'2026-11-29T18:56:20.636Z',sha256:'b'.repeat(64)};
    const sourceHTML=c=>render(EntResult,{forecast:{...forecast,instrument:'JPM',priceCrossCheck:c},withWalletReceipt:true,onMethod(){}});
    assert.doesNotMatch(sourceHTML(cross),/direct Nasdaq request was unavailable/);
    const copied=sourceHTML({...cross,publicCopy});
    assert.ok(copied.includes('href="'+publicCopy.url+'"'));
    assert.ok(copied.includes('dateTime="'+publicCopy.capturedAt+'"'));
    assert.match(copied,/direct Nasdaq request was unavailable/);
    assert.ok(html.indexOf('In plain language')<html.indexOf('Account settlement status'));
    const rows=Array.from({length:66},(_,i)=>({year:1960+i,prices:3,worldwide:2,production:4,currency:1.3}));
    const outlook=economicOutlook(rows,2026),report={name:'Saudi Arabia',code:'SAU',sources:[],checked:'2026-11-27',released:'2026-11-11'};
    for(const result of [outlook,{...outlook,version:undefined,paired:undefined,inputs:undefined}]){
        const rendered=render(EconomicResult,{report:{...report,outlook:result,processingMs:0}});
        assert.doesNotMatch(rendered,/took 0 milliseconds/);
        const summary=reading(rendered);
        assert.match(summary,/3% higher/);
        assert.match(summary,/100 riyals/);
        assert.match(summary,/>103</);
    }
});

test('guest completion offers a clear copper-colored sign-up link',()=>{
    const html=render(GuestCompletion,{canOpenPrevious:true,onHistory:()=>{}});
    assert.match(html,/<a class="text-action preview-signup" href="\/sign-in">Sign up for 2 free Copper tokens<\/a>/);
    assert.match(html,/Your forecast used no copper\./);
    assert.match(html,/Open saved forecast/);
    assert.doesNotMatch(html,/regular copper|trial copper/i);
    assert.match(readFileSync(resolve(root,'app/globals.css'),'utf8'),/\.preview-completion \.preview-signup\s*\{\s*color: var\(--copper-available\)/);
});
