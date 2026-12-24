// Server-rendered UI scenarios. No browser, private account, or live API is used.
// As in market-ui.test.mjs, transpile the production TSX and ignore styles only.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const root = new URL('../', import.meta.url);
const hooks = registerHooks({
    resolve(specifier, ctx, next) {
        let path;
        if (specifier.startsWith('@/')) path = resolve(fileURLToPath(root), specifier.slice(2));
        else if (specifier.startsWith('.') && ctx.parentURL?.startsWith(root.href) && !ctx.parentURL.includes('/node_modules/')) {
            path = resolve(dirname(fileURLToPath(ctx.parentURL)), specifier);
        }
        if (path) {
            if (path.endsWith('.json')) return {url:pathToFileURL(path).href, importAttributes:{type:'json'}, shortCircuit:true};
            const file = [path, path+'.ts', path+'.tsx'].find(p => /\.tsx?$/.test(p) && existsSync(p));
            if (file) return {url:pathToFileURL(file).href, shortCircuit:true};
        }
        return next(specifier, ctx);
    },
    load(url, ctx, next) {
        if (!url.startsWith(root.href)) return next(url, ctx);
        if (url.endsWith('.css')) return {format:'module',source:'export default {};',shortCircuit:true};
        if (!/\.tsx?$/.test(url)) return next(url, ctx);
        const fileName = fileURLToPath(url);
        const source = ts.transpileModule(readFileSync(fileName, 'utf8'), {fileName, compilerOptions:{
            module:ts.ModuleKind.ESNext, target:ts.ScriptTarget.ES2022, jsx:ts.JsxEmit.ReactJSX,
        }}).outputText;
        return {format:'module',source,shortCircuit:true};
    },
});
after(() => hooks.deregister());

const {default:Workspace} = await import('../app/workspace.tsx');
const {Settings} = await import('../app/ui/settings.tsx');
const {PreviewAccess} = await import('../app/ui/preview-access.tsx');
const {EconomicDesk} = await import('../app/ui/economic-desk.tsx');
const {CommodityDesk} = await import('../app/ui/commodity-desk.tsx');
const {EventDesk} = await import('../app/ui/event-desk.tsx');
const {MarketCheck} = await import('../app/ui/market-check.tsx');
const {QuoteReview, ReceiptStatus} = await import('../app/ui/copper-wallet.tsx');
const {branches} = await import('../app/ui/market-interests.tsx');
const {ETF_LISTINGS, LISTED_MARKETS, VERIFIED_MARKETS} = await import('../lib/core/forecast-markets.ts');
const {commodityIds} = await import('../lib/core/commodity-model.ts');
const {weatherLocations} = await import('../lib/core/weather.ts');
const {eventTargets} = await import('../lib/core/event-count.ts');
const {default:economies} = await import('../lib/core/economic-menu.json', {with:{type:'json'}});
const {outlookQuestions} = await import('../lib/core/policy-outlook.ts');
const {shippingRoutes} = await import('../lib/core/shipping.ts');
const {copperConfidence} = await import('../lib/core/copper-confidence.ts');
const {realizedPriceScore, copperSettlementReason, COPPER_RESEARCH_POLICY} = await import('../lib/core/demo-policy.ts');

const render = (Component, props) => renderToStaticMarkup(h(Component,props));
const text = html => html.replace(/<[^>]+>/g,'');
function select(html, id) {
    const controls = [...html.matchAll(/<select\b[^>]*>[\s\S]*?<\/select>/g)]
        .map(match => match[0]).filter(control => control.includes('id="'+id+'"'));
    assert.equal(controls.length,1,'Expected one '+id+' selector');
    assert.ok(html.includes('for="'+id+'"'),'Missing label for '+id);
    assert.doesNotMatch(controls[0],/^<select[^>]* disabled/);
    return controls[0];
}
function button(html, label) {
    const matches = [...html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)]
        .map(match => match[0]).filter(control => label.test(text(control)));
    assert.equal(matches.length,1,'Expected one button for '+label);
    return matches[0];
}

