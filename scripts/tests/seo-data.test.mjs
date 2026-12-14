import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { PAGES_BASE_URL, PRODUCTION_BASE_URL } from '../seo-pages.mjs';
const require = createRequire(import.meta.url);
const seo = require('../../Idee Site/js/seo-data.js');
const nodes = graph => graph['@graph'];
const node = (graph, type) => nodes(graph).find(item => [].concat(item['@type']).includes(type));
const photo = 'https://ndubcdwohqzgxpuiowye.supabase.co/storage/v1/object/public/poze_terenuri/a.webp';

test('shared browser and CommonJS helper generate the same public graph', async () => {
  const context = vm.createContext({ window: {}, URL });
  vm.runInContext(await readFile(new URL('../../Idee Site/js/seo-data.js', import.meta.url), 'utf8'), context);
  const input = { baseUrl: PAGES_BASE_URL, kind: 'court', lang: 'hu', route: 'hu/szaszregen/baza/teren-1/', title: 'T', place: { name: 'Teren 1', city: 'Reghin', images: [photo] }, containedIn: { route: 'hu/szaszregen/baza/', name: 'Baza', city: 'Reghin' } };
  assert.equal(context.window.SpotivitySeoData.serialize(context.window.SpotivitySeoData.graphFor(input)), seo.serialize(seo.graphFor(input)));
});

test('the brand graph names the organization, its Instagram and every site language', () => {
  for (const baseUrl of [PAGES_BASE_URL, PRODUCTION_BASE_URL]) {
    const graph = seo.graphFor({ baseUrl, kind: 'home', lang: 'ro', route: '' });
    assert.equal(graph['@context'], 'https://schema.org');
    assert.deepEqual(node(graph, 'Organization'), { '@type': 'Organization', '@id': baseUrl + '#organization', name: 'Spotivity', url: baseUrl,
      sameAs: ['https://www.instagram.com/spotivity.ro/'], logo: { '@type': 'ImageObject', url: baseUrl + 'assets/imagini/spotivity-256.webp', width: 256, height: 256 } });
    assert.deepEqual(node(graph, 'WebSite').inLanguage, ['ro', 'hu', 'en']);
    assert.equal(node(graph, 'WebPage').url, baseUrl);
    assert.equal(node(graph, 'WebPage').name, seo.homeTitle);
    assert.equal(node(graph, 'BreadcrumbList'), undefined);
  }
  const hungarian = seo.graphFor({ baseUrl: PRODUCTION_BASE_URL, kind: 'home', lang: 'hu', route: 'hu/', title: 'Sportpálya-foglalás' });
  assert.equal(node(hungarian, 'WebPage').inLanguage, 'hu');
  assert.equal(node(hungarian, 'WebPage').url, PRODUCTION_BASE_URL + 'hu/');
});

test('listings are collection pages with the visible breadcrumb and FAQ', () => {
  const crumbs = [{ name: 'Főoldal', route: 'hu/' }, { name: 'Marosvásárhely', route: 'hu/marosvasarhely/' }, { name: 'Foci', route: 'hu/marosvasarhely/foci/' }];
  const graph = seo.graphFor({ baseUrl: PRODUCTION_BASE_URL, kind: 'city-sport', lang: 'hu', route: 'hu/marosvasarhely/foci/', title: 'Focipályák', crumbs, faq: [{ question: 'Q?', answer: 'A.' }] });
  assert.equal(node(graph, 'CollectionPage').url, PRODUCTION_BASE_URL + 'hu/marosvasarhely/foci/');
  assert.deepEqual(node(graph, 'BreadcrumbList').itemListElement.map(item => [item.position, item.name, item.item]), crumbs.map((crumb, index) => [index + 1, crumb.name, PRODUCTION_BASE_URL + crumb.route]));
  assert.deepEqual(node(graph, 'FAQPage').mainEntity, [{ '@type': 'Question', name: 'Q?', acceptedAnswer: { '@type': 'Answer', text: 'A.' } }]);
  assert.equal(node(graph, 'FAQPage').inLanguage, 'hu');
  for (const options of [{ crumbs: [{ name: '', route: '' }] }, { route: '../x/' }, { route: 'Ro/' }, { faq: [{ question: 'Q?', answer: '' }] }, { kind: 'unknown' }, { baseUrl: 'https://evil.example/' }]) {
    assert.throws(() => seo.graphFor({ baseUrl: PRODUCTION_BASE_URL, kind: 'city', route: 'ro/reghin/', ...options }), /structured data|Structured data/);
  }
});

