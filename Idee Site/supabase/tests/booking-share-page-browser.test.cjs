// Shared booking page (rezervare/?cod=...) in Chromium, on the reviewed public build.
// Supabase is simulated: no hosted data is read and nothing is written.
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
const ACTIVE = 'a'.repeat(64), CANCELLED = 'b'.repeat(64), EXPIRED = 'c'.repeat(64), UNKNOWN = 'd'.repeat(64), FLAKY = 'e'.repeat(64);
const PHOTO = `${SUPABASE}/storage/v1/object/public/poze_terenuri/fixture`;
const shares = {
    [ACTIVE]: {status: 'activa', court_id: '7', court_name: 'Teren Central', sport: 'Fotbal', city: 'Reghin', base_id: '00000000-0000-0000-0000-000000000042',
        base_name: 'Baza Nord', location: 'https://maps.app.goo.gl/fixture', photo: PHOTO, day: '2030-06-15', hours: ['18:00', '19:00'], total: 200,
        with_ball: true, contact_name: 'Ion Popescu', contact_phone: '0722 000 333'},
    [CANCELLED]: {status: 'anulata', court_id: '7', court_name: 'Teren Central', sport: 'Tenis', day: '2030-06-15', hours: ['18:00'], with_ball: false},
    [EXPIRED]: {status: 'expirata'},
    [UNKNOWN]: null
};
const pass = name => console.log('PASS', name);