// Cross-check the selectable destinations against the service catalogs. The
// upcoming silver question is deliberately disabled and has no target ID.
const agencies = domain => Object.keys(eventTargets).filter(id => eventTargets[id].domain===domain);
const routes = [
    ['crypto','market-selector',[...VERIFIED_MARKETS],/median daily trading value over 30 completed days/],
    ['etfs','market-selector',Object.keys(ETF_LISTINGS),/Exchange-traded fund/],
    ['equities','market-selector',Object.keys(LISTED_MARKETS).filter(id => !Object.hasOwn(ETF_LISTINGS,id)),/Listed company/],
    ['commodities','commodity-target',commodityIds,/average price over the next full month/],
    ['geopolitics','shipping-route',[...Object.keys(outlookQuestions),...Object.keys(shippingRoutes)],/Economic estimates · next 15 days/],
    ['economic','economic-country',economies.options.map(x => x.code),/next full calendar year/],
    ['politics','event-target',agencies('politics'),/Choose an agency/],
    ['geophysics','event-target',agencies('geophysics'),/cannot identify the day or place/],
    ['sky','sky-target',['sunspots','moon'],/next four Moon phases/],
    ['weather','weather-place',[...Object.keys(weatherLocations),'custom'],/30 years of local temperatures/],
];
for (const [branch,id,targets,detail] of routes) {
    test('Workspace · '+branch+' opens the labelled picker with all '+targets.length+' targets', () => {
        assert.deepEqual(routes.map(([name]) => name).sort(),Object.keys(branches).sort());
        const html = render(Workspace,{initialField:branches[branch].field,initialBranch:branch});
        const picker = select(html,'research-branch');
        assert.ok(picker.includes('value="'+branch+'" selected=""'),'Wrong branch selected');
        const control = select(html,id);
        const choices = [...control.matchAll(/<option\b[^>]* value="([^"]+)"[^>]*>/g)].map(m => {
            assert.doesNotMatch(m[0],/ disabled=""/);
            return m[1];
        });
        assert.deepEqual(choices.sort(),[...targets].sort());
        assert.ok(detail.test(html),'Missing context for '+branch);
        assert.ok(!/Invalid Date|NaN%|Sun and sky/i.test(html));
        if (branch==='geopolitics') assert.match(control,/<option disabled="">[^<]*Requires a silver token/);
        if (id==='market-selector') assert.ok(/at least 200 dated checks.*must exceed 70%/.test(html));
    });
}

test('Settings · a guest can authenticate before deletion and cannot switch accounts', () => {
    const html = render(Settings,{theme:'dark',emailAddress:'',mailReady:false,balance:0});
    assert.match(html,/href="\/sign-in\?view=settings"[^>]*>Sign in to delete your account/);
    assert.match(html,/aria-label="Theme"/);
    assert.doesNotMatch(html,/Switch account|Delete Necessity account|Sign out/);
});

test('Settings · a member without update mail sees wallet guidance and separate account actions', () => {
    const html = render(Settings,{theme:'system',emailAddress:'example@example.test',mailReady:false,balance:1});
    assert.match(html,/Signed in as example@example\.test/);
    assert.match(html,/Email updates are unavailable.*Previous predictions/);
    assert.match(html,/href="\/sign-in\?view=settings"[^>]*>Switch account/);
    assert.doesNotMatch(button(html,/Delete Necessity account/),/ disabled=""/);
    assert.doesNotMatch(button(html,/Sign out/),/ disabled=""/);
});

function afterPreview(memberPublicAccess,Component,props) {
    const value = {available:false,memberPublicAccess,status:{used:true,canOpenPrevious:true},recordUsed(){}};
    return renderToStaticMarkup(h(PreviewAccess.Provider,{value},h(Component,props)));
}

test('Used guest preview · a guest cannot request a second outlook by switching domains', () => {
    for (const [desk,props] of [[EconomicDesk],[CommodityDesk],[EventDesk,{domain:'geophysics'}]]) {
        assert.doesNotMatch(afterPreview(false,desk,props),/class="[^"]*calculate-button/);
    }
});

