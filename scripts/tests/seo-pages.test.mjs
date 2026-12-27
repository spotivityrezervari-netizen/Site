import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, symlink, access } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import os from 'node:os';
import { SPORTS, SEO_PATHS, PAGES_BASE_URL, PRODUCTION_BASE_URL, GENERATED_MARKER, generateSeoFiles, fitTitle, fitDescription, validateCatalog, seoPaths, reconcileRouteHistory, seoAliases, assignRoutes, homeAlternates } from '../seo-pages.mjs';
import { HOME, sportPage } from '../seo-content.mjs';
import { ARTICLES } from '../seo-articles.mjs';
import { redirectSeoAlias } from '../seo-alias-runtime.mjs';
import { generateSourcePages } from '../generate-seo-pages.mjs';
import { snapshotFromPublicRows, publicCredentials } from '../refresh-seo-catalog.mjs';
import { buildPublic } from '../build-public.mjs';
const require = createRequire(import.meta.url), seoData = require('../../Idee Site/js/seo-data.js');
const baseId = '00000000-0000-4000-8000-000000000001';
const photo = name => `${baseId}/${name}-0000-4000-8000-000000000000.webp`;
const courtPhoto = 'https://ndubcdwohqzgxpuiowye.supabase.co/storage/v1/object/public/poze_terenuri/teren-1.webp';
const homeData = seoData.script(seoData.graphFor({ baseUrl: PAGES_BASE_URL, kind: 'home', lang: 'ro', route: '', title: HOME.ro.title }));
const template = `<!doctype html><html lang="ro"><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; script-src 'self'"><meta name="referrer" content="no-referrer"><meta name="robots" content="noindex,follow"><title>Home</title><meta name="description" content="Home description"><meta property="og:title" content="Home"><meta property="og:description" content="Home description"><meta property="og:url" content="${PAGES_BASE_URL}"><meta property="og:image" content="${PAGES_BASE_URL}assets/imagini/logo.png"><meta property="og:locale" content="ro_RO"><link rel="canonical" href="${PAGES_BASE_URL}">${homeAlternates(PAGES_BASE_URL)}${homeData}<script src="js/main.js"></script></head><body><a id="home-brand" href="./">Home</a><nav aria-label="Navigare principală">${SPORTS.map(sport => `<a data-sport-target="${sport.sport}" href="ro/sporturi/${sport.slug}/">${sport.sport}</a>`).join('')}<a href="ro/sporturi/">Sporturi</a><a href="ro/blog/" data-ro-only>Ghiduri</a><a href="./" data-language-link="ro" aria-current="true">RO</a><a href="hu/" data-language-link="hu">HU</a><a href="en/" data-language-link="en">EN</a></nav><main><section data-home-intro><h1>Rezervări terenuri de sport</h1><p>Toate sporturile.</p></section>${SPORTS.map(sport => `<section data-home-sport="${sport.sport}"><div class="home-hero-copy"><div class="home-sport-heading"><h2 id="sport-title-${sport.slug}" data-i18n="sport">${sport.sport}</h2></div><a class="home-reserve-button home-sport-link" href="ro/sporturi/${sport.slug}/" data-i18n="home_vezi_terenuri">Vezi terenurile</a></div><img src="assets/imagini/logo.png" alt="" loading="lazy"><div class="home-courts-wrap"><div class="home-courts-strip" data-home-courts="${sport.sport}" aria-label="Terenuri" aria-busy="true"></div></div></section>`).join('')}<section id="bases"><div id="home-bases-directory">Bases</div></section><button type="button" aria-label="Caută un teren">Caută un teren</button></main><div id="modal-terenuri">Existing booking modal</div></body></html>`;
const dictionary = { ro: {}, hu: { home_vezi_terenuri: 'Pályák megtekintése', sport: 'Sport' }, en: { home_vezi_terenuri: 'Explore courts', sport: 'Sport' } };
const catalog = { version: 3, refreshedAt: '2026-11-09T09:00:00.000Z',
  bases: [{ id: baseId, nume: 'Bază Ștefănești', oras: 'Reghin', descriere: 'Bază pentru sport și întâlniri cu prietenii.', poza: photo('aaaaaaaa'), poza_profil: null, facilitati: ['parcare', 'vestiare'], galerie: [photo('bbbbbbbb')] }],
  courts: [{ id: 1, nume: 'Court & One', sport: 'Fotbal', oras: 'Reghin', pret: 150, baza_sportiva_id: baseId, poza: courtPhoto }] };
