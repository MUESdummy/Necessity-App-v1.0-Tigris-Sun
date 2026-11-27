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
const {QuoteReview}=await import('../app/ui/copper-wallet.tsx');
const {Method}=await import('../app/ui/method.tsx');
const {ENT_BUNDLE}=await import('../lib/core/ent-bundle.ts');
const {marketLenses}=await import('../lib/core/market-sources.ts');
const render=(Component,props)=>renderToStaticMarkup(createElement(Component,props));
const quote={id:'test-quote',instrument:'SPY',eligible:true,cases:20,toleranceCoverage:75,rangeCoverage:80,referenceAt:Date.now(),maturesAt:Date.now()+18*86400000,expiresAt:Date.now()+60000};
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
    for(const patch of [{eligible:false},{expiresAt:Date.now()-60000}]){
        const html=render(QuoteReview,{quote:{...quote,...patch},wallet,busy:false,onConfirm(){},onReset(){}});
        assert.doesNotMatch(html,/id="copper-agreement"|Confirm and lock one copper/);
    }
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
