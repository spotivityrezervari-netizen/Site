// Unsubscribe page (dezabonare/?t=...) in Chromium, on the reviewed public build (migration 061).
// Supabase is simulated: nothing hosted is read or written.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const {servePublicArtifact} = require('./public-artifact-server.cjs');

const root = join(__dirname, '../../..');
const SUPABASE = 'https://ndubcdwohqzgxpuiowye.supabase.co';
const TOKEN = '00000000-0000-0000-0000-000000000002.' + 'ab'.repeat(16);
const pass = name => console.log('PASS', name);

(async () => {
    const servers = [];
    let browser;
    try {
        const {buildPublic} = await import(pathToFileURL(join(root, 'scripts/build-public.mjs')).href);
        const built = await buildPublic({repoRoot: root});
        const site = await servePublicArtifact({directory: built.directory}); servers.push(site);
        const html = readFileSync(join(root, 'Idee Site/dezabonare/index.html'), 'utf8');
        const sdkTag = html.match(/<script src="(https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@[^"]+)" integrity="(sha384-[^"]+)"/);
        assert.ok(readFileSync(join(root, 'Idee Site/index.html'), 'utf8').includes(sdkTag[0]), 'Same pinned SDK as the homepage');
        assert.equal(html.match(/Content-Security-Policy" content="([^"]+)"/)[1], readFileSync(join(root, 'Idee Site/rezervare/index.html'), 'utf8').match(/Content-Security-Policy" content="([^"]+)"/)[1], 'Same strict CSP as the booking page');
        const sdk = execFileSync('curl', ['--fail', '--location', '--silent', '--show-error', '--max-time', '30', sdkTag[1]], {maxBuffer: 2 * 1024 * 1024});
        assert.equal('sha384-' + createHash('sha384').update(sdk).digest('base64'), sdkTag[2]);
        browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true});

        const open = async (token, {fail = 0, invalid = false, width = 390} = {}) => {
            const context = await browser.newContext({viewport: {width, height: 844}});
            const page = await context.newPage(), errors = [], rpcs = [];
            page.on('pageerror', error => errors.push(error.message));
            page.on('console', message => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) errors.push(message.text()); });
            let failures = fail;
            await context.route('**/*', async route => {
                const url = new URL(route.request().url());
                if (url.href === sdkTag[1]) return route.fulfill({body: sdk, contentType: 'text/javascript', headers: {'access-control-allow-origin': '*'}});
                if (url.origin === SUPABASE) {
                    const cors = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'};
                    if (route.request().method() === 'OPTIONS') return route.fulfill({status: 204, headers: cors});
                    if (url.pathname === '/rest/v1/rpc/announcement_unsubscribe') {
                        const body = JSON.parse(route.request().postData());
                        rpcs.push(body);
                        if (failures-- > 0) return route.abort();
                        if (invalid) return route.fulfill({status: 400, contentType: 'application/json', headers: cors, body: '{"code":"22023"}'});
                        return route.fulfill({status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ok: true, subscribed: body.p_subscribed})});
                    }
                    return route.fulfill({status: 404, headers: cors, body: '{}'});
                }
                if (url.origin === new URL(site.url).origin) return route.continue();
                return route.abort();
            });
            await page.goto(new URL(`dezabonare/?t=${encodeURIComponent(token)}`, site.url).href);
            await page.waitForLoadState('load');
            return {page, context, errors, rpcs};
        };

        {
            const {page, context, errors, rpcs} = await open(TOKEN);
            assert.equal(await page.locator('meta[name="robots"]').getAttribute('content'), 'noindex,nofollow,noarchive');
            assert.equal(await page.locator('h1').innerText(), 'Dezabonare de la anunțuri');
            await page.waitForTimeout(300);
            assert.deepEqual(rpcs, [], 'opening the page changes nothing');
            await page.locator('#dezabonare-buton').click();
            await page.locator('h1', {hasText: 'Te-ai dezabonat'}).waitFor();
            assert.match(await page.locator('#dezabonare-text').innerText(), /rezervările tale vin în continuare/);
            assert.equal(await page.locator('#dezabonare-buton').innerText(), 'Abonează-mă din nou');
            await page.locator('#dezabonare-buton').click();
            await page.locator('h1', {hasText: 'Te-ai abonat din nou'}).waitFor();
            assert.deepEqual(rpcs, [{p_token: TOKEN, p_subscribed: false}, {p_token: TOKEN, p_subscribed: true}]);
            assert.equal(await page.title(), 'Te-ai abonat din nou | Spotivity');
            assert.deepEqual(errors, []);
            await context.close();
            pass('the button unsubscribes, the same button subscribes again; opening the page changes nothing');
        }
        for (const bad of ['', 'x', '<script>alert(1)</script>', TOKEN.toUpperCase()]) {
            const {page, context, errors, rpcs} = await open(bad);
            await page.locator('h1', {hasText: 'Linkul nu este valid'}).waitFor();
            assert.equal(await page.locator('#dezabonare-buton').isVisible(), false);
            assert.deepEqual(rpcs, []);
            assert.deepEqual(errors, []);
            await context.close();
        }
        pass('a malformed link never calls the database and says what to do');
        {
            const {page, context, rpcs} = await open(TOKEN, {invalid: true});
            await page.locator('#dezabonare-buton').click();
            await page.locator('h1', {hasText: 'Linkul nu este valid'}).waitFor();
            assert.equal(rpcs.length, 1);
            await context.close();
            pass('a link the database refuses shows the same guidance');
        }
        {
            const {page, context, rpcs} = await open(TOKEN, {fail: 1, width: 1280});
            await page.locator('#dezabonare-buton').click();
            await page.locator('#dezabonare-status', {hasText: 'Nu am putut salva'}).waitFor();
            assert.equal(await page.locator('h1').innerText(), 'Dezabonare de la anunțuri');
            assert.equal(await page.locator('#dezabonare-buton').isEnabled(), true);
            await page.locator('#dezabonare-buton').click();
            await page.locator('h1', {hasText: 'Te-ai dezabonat'}).waitFor();
            assert.equal(rpcs.length, 2);
            await context.close();
            pass('a network failure keeps the choice and can be retried');
        }
    } finally {
        await browser?.close();
        for (const server of servers) await server.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