(async () => {
    const servers = [];
    let browser;
    try {
        const {buildPublic} = await import(pathToFileURL(join(root, 'scripts/build-public.mjs')).href);
        const built = await buildPublic({repoRoot: root});
        const site = await servePublicArtifact({directory: built.directory}); servers.push(site);
        const html = readFileSync(join(root, 'Idee Site/rezervare/index.html'), 'utf8');
        const sdkTag = html.match(/<script src="(https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@[^"]+)" integrity="(sha384-[^"]+)"/);
        assert.ok(sdkTag, 'The page pins the same Supabase SDK with SRI');
        assert.ok(readFileSync(join(root, 'Idee Site/index.html'), 'utf8').includes(sdkTag[0]), 'Same SDK tag as the homepage');
        const sdk = execFileSync('curl', ['--fail', '--location', '--silent', '--show-error', '--max-time', '30', sdkTag[1]], {maxBuffer: 2 * 1024 * 1024});
        assert.equal('sha384-' + createHash('sha384').update(sdk).digest('base64'), sdkTag[2]);
        browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true});

        const open = async (token, {flaky = false} = {}) => {
            const context = await browser.newContext({viewport: {width: 390, height: 844}});
            const page = await context.newPage(), errors = [], rpcs = [];
            page.on('pageerror', error => errors.push(error.message));
            page.on('console', message => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) errors.push(message.text()); });
            let failures = flaky ? 1 : 0;
            await context.route('**/*', async route => {
                const url = new URL(route.request().url());
                if (url.href === sdkTag[1]) return route.fulfill({body: sdk, contentType: 'text/javascript', headers: {'access-control-allow-origin': '*'}});
                if (url.origin === SUPABASE) {
                    const cors = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'};
                    if (route.request().method() === 'OPTIONS') return route.fulfill({status: 204, headers: cors});
                    if (url.pathname === '/rest/v1/rpc/get_booking_share') {
                        const body = JSON.parse(route.request().postData());
                        rpcs.push(body);
                        assert.equal(route.request().headers().apikey.split('.').length, 3);
                        if (failures-- > 0) return route.abort();
                        const share = Object.hasOwn(shares, body.p_token) ? shares[body.p_token] : shares[ACTIVE];
                        return route.fulfill({status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(share)});
                    }
                    if (url.pathname.startsWith('/rest/v1/site_sporturi')) return route.fulfill({status: 200, contentType: 'application/json', headers: cors, body: '[]'});
                    if (url.pathname.startsWith('/storage/')) return route.fulfill({status: 200, contentType: 'image/png', body: readFileSync(join(__dirname, 'fixtures/photo-256.png'))});
                    return route.fulfill({status: 404, headers: cors, body: '{}'});
                }
                if (url.origin === new URL(site.url).origin) return route.continue();
                return route.abort();
            });
            await page.goto(new URL(`rezervare/?cod=${token}`, site.url).href);
            return {page, context, errors, rpcs};
        };

        {
            const {page, context, errors, rpcs} = await open(ACTIVE);
            await page.locator('#share-rezervare').waitFor({state: 'visible'});
            assert.deepEqual(rpcs, [{p_token: ACTIVE}]);
            assert.equal(await page.locator('meta[name="robots"]').getAttribute('content'), 'noindex,nofollow,noarchive');
            assert.equal(await page.locator('h1').innerText(), 'Teren Central');
            assert.equal(await page.locator('#share-sport').innerText(), 'FOTBAL · REGHIN');
            assert.equal(await page.locator('#share-baza').innerText(), 'la Baza Nord');
            assert.equal(new URL(await page.locator('#share-baza a').getAttribute('href')).searchParams.get('baza'), shares[ACTIVE].base_id);
            assert.equal(await page.locator('#share-data').innerText(), 'Sâmbătă, 15 iunie 2030');
            assert.equal(await page.locator('#share-ora').innerText(), '18:00–20:00 (2 ore)');
            assert.equal(await page.locator('#share-pret').innerText(), '200 lei, cu minge · se plătește la teren');
            assert.equal(await page.locator('#share-locatie').getAttribute('href'), 'https://maps.app.goo.gl/fixture');
            assert.equal(await page.locator('#share-poza').getAttribute('src'), PHOTO);
            assert.equal(await page.locator('#share-contact-nume').innerText(), 'Ion Popescu');
            assert.equal(await page.locator('#share-suna').getAttribute('href'), 'tel:0722000333');
            assert.equal(await page.locator('#share-whatsapp').getAttribute('href'), 'https://wa.me/40722000333');
            const court = new URL(await page.locator('#share-vezi-teren').getAttribute('href'));
            assert.equal(court.searchParams.get('teren'), '7'); assert.equal(court.origin + court.pathname, site.url);
            assert.equal(await page.title(), 'Teren Central · 15.06, 18:00–20:00 | Spotivity');
            await page.waitForFunction(() => document.getElementById('share-fundal').classList.contains('share-fundal-gata'));
            assert.match(await page.locator('#share-fundal').evaluate(node => node.style.backgroundImage), /BackgroundFootball\.avif/);
            assert.equal(await page.locator('#share-stare').isVisible(), false);
            assert.deepEqual(errors, []);
            pass('an active shared booking shows background, place, time, price, location and the booker');

            await page.goBack();
            await page.waitForURL(site.url);
            await page.waitForLoadState('domcontentloaded');
            assert.equal(await page.locator('#share-rezervare').count(), 0, 'Back loaded the real homepage');
            pass('the browser back button goes to the Spotivity homepage');
            await context.close();
        }
        {
            const {page, context, errors} = await open(CANCELLED);
            await page.locator('#share-rezervare').waitFor({state: 'visible'});
            assert.equal(await page.locator('#share-stare').innerText(), 'Rezervarea a fost anulată.');
            assert.equal(await page.locator('#share-pret-rand').isVisible(), false);
            assert.equal(await page.locator('#share-contact').isVisible(), false);
            assert.equal(await page.locator('#share-locatie-rand').isVisible(), false);
            assert.equal(await page.locator('#share-poza').isVisible(), false);
            assert.equal(await page.locator('#share-ora').innerText(), '18:00–19:00 (o oră)');
            assert.deepEqual(errors, []); await context.close();
            pass('a cancelled booking says so, without price or contact');
        }
        for (const [token, text, called] of [[EXPIRED, /a expirat/, true], [UNKNOWN, /nu este valid sau rezervarea nu mai există/, true], ['abc', /Linkul nu este valid/, false]]) {
            const {page, context, errors, rpcs} = await open(token);
            await page.waitForFunction(() => document.getElementById('share-status').textContent.includes('valid') || document.getElementById('share-status').textContent.includes('expirat'));
            assert.match(await page.locator('#share-status').innerText(), text);
            assert.equal(await page.locator('#share-rezervare').isVisible(), false);
            assert.equal(await page.locator('#share-eroare-actiuni a').isVisible(), true);
            assert.equal(rpcs.length > 0, called);
            assert.deepEqual(errors, []); await context.close();
        }
        pass('expired, unknown and malformed links explain themselves and offer the site');
        {
            const {page, context} = await open(FLAKY, {flaky: true});
            await page.locator('#share-reincearca').waitFor({state: 'visible'});
            assert.match(await page.locator('#share-status').innerText(), /Nu am putut încărca/);
            await page.locator('#share-reincearca').click();
            await page.locator('#share-rezervare').waitFor({state: 'visible'});
            assert.equal(await page.locator('#share-reincearca').isVisible(), false);
            await context.close();
            pass('a network failure can be retried in place');
        }
    } finally {
        await browser?.close();
        for (const server of servers) await server.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