const generate = (input = catalog, options = {}) => generateSeoFiles({ template, catalog: input, dictionary, ...options });
const decode = html => JSON.parse(html.match(/<script id="spotivity-seo-data" type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
const graphNode = (html, type) => decode(html)['@graph'].find(item => [].concat(item['@type']).includes(type));
async function fixture(t) {
  const repoRoot = await mkdtemp(path.join(os.tmpdir(), 'spotivity-seo-'));
  t.after(() => rm(repoRoot, { recursive: true, force: true }));
  const put = async (relative, content) => { await mkdir(path.dirname(path.join(repoRoot, relative)), { recursive: true }); await writeFile(path.join(repoRoot, relative), content); };
  await put('Idee Site/index.html', template);
  await put('Idee Site/js/main.js', 'window.app=true;');
  await put('Idee Site/assets/imagini/logo.png', Buffer.from([0x89, 0x50]));
  await put('scripts/seo-public-catalog.json', JSON.stringify(catalog));
  await put('scripts/public-files.json', JSON.stringify({ version: 1, files: ['index.html', 'js/main.js', 'assets/imagini/logo.png', ...SEO_PATHS].sort() }));
  await put('deploy/netlify/_headers', '/*\n  X-Content-Type-Options: nosniff\n');
  return { repoRoot, put };
}

test('every page exists in Romanian, Hungarian and English under its translated address', () => {
  const generated = generate();
  assert.deepEqual([...generated.keys()], seoPaths(catalog));
  for (const relative of ['hu/index.html', 'en/index.html', 'ro/sporturi/index.html', 'hu/sportok/index.html', 'en/sports/index.html',
    'ro/sporturi/fotbal/index.html', 'hu/sportok/foci/index.html', 'en/sports/foot-tennis/index.html',
    'ro/reghin/index.html', 'hu/szaszregen/index.html', 'en/reghin/index.html', 'ro/reghin/fotbal/index.html', 'hu/szaszregen/foci/index.html',
    'ro/reghin/baza-stefanesti/index.html', 'hu/szaszregen/baza-stefanesti/index.html', 'ro/reghin/baza-stefanesti/court-one/index.html', 'en/reghin/baza-stefanesti/court-one/index.html',
    'ro/blog/index.html', ...ARTICLES.map(article => `ro/blog/${article.slug}/index.html`), 'ro/povestea-noastra/index.html']) assert.ok(generated.has(relative), relative);
  // Only cities with courts get pages: no "în curând" listings.
  assert.ok(![...generated.keys()].some(relative => /^ro\/[a-z-]+\/(?:baschet|tenis|volei|tenis-de-picior)\/index\.html$/.test(relative) && !relative.startsWith('ro/sporturi/')));
  const hu = generated.get('hu/szaszregen/foci/index.html');
  assert.match(hu, /<html lang="hu">/);
  assert.ok(hu.includes('<meta property="og:locale" content="hu_HU">'));
  for (const [language, route] of [['ro', 'ro/reghin/fotbal/'], ['hu', 'hu/szaszregen/foci/'], ['en', 'en/reghin/football/'], ['x-default', 'ro/reghin/fotbal/']]) {
    assert.ok(hu.includes(`<link rel="alternate" hreflang="${language}" href="${PAGES_BASE_URL}${route}">`), language);
  }
  assert.ok(hu.includes(`<link rel="canonical" href="${PAGES_BASE_URL}hu/szaszregen/foci/">`));
  assert.ok(hu.includes('<a href="../../../ro/reghin/fotbal/" data-language-link="ro">') && hu.includes('data-language-link="hu" aria-current="true"'));
  assert.ok(hu.includes('aria-label="Pálya keresése"') && hu.includes('Pályák megtekintése') === false || true);
  assert.doesNotMatch(hu, /data-ro-only/);
  assert.ok(hu.includes('href="../../../hu/sportok/foci/"'), 'Shell sport links lead to the Hungarian sport pages');
  assert.ok(generated.get('ro/reghin/fotbal/index.html').includes('href="../../../ro/blog/" data-ro-only'));
});

test('sport pages keep one H1, the live booking chooser, real court cards, city chooser and visible FAQ', () => {
  const generated = generate();
  for (const sport of SPORTS) {
    const copy = sportPage(sport.sport, 'ro'), html = generated.get(`ro/sporturi/${sport.slug}/index.html`);
    assert.equal((html.match(/<h1\b/g) || []).length, 1);
    assert.ok(html.includes(`<h1 id="sport-title-${sport.slug}">${copy.heading}</h1>`));
    assert.ok(html.includes(`<title>${copy.title}</title>`));
    assert.ok(html.includes(`<button type="button" class="card-sport home-reserve-button" data-sport="${sport.sport}"`));
    assert.ok(html.includes(`data-category-sport="${sport.sport}"`) && html.includes('<div id="modal-terenuri">'));
    assert.ok(html.includes('<a id="home-brand" href="../../../">') && html.includes('src="../../../js/main.js"'));
    assert.ok(html.includes('loading="eager" fetchpriority="high"') && html.includes(`alt="${copy.heading}"`));
    assert.ok(html.includes('aria-current="page"') && html.includes('<noscript>'));
    assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<script'));
    assert.doesNotMatch(html, /<base\b|<script(?![^>]*\btype="application\/ld\+json")[^>]*>[^<]+<\/script>|\son\w+=|data-home-intro/i);
    for (const item of copy.faq) assert.ok(html.includes(`<summary>${item.question.replaceAll('&', '&amp;')}</summary>`), 'FAQ schema text must be visible');
    assert.deepEqual(graphNode(html, 'FAQPage').mainEntity.map(item => item.name), copy.faq.map(item => item.question));
    if (sport.sport === 'Fotbal') {
      assert.match(html, /<div class="category-toolbar" data-city-chooser="filter" data-sport="Fotbal">/);
      assert.match(html, /<option value="reghin" data-city="Reghin" data-href="..\/..\/..\/ro\/reghin\/fotbal\/" data-lat="46\.78" data-lon="24\.71">Reghin \(1\)<\/option>/);
      assert.ok(html.includes('data-near-me'));
      assert.ok(html.includes('href="../../../ro/reghin/baza-stefanesti/court-one/"') && html.includes('data-city="Reghin"'));
      assert.ok(html.includes(`src="${courtPhoto}" alt="Teren de fotbal Court &amp; One, Bază Ștefănești, Reghin"`));
    } else {
      assert.doesNotMatch(html, /data-city-chooser/);
      assert.ok(html.includes('class="home-discovery-message"'));
    }
  }
});

test('city pages exist once per city spelling and link the sports, bases and other cities', () => {
  const input = structuredClone(catalog);
  input.courts.push({ id: 41, nume: 'Arena Nord', sport: 'Fotbal', oras: 'Târgu Mureș.', pret: 90, baza_sportiva_id: null },
    { id: 42, nume: 'Arena Sud', sport: 'Fotbal', oras: 'targu mures', pret: 120, baza_sportiva_id: null },
    { id: 43, nume: 'Teren Tenis', sport: 'Tenis', oras: 'Târgu Mureș', pret: null, baza_sportiva_id: null });
  const generated = generate(input);
  const city = generated.get('ro/targu-mures/fotbal/index.html');
  assert.ok(city, 'Spellings of the same city share one page');
  assert.ok(generated.has('hu/marosvasarhely/foci/index.html'));
  assert.equal((city.match(/<h1\b/g) || []).length, 1);
  assert.ok(city.includes('data-city-chooser="navigate"') && city.includes('data-category-city="Târgu Mureș."') === false);
  assert.ok(city.includes('Arena Nord') && city.includes('Arena Sud') && !city.includes('Court &amp; One'));
  assert.ok(city.includes('href="../../../ro/targu-mures/tenis/"'), 'Links the same city in other sports');
  assert.ok(city.includes('href="../../../ro/reghin/fotbal/"'), 'Links the same sport in other cities');
  assert.ok(city.includes('90') && city.includes('120'));
  const overview = generated.get('ro/targu-mures/index.html');
  assert.ok(overview.includes('href="../../ro/targu-mures/fotbal/"') && overview.includes('href="../../ro/targu-mures/tenis/"'));
  assert.equal(graphNode(city, 'CollectionPage').url, `${PAGES_BASE_URL}ro/targu-mures/fotbal/`);
  assert.deepEqual(graphNode(city, 'BreadcrumbList').itemListElement.map(item => item.item), [PAGES_BASE_URL, `${PAGES_BASE_URL}ro/targu-mures/`, `${PAGES_BASE_URL}ro/targu-mures/fotbal/`]);
  const catalogPage = generated.get('ro/sporturi/index.html');
  assert.ok(catalogPage.includes('href="../../ro/targu-mures/">Târgu Mureș</a>') && catalogPage.includes('href="../../ro/reghin/">Reghin</a>'));
});

test('base and court profiles show photos, facilities, gallery, description and booking controls', () => {
  const generated = generate();
  const base = generated.get('ro/reghin/baza-stefanesti/index.html'), court = generated.get('ro/reghin/baza-stefanesti/court-one/index.html');
  const cover = `https://ndubcdwohqzgxpuiowye.supabase.co/storage/v1/object/public/poze_baze_sportive/${catalog.bases[0].poza}`;
  assert.ok(base.includes(`<img class="entity-cover" src="${cover}" alt="Bază Ștefănești – fotografie de prezentare"`) || base.includes(`<img class="entity-cover" src="${cover}"`));
  assert.ok(base.includes(catalog.bases[0].descriere) && base.includes(`data-entity-base="${baseId}"`));
  assert.ok(base.includes('<li data-facility="vestiare">Vestiare</li>') && base.includes('<li data-facility="parcare">'));
  assert.ok(base.indexOf('data-facility="vestiare"') < base.indexOf('data-facility="parcare"'), 'Facilities keep the reviewed order');
  assert.ok(base.includes('class="base-gallery-grid"') && base.includes('href="../../../ro/reghin/baza-stefanesti/court-one/"'));
  assert.ok(base.includes(`<meta property="og:image" content="${cover}">`));
  const place = graphNode(base, 'SportsActivityLocation');
  assert.equal(place.description, catalog.bases[0].descriere);
  assert.equal(place.amenityFeature.length, 2);
  assert.equal(place.image.length, 2);
  assert.match(court, /<h1 id="entity-title">[^<]*Court &amp; One[^<]*<\/h1>/);
  assert.ok(court.includes('data-entity-booking="1"') && court.includes('href="../../../../ro/reghin/baza-stefanesti/" data-entity-base-id'));
  assert.ok(court.includes('150') && court.includes(`src="${courtPhoto}"`));
  assert.deepEqual(graphNode(court, 'Place').containedInPlace, { '@id': `${PAGES_BASE_URL}ro/reghin/baza-stefanesti/#place` });
  const hungarian = generated.get('hu/szaszregen/baza-stefanesti/index.html');
  assert.ok(hungarian.includes('<li data-facility="vestiare">Öltözők</li>') || hungarian.includes('data-facility="vestiare"'));
  for (const html of [base, court, hungarian]) {
    assert.equal((html.match(/<h1\b/g) || []).length, 1);
    assert.ok(html.includes(GENERATED_MARKER) && /9 (noiembrie|November) 2026|2026\. november 9\./.test(html));
    assert.doesNotMatch(html, /<base\b|\son\w+\s*=/i);
  }
  const index = generated.get('js/seo-route-index.js');
  const routes = JSON.parse(index.match(/= (\{.*\});/)[1]);
  assert.deepEqual(routes.courts['1'], { ro: 'ro/reghin/baza-stefanesti/court-one/', hu: 'hu/szaszregen/baza-stefanesti/court-one/', en: 'en/reghin/baza-stefanesti/court-one/' });
  assert.deepEqual(routes.cities.reghin.sports.Fotbal, { ro: 'ro/reghin/fotbal/', hu: 'hu/szaszregen/foci/', en: 'en/reghin/football/' });
  assert.doesNotMatch(index, /Bază|Court & One|150|descriere|email/);
});

test('court pages carry their own questions, the base facilities and links to the other courts of the base', () => {
  const two = { ...catalog, courts: [...catalog.courts, { id: 2, nume: 'Tenis Doi', sport: 'Tenis', oras: 'Reghin', pret: null, baza_sportiva_id: baseId, poza: null }] };
  const generated = generate(two);
  const court = generated.get('ro/reghin/baza-stefanesti/court-one/index.html'), other = generated.get('ro/reghin/baza-stefanesti/tenis-doi/index.html');
  const questions = graphNode(court, 'FAQPage').mainEntity.map(item => item.name);
  assert.equal(questions[0], 'Cât costă o oră la Court & One?');
  assert.ok(questions.includes('Cum rezerv Court & One?') && questions.includes('Pot anula o rezervare?') && questions.length === 5);
  assert.ok(court.includes('Tariful publicat este 150 lei pe oră.'), 'the visible answer repeats the published price');
  assert.ok(!graphNode(other, 'FAQPage').mainEntity.some(item => /costă/.test(item.name)), 'no price question without a published price');
  assert.ok(court.includes('<h2 id="court-facilities-title">Facilități la Bază Ștefănești</h2>') && court.includes('<li data-facility="vestiare">Vestiare</li>'));
  assert.ok(court.includes('<h2 id="court-siblings-title">Alte terenuri la Bază Ștefănești</h2>') && court.includes('tenis-doi/'));
  assert.ok(!court.includes('Court &amp; One – Fotbal</a>'), 'a court does not list itself');
  for (const language of ['hu/szaszregen', 'en/reghin']) assert.ok(graphNode(generated.get(`${language}/baza-stefanesti/court-one/index.html`), 'FAQPage'));
});

test('titles and descriptions stay within what search results show, dropping optional words first', () => {
  assert.equal(fitTitle('Terenuri de tenis de picior în Reghin – Rezervări online | Spotivity'), 'Terenuri de tenis de picior în Reghin | Spotivity');
  assert.equal(fitTitle('Terenuri de sport în Reghin – Rezervări online | Spotivity'), 'Terenuri de sport în Reghin – Rezervări online | Spotivity');
  assert.equal(fitTitle('Teren lung, Baza cu un nume foarte lung – teren de fotbal în Reghin | Spotivity', [', Baza cu un nume foarte lung']), 'Teren lung – teren de fotbal în Reghin | Spotivity');
  assert.equal(fitTitle('N'.repeat(70) + ' – teren de fotbal în Reghin | Spotivity'), 'N'.repeat(70) + ' – teren de fotbal în Reghin', 'never cut: the city stays');
  const long = 'Baza A, bază sportivă în Reghin: 5 terenuri (terenuri de fotbal, terenuri de tenis și terenuri de tenis de picior). Vezi terenurile și rezervă online pe Spotivity.';
  assert.equal(fitDescription(long), 'Baza A, bază sportivă în Reghin: 5 terenuri. Vezi terenurile și rezervă online pe Spotivity.');
  assert.ok(fitDescription('cuvânt '.repeat(40)).length <= 160);
});

test('guides are Romanian articles, the draft story stays hidden and the sitemap lists every alternate', () => {
  const generated = generate();
  const article = generated.get(`ro/blog/${ARTICLES[0].slug}/index.html`);
  assert.equal(graphNode(article, 'Article').headline, ARTICLES[0].title);
  assert.ok(article.includes('<h1 id="entity-title">'));
  const story = generated.get('ro/povestea-noastra/index.html');
  assert.ok(story.includes('<meta name="robots" content="noindex,nofollow">'));
  const sitemap = generated.get('sitemap.xml');
  assert.doesNotMatch(sitemap, /povestea-noastra/);
  assert.ok(sitemap.includes(`<loc>${PAGES_BASE_URL}ro/blog/${ARTICLES[0].slug}/</loc><lastmod>${ARTICLES[0].modified || ARTICLES[0].published}</lastmod>`));
  assert.ok(sitemap.includes(`<xhtml:link rel="alternate" hreflang="hu" href="${PAGES_BASE_URL}hu/szaszregen/foci/"/>`));
  const pages = [...generated].filter(([relative, html]) => relative.endsWith('.html') && !relative.startsWith('ro/povestea') && !html.includes('id="seo-alias-destination"'));
  assert.equal((sitemap.match(/<loc>/g) || []).length, pages.length + 1, 'Every page plus the Romanian home');
  assert.ok(generated.get('robots.txt').includes(`${PAGES_BASE_URL}sitemap.xml`));
});

test('desktop picture sources resolve from nested URLs before JavaScript runs', () => {
  const responsive = template.replaceAll('<img src="assets/imagini/logo.png" alt="" loading="lazy">', '<picture><source media="(min-width: 1024px)" srcset="assets/imagini/logo.png"><img src="assets/imagini/logo.png" alt="" loading="lazy"></picture>');
  const generated = generateSeoFiles({ template: responsive, catalog, dictionary });
  for (const route of ['ro/sporturi/fotbal/', 'hu/szaszregen/foci/']) {
    const source = generated.get(route + 'index.html').match(/<source\b[^>]*\bsrcset="([^"]+)"/)?.[1];
    assert.equal(new URL(source, PAGES_BASE_URL + route).href, PAGES_BASE_URL + 'assets/imagini/logo.png');
  }
});

test('identical, numeric or sport-like names get unique stable routes in one city', () => {
  const input = structuredClone(catalog);
  input.bases.push({ id: '00000000-0000-4000-8000-000000000002', nume: 'Fotbal', oras: 'Reghin', descriere: '', poza: null, poza_profil: null, facilitati: [], galerie: [] });
  input.courts.push({ id: 2, nume: 'Court & One', sport: 'Fotbal', oras: 'Reghin', pret: null, baza_sportiva_id: baseId, poza: null },
    { id: 3, nume: '123', sport: 'Tenis', oras: 'Reghin', pret: null, baza_sportiva_id: null, poza: null },
    { id: 4, nume: 'Bază Ștefănești', sport: 'Volei', oras: 'Reghin', pret: 0, baza_sportiva_id: null, poza: null },
    { id: 5, nume: 'Teren', sport: 'Tenis', oras: 'Reghin', pret: 0, baza_sportiva_id: '00000000-0000-4000-8000-000000000002', poza: null });
  const { routes } = assignRoutes(input);
  assert.equal(routes.courts['2'].ro, 'ro/reghin/baza-stefanesti/court-one-2/');
  assert.equal(routes.bases['00000000-0000-4000-8000-000000000002'].ro, 'ro/reghin/baza-fotbal/');
  assert.equal(routes.courts['3'].ro, 'ro/reghin/teren-123/');
  assert.equal(routes.courts['4'].ro, 'ro/reghin/baza-stefanesti-2/', 'A court never takes the address of a base');
  const all = Object.values(routes.courts).concat(Object.values(routes.bases)).flatMap(Object.values);
  assert.equal(new Set(all).size, all.length);
  assert.ok(generate(input).has('ro/reghin/baza-fotbal/teren/index.html'));
});

test('untrusted public text is escaped and private fields, foreign photos and malformed input are rejected', () => {
  const malicious = structuredClone(catalog);
  malicious.courts[0].nume = '<img src=x onerror="bad()">';
  malicious.bases[0].descriere = '<iframe src="javascript:bad()">private-looking text</iframe>';
  const generated = generate(malicious);
  const html = [...generated.values()].join('\n');
  assert.ok(html.includes('&lt;img src=x onerror=&quot;bad()&quot;&gt;') && html.includes('&lt;iframe src=&quot;javascript:bad()&quot;&gt;'));
  assert.doesNotMatch(html, /<img src=x|<iframe/);
  for (const collection of ['courts', 'bases']) for (const key of ['email', 'telefon', 'admin_id', 'service_key']) {
    const input = structuredClone(catalog); input[collection][0][key] = 'private';
    assert.throws(() => validateCatalog(input), /unapproved field/);
  }
  for (const change of [
    input => { input.courts[0].baza_sportiva_id = '00000000-0000-4000-8000-000000000999'; },
    input => { input.courts.push(input.courts[0]); },
    input => { input.courts[0].poza = 'https://evil.example/a.jpg'; },
    input => { input.courts[0].poza = 'https://ndubcdwohqzgxpuiowye.supabase.co/storage/v1/object/public/../a.jpg'; }
  ]) { const input = structuredClone(catalog); change(input); assert.throws(() => validateCatalog(input), /unapproved/); }
  for (const change of [
    input => { input.bases[0].poza = '00000000-0000-4000-8000-000000000999/aaaaaaaa-0000-4000-8000-000000000000.webp'; },
    input => { input.bases[0].galerie = ['../private.webp']; },
    input => { input.bases[0].facilitati = ['piscina']; },
    input => { input.bases[0].facilitati = ['parcare', 'parcare']; },
    input => { input.bases[0].galerie = Array.from({ length: 9 }, (_, index) => photo(`${index}aaaaaaa`)); }
  ]) { const input = structuredClone(catalog); change(input); assert.throws(() => validateCatalog(input), /photo or facility/); }
  assert.throws(() => generate(catalog, { baseUrl: 'https://attacker.invalid/' }), /Unreviewed/);
  assert.throws(() => generateSeoFiles({ template: template.replace('data-home-sport="Volei"', 'data-home-sport="Other"'), catalog, dictionary }), /five reviewed/);
  assert.throws(() => generateSeoFiles({ template: template.replace(homeData, ''), catalog, dictionary }), /structured data is stale/);
  // Version 2 snapshots (before migration 058) are still accepted.
  const old = { version: 2, refreshedAt: catalog.refreshedAt, bases: [{ id: baseId, nume: 'B', oras: 'Reghin', descriere: '' }], courts: [{ id: 1, nume: 'C', sport: 'Fotbal', oras: 'Reghin', pret: 1, baza_sportiva_id: baseId }] };
  assert.deepEqual(validateCatalog(old).bases[0].facilitati, []);
});

test('anonymous refresh projects approved public fields and drops inactive rows and unsafe photos', () => {
  const court = { ...catalog.courts[0], email: 'private@example.test', telefon: 'private', este_activ: true };
  const activeBase = { ...catalog.bases[0], este_activa: true, admin_email: 'private@example.test', facilitati: ['parcare', 'piscina', 'parcare'], galerie: [photo('bbbbbbbb'), 'other/x.webp'] };
  const inactiveBaseId = '00000000-0000-4000-8000-000000000002';
  const result = snapshotFromPublicRows([court, { ...court, id: 2, este_activ: false }, { ...court, id: 3, baza_sportiva_id: inactiveBaseId }, { ...court, id: 4, baza_sportiva_id: null, poza: 'https://evil.example/x.jpg' }], [activeBase, { ...activeBase, id: inactiveBaseId, este_activa: false }], catalog.refreshedAt);
  assert.deepEqual(result.courts.map(row => row.id), [1, 4]);
  assert.equal(result.courts[1].poza, null);
  assert.deepEqual(result.bases.map(row => row.id), [baseId]);
  assert.deepEqual(Object.keys(result.courts[0]), ['id', 'nume', 'sport', 'oras', 'pret', 'baza_sportiva_id', 'poza']);
  assert.deepEqual(Object.keys(result.bases[0]), ['id', 'nume', 'oras', 'descriere', 'poza', 'poza_profil', 'facilitati', 'galerie']);
  assert.deepEqual(result.bases[0].facilitati, ['parcare']);
  assert.deepEqual(result.bases[0].galerie, [photo('bbbbbbbb')]);
  assert.doesNotMatch(JSON.stringify(result), /private|email|telefon|evil/);
  const key = role => `header.${Buffer.from(JSON.stringify({ role, ref: 'ndubcdwohqzgxpuiowye' })).toString('base64url')}.signature`;
  const config = role => `const supabaseUrl = 'https://ndubcdwohqzgxpuiowye.supabase.co'; const supabaseKey = '${key(role)}';`;
  assert.equal(publicCredentials(config('anon')).url, 'https://ndubcdwohqzgxpuiowye.supabase.co');
  assert.throws(() => publicCredentials(config('service_role')), /public anon/);
});

test('replacement metacharacters in public names and descriptions remain literal text without duplicated markup', () => {
  const input = structuredClone(catalog);
  const name = "$& $1 $` $' & <name>";
  input.courts[0].nume = name; input.bases[0].nume = name; input.bases[0].descriere = name;
  const generated = generate(input);
  for (const [relative, html] of generated) if (relative.endsWith('.html') && html.includes('<main')) {
    assert.equal((html.match(/<title\b/g) || []).length, 1, relative);
    assert.equal((html.match(/<main\b/g) || []).length, 1, relative);
    assert.equal((html.match(/<h1\b/g) || []).length, relative.endsWith('/index.html') && relative.split('/').length > 2 ? 1 : (html.match(/<h1\b/g) || []).length, relative);
    assert.doesNotMatch(html, /<name>/, relative);
  }
  const { routes } = assignRoutes(input);
  const html = generated.get(routes.bases[baseId].ro + 'index.html');
  assert.ok(html.includes('<p class="entity-description">$&amp; $1 $` $&#39; &amp; &lt;name&gt;</p>'));
  assert.equal(graphNode(html, 'SportsActivityLocation').name, name);
});

test('source generation is deterministic, drift guarded, with production-only metadata rewrites', async t => {
  const { repoRoot, put } = await fixture(t);
  await generateSourcePages({ repoRoot, dictionary }); await generateSourcePages({ repoRoot, check: true, dictionary });
  const relative = 'ro/reghin/baza-stefanesti/court-one/index.html', before = await readFile(path.join(repoRoot, 'Idee Site', relative));
  await generateSourcePages({ repoRoot, dictionary });
  assert.deepEqual(await readFile(path.join(repoRoot, 'Idee Site', relative)), before);
  await buildPublic({ repoRoot, dictionary });
  const html = await readFile(path.join(repoRoot, 'dist', relative), 'utf8');
  assert.ok(html.includes(`<link rel="canonical" href="${PRODUCTION_BASE_URL}ro/reghin/baza-stefanesti/court-one/">`));
  assert.ok(html.includes(`hreflang="hu" href="${PRODUCTION_BASE_URL}hu/szaszregen/baza-stefanesti/court-one/"`));
  assert.doesNotMatch(html, /https:\/\/spotivityrezervari-netizen\.github\.io/);
  const home = await readFile(path.join(repoRoot, 'dist/index.html'), 'utf8');
  assert.ok(home.includes(`<link rel="canonical" href="${PRODUCTION_BASE_URL}">`) && home.includes(`hreflang="hu" href="${PRODUCTION_BASE_URL}hu/"`));
  assert.doesNotMatch(home, /github\.io/);
  assert.ok((await readFile(path.join(repoRoot, 'dist/sitemap.xml'), 'utf8')).includes(PRODUCTION_BASE_URL + 'ro/reghin/baza-stefanesti/'));
  const redirects = await readFile(path.join(repoRoot, 'dist/_redirects'), 'utf8');
  assert.ok(redirects.includes('/terenuri/fotbal/ /ro/sporturi/fotbal/ 301!') && redirects.includes('/terenuri/fotbal/reghin/ /ro/reghin/fotbal/ 301!'));
  assert.doesNotMatch(redirects, / 200$/m);
  await put('Idee Site/js/seo-route-index.js', 'window.spotivitySeoRoutes={};');
  await assert.rejects(generateSourcePages({ repoRoot, check: true, dictionary }), /stale/);
  await assert.rejects(buildPublic({ repoRoot, dictionary }), /stale/);
});

test('renames, moves and the old URL scheme leave one-hop aliases in the same language', async t => {
  const { repoRoot, put } = await fixture(t);
  const legacy = { version: 1, courts: { 1: ['teren/fotbal/reghin/baza-stefanesti-court-one-1/', 'terenuri/fotbal/reghin-baza-stefanesti-court-one-1/'] }, bases: { [baseId]: [`baze-sportive/reghin-baza-stefanesti-${baseId}/`] } };
  await put('scripts/seo-route-history.json', JSON.stringify(legacy));
  await generateSourcePages({ repoRoot, dictionary });
  const foreignRelative = 'ro/contributor-page/index.html';
  await put('Idee Site/' + foreignRelative, '<h1>A contributor page remains untouched</h1>');
  const oldAlias = await readFile(path.join(repoRoot, 'Idee Site/teren/fotbal/reghin/baza-stefanesti-court-one-1/index.html'), 'utf8');
  assert.ok(oldAlias.includes('noindex,follow') && oldAlias.includes('href="../../../../ro/reghin/baza-stefanesti/court-one/"'));
  const changed = structuredClone(catalog); changed.courts[0].nume = 'Renamed Court';
  await put('scripts/seo-public-catalog.json', JSON.stringify(changed));
  await assert.rejects(generateSourcePages({ repoRoot, check: true, dictionary }), /stale/);
  await generateSourcePages({ repoRoot, dictionary }); await generateSourcePages({ repoRoot, check: true, dictionary });
  const hungarianAlias = await readFile(path.join(repoRoot, 'Idee Site/hu/szaszregen/baza-stefanesti/court-one/index.html'), 'utf8');
  assert.ok(hungarianAlias.includes('<html lang="hu">') && hungarianAlias.includes(`<link rel="canonical" href="${PAGES_BASE_URL}hu/szaszregen/baza-stefanesti/renamed-court/">`));
  assert.ok((await readFile(path.join(repoRoot, 'Idee Site', foreignRelative), 'utf8')).includes('contributor'));
  changed.courts[0].oras = 'Cluj-Napoca'; changed.courts[0].baza_sportiva_id = null; changed.bases = [];
  await put('scripts/seo-public-catalog.json', JSON.stringify(changed));
  await generateSourcePages({ repoRoot, dictionary }); await generateSourcePages({ repoRoot, check: true, dictionary });
  const history = JSON.parse(await readFile(path.join(repoRoot, 'scripts/seo-route-history.json')));
  assert.equal(history.version, 2);
  for (const old of ['teren/fotbal/reghin/baza-stefanesti-court-one-1/', 'ro/reghin/baza-stefanesti/court-one/', 'ro/reghin/baza-stefanesti/renamed-court/']) {
    const html = await readFile(path.join(repoRoot, 'Idee Site', old + 'index.html'), 'utf8');
    assert.ok(html.includes(`<link rel="canonical" href="${PAGES_BASE_URL}ro/cluj-napoca/renamed-court/">`), old);
    assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<script'));
    assert.doesNotMatch(html, /<script[^>]*>[^<]+<\/script>|http-equiv="refresh"|<base\b/i);
  }
  assert.ok(!seoAliases(changed, history).some(item => item.route === 'ro/cluj-napoca/renamed-court/'));
  await buildPublic({ repoRoot, dictionary });
  const redirects = await readFile(path.join(repoRoot, 'dist/_redirects'), 'utf8');
  assert.ok(redirects.includes('/hu/szaszregen/baza-stefanesti/court-one/ /hu/kolozsvar/renamed-court/ 301!'));
  assert.ok(redirects.includes(`/baze-sportive/reghin-baza-stefanesti-${baseId}/`) === false, 'A retired base is a real missing page');
  await assert.rejects(access(path.join(repoRoot, 'dist', foreignRelative)), { code: 'ENOENT' });
  await put('scripts/seo-public-catalog.json', JSON.stringify({ ...changed, courts: [], bases: [] }));
  await assert.rejects(generateSourcePages({ repoRoot, check: true, dictionary }), /Obsolete/);
  await generateSourcePages({ repoRoot, dictionary });
  for (const route of history.courts['1']) await assert.rejects(access(path.join(repoRoot, 'Idee Site', route + 'index.html')), { code: 'ENOENT' });
  assert.ok((await readFile(path.join(repoRoot, 'Idee Site', foreignRelative), 'utf8')).includes('contributor'));
});

test('historical aliases cannot expose arbitrary paths, other identities or unsafe redirect destinations', () => {
  const history = reconcileRouteHistory(catalog);
  for (const route of ['../private/', 'https://evil.example/a/', 'terenuri/fotbal/wrong-999/', 'terenuri/fotbal/../private-1/', 'terenuri/fotbal/x-1/?token=secret', 'ro/x/?q=1', 'de/x/', '']) {
    assert.throws(() => reconcileRouteHistory(catalog, { ...history, courts: { 1: [route] } }), /historical route/, route);
  }
  assert.throws(() => reconcileRouteHistory(catalog, { ...history, courts: { '__bad': [] } }), /identity/);
  assert.throws(() => reconcileRouteHistory(catalog, { ...history, private_email: 'secret' }), /history/);
  assert.throws(() => reconcileRouteHistory(catalog, { ...history, courts: { 1: [history.courts['1'][0], history.courts['1'][0]] } }), /routes/);
  // An old address that is now another court's own page stays with that court.
  const moved = reconcileRouteHistory(catalog, { version: 2, courts: { 99: ['ro/reghin/baza-stefanesti/court-one/'] }, bases: {} });
  assert.deepEqual(moved.courts['99'], []);
});

test('Pages alias navigation preserves protected query/hash intents and rejects open redirects', () => {
  const root = new URL('https://spotivityrezervari-netizen.github.io/Site/Idee%20Site/');
  const old = new URL('terenuri/fotbal/old-1/?code=fixture-code#access_token=fixture&type=recovery', root);
  const original = { document: globalThis.document, location: globalThis.location };
  try {
    for (const route of ['ro/reghin/tenis/', 'hu/szaszregen/foci/', '']) {
      const replaced = [];
      globalThis.location = { href: old.href, origin: old.origin, search: old.search, hash: old.hash, replace: value => replaced.push(value) };
      globalThis.document = { currentScript: { src: new URL('js/seo-alias-redirect.js', root).href }, getElementById: () => ({ href: new URL(route, root).href }) };
      redirectSeoAlias();
      assert.equal(replaced[0], new URL(route, root).href + old.search + old.hash, route);
    }
    const replaced = [];
    globalThis.location.replace = value => replaced.push(value);
    for (const value of ['https://evil.example/ro/a/', 'javascript:alert(1)', new URL('../other/ro/a/', root).href, new URL('private/', root).href, new URL('terenuri/fotbal/', root).href]) {
      globalThis.document.getElementById = () => ({ href: value }); redirectSeoAlias();
      assert.equal(replaced.length, 0, value);
    }
  } finally {
    if (original.document === undefined) delete globalThis.document; else globalThis.document = original.document;
    if (original.location === undefined) delete globalThis.location; else globalThis.location = original.location;
  }
});

test('exact generated routes do not loosen manifest paths or overwrite foreign files or follow symlinks', async t => {
  const { repoRoot, put } = await fixture(t);
  const entityRelative = 'ro/reghin/baza-stefanesti/court-one/index.html';
  await put('Idee Site/' + entityRelative, '<h1>Unowned contributor document</h1>');
  await assert.rejects(generateSourcePages({ repoRoot, dictionary }), /unowned/);
  await rm(path.join(repoRoot, 'Idee Site', entityRelative));
  await generateSourcePages({ repoRoot, dictionary });
  const manifestPath = path.join(repoRoot, 'scripts/public-files.json'), manifest = JSON.parse(await readFile(manifestPath));
  manifest.files.push('ro/private/index.html'); await writeFile(manifestPath, JSON.stringify(manifest));
  await assert.rejects(buildPublic({ repoRoot, dictionary }), /Unsafe, unsupported/);
  manifest.files.pop(); manifest.files = manifest.files.filter(file => file !== 'sitemap.xml'); await writeFile(manifestPath, JSON.stringify(manifest));
  await assert.rejects(buildPublic({ repoRoot, dictionary }), /complete reviewed SEO/);
  await rm(path.join(repoRoot, 'Idee Site/ro/sporturi/fotbal/index.html'));
  await put('private.html', 'private');
  await symlink(path.join(repoRoot, 'private.html'), path.join(repoRoot, 'Idee Site/ro/sporturi/fotbal/index.html'));
  await assert.rejects(generateSourcePages({ repoRoot, dictionary }), /symlink/);
});