test('Used member preview · annual, monthly and seismic outlooks retain actions before selection', () => {
    for (const [desk,props,label] of [
        [EconomicDesk,{},/Run annual outlook · no copper/],
        [CommodityDesk,{},/Forecast monthly price · no copper/],
        [EventDesk,{domain:'geophysics'},/Estimate the next seven days/],
    ]) {
        const html = afterPreview(true,desk,props);
        assert.match(button(html,label),/ disabled=""/,'A target must be chosen first');
        assert.doesNotMatch(html,/Quick preview used|Confirm reservation/);
    }
});

for (const forecastRunning of [false,true]) {
    test('Historical comparison · '+(forecastRunning?'a running forecast prevents overlap':'the selected market can be checked without copper'), () => {
        const html = render(MarketCheck,{asset:'ETH',forecastRunning});
        const launch = button(html,/^Compare historical forecasts$/);
        assert.equal(launch.includes(' disabled=""'),forecastRunning);
        assert.match(html,/Past performance.*Compare ETH.*15 calendar days.*No copper needed/);
        assert.doesNotMatch(html,/Confirm reservation|<table/);
    });
}

test('Archive separates the two samples and never shows a failed check as a measurement',()=>{
    const archived=asset=>text(render(MarketCheck,{asset,forecastRunning:false}));
    const btc=archived('BTC');
    assert.match(btc,/Archived comparisons for BTC.*12 December .*Coinbase Exchange.*28 separate windows.*8.74%.*8.84%.*8.78%/);
    assert.match(btc,/2 December · Sensitivity.*378 possible pairs.*378 comparisons.*and 0 against/);
    assert.match(archived('XLV'),/2\.8880%.*2\.8902%/);
    assert.doesNotMatch(archived('1306.T'),/Archived comparisons/);
    assert.doesNotMatch(archived('ARB'),/12 December/);
    assert.match(archived('ARB'),/2 December · Sensitivity/);
    assert.match(archived('ALGO'),/12 December · Price errors/);
    assert.doesNotMatch(archived('ALGO'),/2 December · Sensitivity/);
});

const now = Date.UTC(2026,11,12,9);
const cutoff = Date.UTC(2026,11,27);
function review(t,{count=200,hits=180,expiresAt=now+60000,trial=false}={}) {
    t.mock.method(Date,'now',() => now);
    const funding = trial?'trial':'regular';
    const wallet = {available:trial?0:1,mailReady:true,trialCopper:{available:1}};
    const quote = {...copperConfidence(18,20,{count,jointHits:hits}),instrument:'ETH',funding,
        cases:20,jointHits:18,days:15,referenceAt:Date.UTC(2026,11,12),maturesAt:cutoff,expiresAt};
    const html = render(QuoteReview,{instrument:'ETH',funding,quote,wallet,busy:false});
    assert.match(html,/aria-labelledby="copper-dialog-title"/);
    assert.doesNotMatch(button(html,/^Back$/),/ disabled=""/);
    return html;
}

test('Fresh quote · last regular copper shows the cutoff in Mecca and keeps email optional', t => {
    const html = review(t);
    assert.doesNotMatch(button(html,/Confirm reservation/),/ disabled=""/);
    assert.match(text(html),/15 calendar days.*from 1 to 0/);
    assert.match(html,/<time dateTime="2026-12-27T00:00:00.000Z">[^<]*03:00 Mecca/);
    assert.match(html,/<input[^>]*checked=""[^>]*value="wallet"/);
    assert.doesNotMatch(html,/<input[^>]*checked=""[^>]*value="email"/);
});

test('Insufficient history · 199 dated outcomes cannot authorize a reservation', t => {
    const html = review(t,{count:199});
    assert.match(html,/at least 200 distinct dated forecasts/);
    assert.doesNotMatch(html,/Confirm reservation|Historical confidence score/);
});

test('Borderline evidence · exactly 70% rolling hits fail even with a passing independent score', t => {
    const html = review(t,{hits:140});
    assert.match(html,/Historical confidence score/);
    assert.match(html,/No copper was reserved/);
    assert.doesNotMatch(html,/Confirm reservation/);
    assert.doesNotMatch(button(html,/Choose another market/),/ disabled=""/);
});

