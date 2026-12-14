// Multilingual public pages (ro/, hu/, en/): crawlable HTML without JavaScript
// on both hosts, the home quick search, the sport-page city chooser with the
// remembered city and "Locația mea", language links and old-address redirects.
// Live data comes from disposable PostgreSQL only.
const {chromium} = require('playwright');
const {readFileSync} = require('node:fs');
const {execFileSync} = require('node:child_process');
const {join, resolve} = require('node:path');
const assert = require('node:assert/strict');
const {servePublicArtifact} = require('./public-artifact-server.cjs');
const {createFixture, host} = require('./club-request-fixture.cjs');
const directory = resolve(process.env.PUBLIC_BUILD_DIR || join(__dirname, '../../../dist'));
let checks = 0;
const pass = message => { checks++; console.log('PASS', message); };

(async () => {
    const {SPORTS} = await import('../../../scripts/seo-pages.mjs');
    const routes = JSON.parse(readFileSync(join(directory, 'js/seo-route-index.js'), 'utf8').match(/= (\{.*\});/)[1]);
    const servers = [], contexts = [];
    let browser, fixture;
    try {
        const site = await servePublicArtifact({directory}); servers.push(site);
        const pages = await servePublicArtifact({directory: join(__dirname, '../..'), mountPath: '/Site/Idee%20Site/', applyHeaders: false}); servers.push(pages);
        const html = readFileSync(join(directory, 'index.html'), 'utf8');
        const sdkTag = html.match(/<script src="(https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@[^"]+)" integrity="(sha384-[^"]+)"/);
        const sdk = execFileSync('curl', ['--fail', '--location', '--silent', '--show-error', '--max-time', '30', sdkTag[1]], {maxBuffer: 2*1024*1024});
        browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true});

        // 1. Crawl without JavaScript.
        const crawl = await browser.newContext({javaScriptEnabled: false, viewport: {width: 390, height: 844}}); contexts.push(crawl);
        const document = await crawl.newPage();
        const city = Object.keys(routes.cities)[0], entry = routes.cities[city];
        const court = Object.values(routes.courts)[0], base = Object.values(routes.bases)[0];
        const samples = [
            {ro: '', hu: 'hu/', en: 'en/'},
            {ro: 'ro/sporturi/', hu: 'hu/sportok/', en: 'en/sports/'},
            ...SPORTS.map(({sport}) => ({ro: `ro/sporturi/${{Fotbal: 'fotbal', Baschet: 'baschet', Tenis: 'tenis', Volei: 'volei', 'Tenis Picior': 'tenis-de-picior'}[sport]}/`})),
            entry.routes, Object.values(entry.sports)[0], base, court
        ];
        for (const hosted of [site, pages]) {
            const titles = new Set();
            for (const sample of samples) for (const [language, route] of Object.entries(sample)) {
                const url = new URL(route, hosted.url).href;
                assert.equal((await document.goto(url, {waitUntil: 'domcontentloaded'})).status(), 200, url);
                assert.equal(await document.locator('h1').count(), 1, url);
                assert.equal(await document.locator('html').getAttribute('lang'), language, url);
                const canonical = new URL(await document.locator('link[rel="canonical"]').getAttribute('href'));
                assert.equal(canonical.origin, hosted === site ? 'https://spotivity.ro' : 'https://spotivityrezervari-netizen.github.io', url);
                assert.ok(canonical.pathname.endsWith('/' + route), url);
                const alternates = await document.locator('link[rel="alternate"][hreflang]').evaluateAll(nodes => nodes.map(node => node.hreflang));
                if (route) assert.deepEqual(alternates.sort(), ['en', 'hu', 'ro', 'x-default'], url);
                const title = await document.title();
                assert.ok(title.includes('Spotivity') && !titles.has(title), title); titles.add(title);
                const images = await document.locator('main img').evaluateAll(nodes => nodes.filter(node => !node.closest('[aria-hidden="true"]') && !node.hidden && node.getAttribute('src')).map(node => [node.getAttribute('src'), node.getAttribute('alt')]));
                for (const [source, alt] of images) assert.ok(alt !== null, `${url}: ${source} has alt text`);
                assert.equal(await document.locator('#home-city-region, #selector-limba').count(), 0, 'The old top bar is gone');
            }
            const old = await fetch(new URL('terenuri/fotbal/', hosted.url), {redirect: 'manual'});
            if (hosted === site) {
                assert.equal(old.status, 301);
                assert.ok(old.headers.get('location').endsWith('/ro/sporturi/fotbal/'));
            } else {
                assert.equal(old.status, 200);
                const alias = await old.text();
                assert.match(alias, /noindex,follow/);
                assert.match(alias, /id="seo-alias-destination" href="\.\.\/\.\.\/ro\/sporturi\/fotbal\/"/);
            }
        }
        pass('home, sports, cities, bases and courts in RO/HU/EN are crawlable with one H1, own language, canonical, hreflang and alt text; old addresses move');

        // 2. With JavaScript, against the disposable database.
        fixture = await createFixture();
        await fixture.pg.query("update public.terenuri set oras='Reghin' where nume='Court A'");
        await fixture.pg.query("insert into public.terenuri(nume,sport,pret,pret_minge,optiune_minge,este_activ,oras) values ('Court Suceava','Fotbal',80,null,false,true,'Suceava')");
        const context = await browser.newContext({viewport: {width: 390, height: 844}, timezoneId: 'Europe/Bucharest',
            permissions: ['geolocation'], geolocation: {latitude: 47.66, longitude: 26.27}}); contexts.push(context);
        await context.route(sdkTag[1], route => route.fulfill({contentType: 'application/javascript', body: sdk, headers: {'access-control-allow-origin': '*'}}));
        await context.route(url => url.hostname === host, route => {
            if (new URL(route.request().url()).pathname === '/auth/v1/settings') return route.fulfill({contentType: 'application/json', body: JSON.stringify({external: {google: false}}), headers: {'access-control-allow-origin': '*'}});
            return fixture.browserRoute(route);
        });
        await context.routeWebSocket(url => url.hostname.endsWith('.supabase.co'), socket => socket.close());
        await context.addInitScript(() => document.addEventListener('securitypolicyviolation', () => { window.__csp = (window.__csp || 0) + 1; }));
        const errors = [];
        const page = await context.newPage();
        page.on('pageerror', error => errors.push(error.message));
        page.on('dialog', dialog => dialog.dismiss());

        await page.goto(site.url, {waitUntil: 'networkidle'});
        await page.evaluate(() => window.spotivityDiscoveryReady);
        assert.equal(await page.evaluate(() => window.lang), 'ro');
        const cityOptions = await page.locator('#home-quick-city option').evaluateAll(nodes => nodes.map(node => node.value));
        assert.deepEqual(cityOptions, ['', ...Object.keys(routes.cities).sort((a, b) => routes.cities[a].names.ro.localeCompare(routes.cities[b].names.ro, 'ro'))]);
        await page.locator('#home-quick-sport').selectOption('Tenis');
        const tennisCities = await page.locator('#home-quick-city option').evaluateAll(nodes => nodes.map(node => node.value).filter(Boolean));
        assert.deepEqual(tennisCities.sort(), Object.keys(routes.cities).filter(key => routes.cities[key].sports.Tenis).sort(), 'Only cities with tennis courts are offered');
        await page.locator('#home-quick-sport').selectOption('Fotbal');
        await page.locator('#home-quick-city').selectOption('reghin');
        await Promise.all([page.waitForURL(new URL(routes.cities.reghin.sports.Fotbal.ro, site.url).href), page.locator('#btn-welcome-reserve').click()]);
        assert.equal(await page.evaluate(() => localStorage.getItem('spotivity-city')), 'Reghin');
        pass('the home quick search offers only cities with courts for the sport and opens that city\'s sport page');

        await page.goto(new URL('ro/sporturi/fotbal/', site.url).href, {waitUntil: 'networkidle'});
        await page.evaluate(() => window.spotivityDiscoveryReady);
        assert.equal(await page.locator('#category-city').inputValue(), 'reghin', 'The remembered city is preselected');
        await page.waitForFunction(() => document.getElementById('filtru-oras-global').value === 'Reghin');
        await page.locator('[data-near-me]').click();
        await page.waitForFunction(() => document.getElementById('category-city').value === 'suceava');
        assert.match(await page.locator('[data-city-status]').innerText(), /Suceava/);
        assert.equal(await page.evaluate(() => localStorage.getItem('spotivity-city')), 'Suceava');
        await page.waitForFunction(() => document.getElementById('filtru-oras-global').value === 'Suceava');
        await page.waitForFunction(() => [...document.querySelectorAll('[data-home-courts="Fotbal"] [data-discovery-court]')].every(card => card.textContent.includes('Suceava')));
        pass('"Locația mea" picks the nearest city with courts, filters the list and is remembered');

        await page.locator('button.card-sport[data-sport="Fotbal"]').click();
        await page.locator('#modal-terenuri').waitFor({state: 'visible'});
        await page.keyboard.press('Escape');
        await page.locator('#modal-terenuri').waitFor({state: 'hidden'});
        await page.evaluate(() => window.SpotivityNavigation?.whenSettled());
        assert.equal(new URL(page.url()).pathname, new URL('ro/sporturi/fotbal/', site.url).pathname);
        await page.locator('#home-footer [data-language-link="hu"]').click();
        await page.waitForURL(new URL('hu/sportok/foci/', site.url).href);
        assert.equal(await page.evaluate(() => window.lang), 'hu');
        assert.match(await page.locator('h1').innerText(), /Focipályák/);
        assert.equal(await page.locator('#category-city').inputValue(), 'suceava', 'The remembered city follows the visitor to another language');
        await page.locator('#btn-mobile-menu').click();
        assert.deepEqual(await page.locator('#home-mobile-menu [data-language-link]').evaluateAll(nodes => nodes.map(node => [node.dataset.languageLink, node.hasAttribute('aria-current')])), [['ro', false], ['hu', true], ['en', false]]);
        await page.locator('#home-mobile-menu [data-language-link="en"]').click();
        await page.waitForURL(new URL('en/sports/football/', site.url).href);
        assert.equal(await page.locator('html').getAttribute('lang'), 'en');
        pass('the sport page opens the court list in place, and the language links in the footer and the menu keep the same page in HU and EN');

        await page.goto(new URL('?teren=1', site.url).href, {waitUntil: 'networkidle'});
        await page.locator('#modal-rezervare').waitFor({state: 'visible'});
        await page.keyboard.press('Escape');
        await page.locator('#modal-rezervare').waitFor({state: 'hidden'});
        assert.deepEqual(errors, []);
        assert.equal(await page.evaluate(() => window.__csp || 0), 0);
        assert.ok(!fixture.requests.some(request => !['GET', 'OPTIONS'].includes(request.method) && !request.path.endsWith('/get_admin_access')), 'Browsing creates no booking or email');
        pass('court links that are newer than the pages still open, with no page error, CSP violation or write');
        console.log(`\n${checks} multilingual SEO browser checks passed.`);
    } finally {
        for (const context of contexts) await context.close();
        if (browser) await browser.close();
        if (fixture) await fixture.close();
        for (const server of servers) await server.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