test('courts and bases are places with their city, photos, facilities and containing base', () => {
  const graph = seo.graphFor({ baseUrl: PAGES_BASE_URL, kind: 'court', lang: 'ro', route: 'ro/reghin/baza/teren-1/', title: 'Teren 1',
    place: { name: 'Teren 1', city: 'Reghin', images: [photo] }, containedIn: { route: 'ro/reghin/baza/', name: 'Baza', city: 'Reghin' } });
  const court = node(graph, 'Place'), base = node(graph, 'SportsActivityLocation');
  assert.equal(court.url, PAGES_BASE_URL + 'ro/reghin/baza/teren-1/');
  assert.deepEqual(court.address, { '@type': 'PostalAddress', addressLocality: 'Reghin', addressCountry: 'RO' });
  assert.equal(court.image, photo);
  assert.deepEqual(court.containedInPlace, { '@id': PAGES_BASE_URL + 'ro/reghin/baza/#place' });
  assert.equal(base.url, PAGES_BASE_URL + 'ro/reghin/baza/');
  assert.equal(node(graph, 'WebPage').mainEntity['@id'], court['@id']);
  const profile = seo.graphFor({ baseUrl: PAGES_BASE_URL, kind: 'base', route: 'ro/reghin/baza/', place: { name: 'Baza', city: 'Reghin', description: 'Text', images: [photo, photo], features: ['Vestiare', 'Parcare'] } });
  const place = node(profile, 'SportsActivityLocation');
  assert.equal(place.description, 'Text');
  assert.deepEqual(place.image, [photo, photo]);
  assert.deepEqual(place.amenityFeature.map(item => [item['@type'], item.name, item.value]), [['LocationFeatureSpecification', 'Vestiare', true], ['LocationFeatureSpecification', 'Parcare', true]]);
  for (const details of [{ name: '', city: 'Reghin' }, { name: 'X', city: '' }, { name: 'X', city: 'R', images: ['https://evil.example/a.jpg'] }, { name: 'X', city: 'R', images: ['javascript:alert(1)'] }]) {
    assert.throws(() => seo.graphFor({ baseUrl: PAGES_BASE_URL, kind: 'base', route: 'ro/reghin/x/', place: details }), /Structured data/);
  }
});

test('guides are articles published by the organization', () => {
  const graph = seo.graphFor({ baseUrl: PRODUCTION_BASE_URL, kind: 'article', route: 'ro/blog/ghid/', title: 'Ghid', article: { headline: 'Ghid', published: '2026-12-14', description: 'D' } });
  const article = node(graph, 'Article');
  assert.equal(article.datePublished, '2026-12-14');
  assert.equal(article.dateModified, '2026-12-14');
  assert.deepEqual(article.author, { '@id': PRODUCTION_BASE_URL + '#organization' });
  assert.deepEqual(node(graph, 'WebPage').mainEntity, { '@id': article['@id'] });
  assert.throws(() => seo.graphFor({ baseUrl: PRODUCTION_BASE_URL, kind: 'article', route: 'ro/blog/x/', article: { headline: 'X', published: '14.12.2026' } }), /Articles/);
  assert.equal(node(seo.graphFor({ baseUrl: PRODUCTION_BASE_URL, kind: 'about', route: 'ro/povestea-noastra/' }), 'AboutPage').url, PRODUCTION_BASE_URL + 'ro/povestea-noastra/');
});

test('serialization preserves text and JSON quotes while preventing closing-script and line-separator injection', () => {
  const graph = seo.graphFor({ baseUrl: PAGES_BASE_URL, kind: 'base', route: 'ro/reghin/x/', title: '</script><script>alert(1)</script>', place: { name: 'A & "B"\u2028', city: 'Reghin' } });
  const serialized = seo.serialize(graph);
  assert.doesNotMatch(serialized, /<\/script|<script|\u2028/);
  assert.deepEqual(JSON.parse(serialized), graph);
  assert.match(seo.script(graph), /^<script id="spotivity-seo-data" type="application\/ld\+json">/);
});
