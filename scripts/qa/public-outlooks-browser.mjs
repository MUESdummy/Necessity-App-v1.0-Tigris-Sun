// Exercise the actual event, policy, preview and wallet handlers over migrated local SQLite.
// Prices for the setup reservation and the USGS catalog are deterministic test inputs.
// Policy and benchmark responses use the published snapshots bundled with the app.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { browser, captureMail, requestRoute } from './isolated-runtime.mjs';

export async function verifyPublicOutlooks(page, expect) {
    let now = Date.parse('2026-12-02T20:00:00Z');
    const visitor = browser('public-outlooks');
    const hook = registerHooks({resolve(name, caller, next) {
        if (name === './ent-trial' && caller.parentURL?.endsWith('/lib/server/demo-wallet.ts')) {
            return {url:new URL('./account-journey-fixtures.mjs', import.meta.url).href, shortCircuit:true};
        }
        return next(name, caller);
    }});
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (input, options = {}) => {
        const email = captureMail(input, options);
        if (email) return email;
        const url = new URL(input);
        if (url.hostname !== 'earthquake.usgs.gov') throw Error('Offline publisher in browser regression');
        const start = Date.parse(url.searchParams.get('starttime'));
        const end = Date.parse(url.searchParams.get('endtime'));
        const features = [];
        for (let time = start; time <= end; time += 86_400_000) {
            features.push({id:String(time), properties:{time, mag:6, type:'earthquake'}, geometry:{type:'Point', coordinates:[138,35,10]}});
        }
        return Response.json({type:'FeatureCollection', metadata:{status:200,count:features.length}, features});
    };
    try {
        const paths = ['auth/email', 'demo', 'demo/preview', 'geopolitics', 'events'];
        const routes = Object.fromEntries(await Promise.all(paths.map(async path => [path, await import('../../app/api/'+path+'/route.ts')])));
        const call = (path, body) => requestRoute(routes, visitor, path, {body, now, mail:true});
        assert.equal((await call('demo')).status,401);
        const guestResult = await call('events?target=world-m55',{});
        assert.equal(guestResult.status,200);
        assert.equal((await call('events?target=japan-m50',{})).status,409);
        assert.equal((await call('auth/email',{action:'request',email:visitor.email,savePreview:true})).status,200);
        const token = new URLSearchParams(visitor.confirmationLink.hash.slice(1)).get('confirm');
        assert.equal((await call('auth/email',{action:'confirm-link',token})).status,200);
        const quote = await call('demo',{action:'quote',days:15,instrument:'BTC',funding:'regular'});
        assert.equal(quote.data.eligible,true);
        const reservation = await call('demo',{action:'confirm',id:quote.data.id,accepted:true,delivery:'wallet',funding:'regular',policyVersion:quote.data.policyVersion});
        assert.deepEqual([reservation.status,reservation.data.available,reservation.data.held],[200,1,1]);
        const writes = [];
        await page.route('**/api/**', async route => {
            const request = route.request(), url = new URL(request.url());
            const name = url.pathname.slice(5);
            if (!paths.includes(name)) return route.fallback();
            const body = request.method()==='POST' ? request.postDataJSON() : undefined;
            // The synthetic setup reservation supplies no research panel for a background worker.
            if (name==='demo'&&body?.action==='advance') return route.fulfill({json:(await call('demo')).data});
            if (body) writes.push(name);
            if (name==='events'&&body) now+=6_000;
            const response = await call(name+url.search,body);
            return route.fulfill({status:response.status,json:response.data});
        });
        await page.clock.setFixedTime(new Date(now));
        await page.goto('http://fixture.test/?field=events&branch=geophysics');
        await expect(page.getByRole('button',{name:/My wallet.*1 copper/})).toBeVisible();
        await page.getByLabel('Choose an area').selectOption('world-m55');
        await page.getByRole('button',{name:'Estimate the next seven days'}).click();
        await expect(page.getByText('7 earthquakes',{exact:true})).toBeVisible();
        await expect(page.getByText('The estimate covers the whole area and week.',{exact:false})).toBeVisible();
        await page.getByLabel('Choose an area').selectOption('japan-m50');
        await page.getByRole('button',{name:'Estimate the next seven days'}).click();
        await expect(page.getByRole('heading',{name:/Japan and nearby waters/})).toBeVisible();
        assert.equal((await call('events?target=japan-m50',{})).status,429);
        await expect(page.getByRole('button',{name:'Estimate the next seven days'})).toBeEnabled();
        const saved = await call('demo/preview');
        assert.equal(saved.data.preview.result.target,'world-m55');

        await page.goto('http://fixture.test/?field=events&branch=geopolitics');
        const question = page.getByLabel('Geopolitical question');
        await expect(question.locator('option:disabled')).toContainText('Requires a silver token');
        for (const [id, heading] of [['global','Global economic outlook'],['stress','Economic pressures to watch'],['opec','15-day policy outlook'],['ukraine','15-day policy outlook'],['iran','15-day policy outlook'],['us','15-day policy outlook']]) {
            await question.selectOption(id);
            await expect(page.getByText('Open to everyone. This outlook uses no copper.')).toBeVisible();
            await page.getByRole('button',{name:'Read the public outlook'}).click();
            await expect(page.getByRole('heading',{name:heading, exact:true})).toBeVisible();
            if (id==='global'||id==='stress') {
                const panes = page.locator('details').filter({has:page.getByText('Why this estimate and range?',{exact:true})});
                await expect(panes).toHaveCount(3);
                await panes.first().locator('summary').click();
                await expect(panes.first()).toContainText('nonoverlapping 15-day outcomes');
            } else {
                await expect(page.getByText('How the outcome will be judged')).toBeVisible();
                await page.getByText('Evidence behind the judgment',{exact:true}).click();
                assert.ok(await page.locator('details[open] a[href^="https://"]').count()>0);
            }
        }
        await question.selectOption('panama');
        await expect(page.getByRole('button',{name:'Estimate next week’s crossings'})).toBeEnabled();
        await page.getByRole('tab',{name:'Method'}).click();
        await page.getByText('Which ENT axioms do the market calculations use?',{exact:true}).click();
        await expect(page.getByRole('rowheader')).toHaveCount(3);
        await expect(page.getByRole('link',{name:'Seven constraints and financial measures'})).toHaveAttribute('href','/ent-bundle/market-application-v1.json');
        await expect(page.getByText('Questions requiring more than 30 days',{exact:false})).toBeVisible();
        const finalWallet = await call('demo');
        assert.deepEqual([finalWallet.data.available, finalWallet.data.held, finalWallet.data.jobs.length],[1,1,1]);
        assert.deepEqual(writes,['events','events']);
    } finally {
        globalThis.fetch = originalFetch;
        hook.deregister();
    }
}