test('Quote deadline · at the precise expiry time the only next action is a fresh check or Back', t => {
    const html = review(t,{expiresAt:now});
    assert.match(html,/check expired/);
    assert.doesNotMatch(html,/Confirm reservation/);
    assert.doesNotMatch(button(html,/Retry market check/),/ disabled=""/);
});

test('Trial funding · an empty regular balance does not disable a valid one-time trial', t => {
    const html = review(t,{trial:true});
    assert.match(html,/Reserve 1 demo trial copper/);
    assert.match(html,/used even if the score is below 70%/);
    assert.doesNotMatch(button(html,/Confirm reservation/),/ disabled=""/);
});

for (const [funding,estimate,expected,explanation] of [
    ['regular',130,'met_terms',/One copper was used/],
    ['regular',130.0001,'below_score',/One copper was returned/],
    ['trial',130.0001,'below_score',/one-time trial stays used/],
]) {
    test('Settlement · '+funding+' copper at '+estimate+' against a verified 100 close', () => {
        const forecast = {estimate,lower:75,upper:140,maturesAt:cutoff};
        const realizedScore = realizedPriceScore(estimate,100);
        const settlementReason = copperSettlementReason(COPPER_RESEARCH_POLICY+'/wallet',forecast,100);
        assert.equal(settlementReason,expected);
        assert.equal(realizedScore.met,expected==='met_terms');
        const item = {id:'fixture',instrument:'ETH',forecast,settledAt:cutoff+60000,funding,settlementReason,
            status:funding==='trial'||realizedScore.met?'consumed':'refunded',realizedScore,
            usesScoreTerms:true,observed:100,emailStatus:'wallet_only'};
        const html = render(ReceiptStatus,{item});
        assert.match(html,explanation);
        assert.ok(text(html).includes('Realized price accuracy: '+realizedScore.label));
        assert.equal(realizedScore.label==='70%',expected==='met_terms');
        assert.doesNotMatch(button(html,/Download copper receipt/),/ disabled=""/);
        assert.doesNotMatch(html,/queued for sending|waiting for the original source/i);
    });
}

// Revisit the entire menu at each UTC hour, including a reference cutoff at
// midnight and the Riyadh date change. Exercise live, expired and absent screens.
for(let hour=0;hour<24;hour++){
    test('Full navigation sweep at '+String(hour).padStart(2,'0')+':00 UTC',t=>{
        const time=Date.UTC(2026,11,12,hour);
        t.mock.timers.enable({apis:['Date'],now:time});
        const state=['below','low-turnover','short-history','awaiting-check','unavailable','passed'][hour%6];
        const initialScreens=hour<6?{}:{BTC:{state,checkedAt:time-1000,validUntil:hour<12?time:time+60000}};
        let count=0;
        for(const [branch,id,targets] of routes){
            const html=render(Workspace,{initialField:branches[branch].field,initialBranch:branch,initialScreens});
            const options=select(html,id);
            for(const code of targets)assert.ok(options.includes('value="'+code+'"'),branch+' lost '+code);
            count+=targets.length;
            assert.doesNotMatch(html,/Invalid Date|NaN%|undefined days|Sun and sky/i);
            if(branch==='crypto'&&state==='passed')assert.equal(options.includes('Passed copper check'),hour>=12);
        }
        assert.equal(count,235);
        for(const initialView of ['predict','method','previous','settings']){
            const html=render(Workspace,{initialView});
            assert.match(html,/Previous predictions/);
            assert.match(html,/Method/);
            assert.match(html,/Settings/);
            assert.match(html,/Tigris Sun/);
            assert.doesNotMatch(html,/Invalid Date|NaN%/);
            if(initialView==='method'){
                assert.match(html,/market-application-v2.json/);
                assert.match(html,/manifest-2026-12-12.json/);
                assert.match(html,/market-application-v3.json/);
                assert.match(html,/manifest-2026-12-19.json/);
                assert.match(html,/K84-A4/);
                assert.match(html,/81.40%.*75.51%.*84.09%/);
                assert.match(html,/121 of 285.*2 of 58/);
                assert.match(html,/5.46% to 2.20%/);
                assert.match(html,/SERI-ENT-Structural-Ethics/);
                assert.match(html,/emergent-necessity.org\/evidence/);
            }
        }
    });
}
