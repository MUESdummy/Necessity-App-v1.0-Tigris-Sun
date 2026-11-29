import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

test('workerd accepts a provider mail receipt and refuses a redirect without forwarding the mail', async t => {
    const require = createRequire(import.meta.url);
    const { build } = createRequire(require.resolve('vite'))('esbuild');
    const { Miniflare } = createRequire(require.resolve('wrangler'))('miniflare');
    const { outputFiles } = await build({
        stdin: {
            resolveDir: fileURLToPath(new URL('../', import.meta.url)),
            contents: `
                import { sendMail } from './lib/server/mail.ts';
                export default {
                    async fetch() {
                        try {
                            await sendMail('recipient@example.invalid', 'Fixture', 'Test body', 'fixture-key');
                            return new Response(null, {status: 204});
                        } catch (error) {
                            return new Response(error.message, {status: error.status || 500});
                        }
                    }
                };
            `,
        },
        bundle: true, format: 'esm', write: false, external: ['cloudflare:workers', 'node:*'],
        // The HttpError module also exports a Next request helper unused by sendMail.
        plugins: [{ name: 'omit-unused-next-headers', setup(builder) {
            builder.onResolve({ filter: /^next\/headers$/ }, ({ path }) => ({ path, external: true, sideEffects: false }));
        } }],
    });
    const endpoint = 'https://api.resend.com/emails';
    const destination = 'https://elsewhere.invalid/redirect';
    const requests = [];
    const receipt = { id: '4b784cb1-813f-44fb-aa01-0c0815ca79d4' };
    let redirect = false;
    const worker = new Miniflare({
        modules: true, script: outputFiles[0].text, compatibilityDate: '2026-05-15',
        compatibilityFlags: ['nodejs_compat'],
        bindings: { RESEND_API_KEY: 'fixture-provider-key', MAIL_FROM: 'sender@example.invalid' },
        outboundService: async request => {
            requests.push(request.url);
            if (request.url !== endpoint) return new Response(null, { status: 404 });
            assert.equal(request.method, 'POST');
            assert.equal(request.headers.get('authorization'), 'Bearer fixture-provider-key');
            assert.equal(request.headers.get('idempotency-key'), 'fixture-key');
            assert.deepEqual((await request.json()).to, ['recipient@example.invalid']);
            return redirect
                ? Response.json(receipt, { status: 307, headers: { Location: destination } })
                : Response.json(receipt);
        },
    });
    t.after(() => worker.dispose());
    const accepted = await worker.dispatchFetch('https://fixture.invalid/mail');
    assert.equal(accepted.status, 204, await accepted.text());
    redirect = true;
    const refused = await worker.dispatchFetch('https://fixture.invalid/mail');
    assert.equal(refused.status, 503);
    assert.match(await refused.text(), /delivery could not be confirmed/i);
    assert.deepEqual(requests, [endpoint, endpoint]);
});
