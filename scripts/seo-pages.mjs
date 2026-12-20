// Deterministic public pages for Google, in Romanian, Hungarian and English.
// Only allowlisted anonymous catalog fields enter these documents; the booking
// form rereads every court live and rechecks price and availability.
//
// Addresses (see Idee Site/js/entity-paths.js):
//   ""            Romanian home (Idee Site/index.html itself)   hu/, en/  translated homes
//   ro/sporturi/  every sport and court                          ro/sporturi/fotbal/  one sport
//   ro/<city>/    every sport in a city                          ro/<city>/fotbal/    one sport in a city
//   ro/<city>/<base>/        a sports base                       ro/<city>/<base>/<court>/  a court
//   ro/blog/, ro/blog/<guide>/, ro/povestea-noastra/  Romanian content pages
// Old addresses (terenuri/…, teren/…, baze-sportive/…, renamed slugs) answer
// with a one-hop 301 on Netlify and a small noindex page on GitHub Pages.
import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { redirectSeoAlias } from './seo-alias-runtime.mjs';
import { UI, FACILITIES, HOME, LOCALES, SHELL_TEXT, noun, sportPage, sportsPage, cityPage, citySportPage, basePage, courtPage, courtFaq } from './seo-content.mjs';
import { ARTICLES, ABOUT } from './seo-articles.mjs';
const require = createRequire(import.meta.url);
const paths = require('../Idee Site/js/entity-paths.js');
const seoData = require('../Idee Site/js/seo-data.js');

export const PAGES_BASE_URL = 'https://spotivityrezervari-netizen.github.io/Site/Idee%20Site/';
export const PRODUCTION_BASE_URL = 'https://spotivity.ro/';
export const GENERATED_MARKER = '<!-- Spotivity generated public page; edit the shared shell/catalog instead. -->';
export const LANGUAGES = paths.LANGUAGES;
export const SPORTS = Object.freeze(paths.SPORT_VALUES.map(sport => Object.freeze({ sport, slug: paths.sportSlug(sport) })));
// Generated files that are not pages. The pages themselves depend on the catalog.
export const SEO_PATHS = Object.freeze(['js/seo-route-index.js', 'js/seo-alias-redirect.js', 'robots.txt', 'sitemap.xml']);
// Directories whose marked index.html files belong to the generator.
export const MANAGED_DIRECTORIES = Object.freeze(['ro', 'hu', 'en', 'terenuri', 'teren', 'baze-sportive']);
export const FACILITY_KEYS = Object.freeze(Object.keys(FACILITIES));
const STORAGE = 'https://ndubcdwohqzgxpuiowye.supabase.co/storage/v1/object/public/';
const storagePhoto = /^https:\/\/ndubcdwohqzgxpuiowye\.supabase\.co\/storage\/v1\/object\/public\/[A-Za-z0-9_%./-]+$/;
const basePhotoPath = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|jpeg|png|webp|avif|gif)$/;
const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const rowKeys = (row, allowed) => row && typeof row === 'object' && !Array.isArray(row) && Object.keys(row).every(key => allowed.includes(key));
const cleanCity = value => value.trim().replace(/\.+$/, '');
const publicText = (value, max, optional = false) => typeof value === 'string' && value.length <= max && (optional || value.trim().length > 0);
const sortIds = (a, b) => String(a.id).localeCompare(String(b.id), 'en', { numeric: true });
const normalizeSport = value => paths.sportKey(value);
const routeShape = /^(?:(?:ro|hu|en)\/(?:[a-z0-9-]+\/)*)?$/;

// ---------------------------------------------------------------- catalog ---
// Snapshot version 3 (version 2 is still read, without photos or facilities).
export function validateCatalog(catalog) {
  if (!rowKeys(catalog, ['version', 'refreshedAt', 'bases', 'courts']) || ![2, 3].includes(catalog.version) || !Array.isArray(catalog.courts) || !Array.isArray(catalog.bases) || catalog.courts.length > 100000 || catalog.bases.length > 100000 || typeof catalog.refreshedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(catalog.refreshedAt) || !Number.isFinite(Date.parse(catalog.refreshedAt))) {
    throw new Error('Invalid public SEO catalog. Refresh the reviewed public snapshot.');
  }
  const baseIds = new Set();
  const bases = catalog.bases.map(row => {
    if (!rowKeys(row, ['id', 'nume', 'oras', 'descriere', 'poza', 'poza_profil', 'facilitati', 'galerie']) || !paths.validId(row.id) || baseIds.has(String(row.id).toLowerCase()) || !publicText(row.nume, 200) || !publicText(row.oras, 120) || !cleanCity(row.oras) || !paths.citySlug(row.oras) || !(row.descriere === null || publicText(row.descriere, 20000, true))) throw new Error('Invalid or unapproved field in public SEO base snapshot.');
    const id = typeof row.id === 'number' ? row.id : row.id.toLowerCase();
    const ownPhoto = value => value === null || value === undefined ? null : (typeof value === 'string' && basePhotoPath.test(value) && value.split('/')[0] === String(id) ? value : undefined);
    const poza = ownPhoto(row.poza), avatar = ownPhoto(row.poza_profil);
    const facilitati = row.facilitati ?? [], galerie = row.galerie ?? [];
    if (poza === undefined || avatar === undefined || !Array.isArray(facilitati) || facilitati.length > FACILITY_KEYS.length || facilitati.some(key => !FACILITY_KEYS.includes(key)) || new Set(facilitati).size !== facilitati.length
      || !Array.isArray(galerie) || galerie.length > 8 || galerie.some(item => ownPhoto(item) == null) || new Set(galerie).size !== galerie.length) throw new Error('Invalid public SEO base photo or facility.');
    baseIds.add(String(id));
    return { id, nume: row.nume.trim(), oras: cleanCity(row.oras), descriere: row.descriere?.trim() || '', poza, poza_profil: avatar,
      facilitati: FACILITY_KEYS.filter(key => facilitati.includes(key)), galerie: [...galerie] };
  }).sort(sortIds);
  const courtIds = new Set();
  const courts = catalog.courts.map(row => {
    if (!rowKeys(row, ['id', 'nume', 'sport', 'oras', 'pret', 'baza_sportiva_id', 'poza']) || !paths.validId(row.id) || courtIds.has(String(row.id).toLowerCase()) || !publicText(row.nume, 200) || !publicText(row.oras, 120) || !cleanCity(row.oras) || !paths.citySlug(row.oras) || !normalizeSport(row.sport) || !(row.pret === null || typeof row.pret === 'number' && Number.isFinite(row.pret) && row.pret >= 0 && row.pret <= 1000000) || !(row.baza_sportiva_id === null || paths.validId(row.baza_sportiva_id) && baseIds.has(String(row.baza_sportiva_id).toLowerCase()))
      || !(row.poza === undefined || row.poza === null || typeof row.poza === 'string' && row.poza.length <= 600 && storagePhoto.test(row.poza) && !row.poza.includes('..'))) throw new Error('Invalid or unapproved field in public SEO court snapshot.');
    const id = typeof row.id === 'number' ? row.id : row.id.toLowerCase();
    courtIds.add(String(id));
    return { id, nume: row.nume.trim(), sport: normalizeSport(row.sport), oras: cleanCity(row.oras), pret: row.pret, baza_sportiva_id: row.baza_sportiva_id === null ? null : String(row.baza_sportiva_id).toLowerCase(), poza: row.poza ?? null };
  }).sort(sortIds);
  return { version: 3, refreshedAt: catalog.refreshedAt, bases, courts };
}

// ----------------------------------------------------------------- routes ---
function unique(candidate, used) {
  let value = candidate, counter = 2;
  while (used.has(value)) value = `${candidate.slice(0, 56).replace(/-+$/g, '')}-${counter++}`;
  used.add(value);
  return value;
}
const perLanguage = make => Object.fromEntries(LANGUAGES.map(language => [language, make(language)]));
// Every public address of the catalog, in all three languages.
export function assignRoutes(input) {
  const catalog = validateCatalog(input);
  const cities = new Map();
  const cityFor = name => {
    const key = paths.citySlug(name);
    if (!cities.has(key)) cities.set(key, { key, name, courts: [], bases: [], slugs: new Set() });
    return cities.get(key);
  };
  for (const base of catalog.bases) cityFor(base.oras).bases.push(base);
  for (const court of catalog.courts) cityFor(court.oras).courts.push(court);
  const baseSlugs = new Map(), courtSlugs = new Map();
  for (const base of catalog.bases) baseSlugs.set(String(base.id), unique(paths.entitySlug(base.nume, 'base'), cityFor(base.oras).slugs));
  for (const court of catalog.courts.filter(court => court.baza_sportiva_id === null)) courtSlugs.set(String(court.id), unique(paths.entitySlug(court.nume, 'court'), cityFor(court.oras).slugs));
  for (const base of catalog.bases) {
    const used = new Set();
    for (const court of catalog.courts.filter(court => court.baza_sportiva_id === String(base.id))) courtSlugs.set(String(court.id), unique(paths.entitySlug(court.nume, 'court'), used));
  }
  const basesById = new Map(catalog.bases.map(base => [String(base.id), base]));
  const routes = { courts: {}, bases: {}, cities: {} };
  for (const base of catalog.bases) routes.bases[String(base.id)] = perLanguage(language => `${paths.cityPath(base.oras, language)}${baseSlugs.get(String(base.id))}/`);
  for (const court of catalog.courts) {
    const base = basesById.get(court.baza_sportiva_id);
    routes.courts[String(court.id)] = perLanguage(language => `${base ? routes.bases[String(base.id)][language] : paths.cityPath(court.oras, language)}${courtSlugs.get(String(court.id))}/`);
  }
  for (const city of [...cities.values()].sort((a, b) => a.key.localeCompare(b.key, 'en'))) {
    if (!city.courts.length && !city.bases.length) continue;
    const sports = {};
    for (const sport of paths.SPORT_VALUES) if (city.courts.some(court => court.sport === sport)) sports[sport] = perLanguage(language => paths.citySportPath(sport, city.name, language));
    const coordinates = paths.cityCoordinates(city.name);
    routes.cities[city.key] = { names: perLanguage(language => paths.cityName(city.name, language)), routes: perLanguage(language => paths.cityPath(city.name, language)), sports, ...(coordinates || {}) };
  }
  return { catalog, routes, cities, basesById };
}

// The fixed pages and the catalog pages, without their HTML.
function pageModel(input) {
  const { catalog, routes, cities, basesById } = assignRoutes(input);
  const pages = [];
  const group = (kind, routesByLanguage, details = {}) => {
    for (const language of Object.keys(routesByLanguage)) pages.push({ kind, language, route: routesByLanguage[language], alternates: routesByLanguage, ...details });
  };
  group('home', { hu: paths.homePath('hu'), en: paths.homePath('en') }, { alternatesWithRomanianHome: true });
  group('catalog', perLanguage(paths.sportsPath));
  for (const sport of paths.SPORT_VALUES) group('sport', perLanguage(language => paths.sportPath(sport, language)), { sport });
  for (const city of cities.values()) {
    const entry = routes.cities[city.key];
    if (!entry) continue;
    if (city.courts.length) group('city', entry.routes, { city });
    for (const sport of Object.keys(entry.sports)) group('city-sport', entry.sports[sport], { city, sport });
  }
  for (const base of catalog.bases) group('base', routes.bases[String(base.id)], { base });
  for (const court of catalog.courts) group('court', routes.courts[String(court.id)], { court, base: basesById.get(court.baza_sportiva_id) || null });
  pages.push({ kind: 'blog', language: 'ro', route: 'ro/blog/', alternates: { ro: 'ro/blog/' } });
  for (const article of ARTICLES) pages.push({ kind: 'article', language: 'ro', route: `ro/blog/${article.slug}/`, alternates: { ro: `ro/blog/${article.slug}/` }, article });
  pages.push({ kind: 'about', language: 'ro', route: `ro/${ABOUT.slug}/`, alternates: ABOUT.draft ? {} : { ro: `ro/${ABOUT.slug}/` }, draft: ABOUT.draft });
  const seen = new Set();
  for (const page of pages) {
    if (!routeShape.test(page.route) || page.route.length > 240 || seen.has(page.route) || page.route === '') throw new Error(`Duplicate or invalid public route: ${page.route}`);
    seen.add(page.route);
  }
  return { catalog, routes, cities, basesById, pages, pageRoutes: seen };
}

// -------------------------------------------------------- history/aliases ---
const legacyRoute = {
  courts: /^(?:teren\/(?:fotbal|baschet|tenis|volei|tenis-de-picior)\/(?:[a-z0-9-]+\/)?[a-z0-9-]+|terenuri\/(?:fotbal|baschet|tenis|volei|tenis-de-picior)\/[a-z0-9-]+)\/$/,
  bases: /^baze-sportive\/[a-z0-9-]+\/$/
};
// History keeps every reviewed address of a court or base, so that renamed
// slugs and the old URL scheme keep working as 301s to the current address.
export function reconcileRouteHistory(input, history = { version: 2, courts: {}, bases: {} }) {
  const { routes } = assignRoutes(input);
  if (!rowKeys(history, ['version', 'courts', 'bases']) || ![1, 2].includes(history.version)) throw new Error('Invalid SEO route history.');
  const result = { version: 2, courts: {}, bases: {} }, occupied = new Map(), owners = new Map();
  for (const kind of ['courts', 'bases']) for (const [id, byLanguage] of Object.entries(routes[kind])) for (const route of Object.values(byLanguage)) owners.set(route, `${kind}:${id}`);
  for (const kind of ['courts', 'bases']) {
    if (!history[kind] || Array.isArray(history[kind]) || typeof history[kind] !== 'object' || Object.keys(history[kind]).length > 200000) throw new Error('Invalid SEO route history identities.');
    const combined = new Set([...Object.keys(history[kind]), ...Object.keys(routes[kind])]);
    for (const id of [...combined].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))) {
      if (paths.normalizedId(id) !== id) throw new Error('Invalid SEO route history identity.');
      const previous = history[kind][id] ?? [];
      if (!Array.isArray(previous) || previous.length > 1000 || new Set(previous).size !== previous.length) throw new Error('Invalid SEO route history routes.');
      const current = routes[kind][id] ? Object.values(routes[kind][id]) : [];
      // An old address that is now another court's or base's own address belongs to it.
      const all = [...new Set([...previous.filter(route => !owners.has(route) || owners.get(route) === `${kind}:${id}`), ...current])].sort();
      for (const route of all) {
        const legacy = legacyRoute[kind].test(route);
        if (typeof route !== 'string' || route.length > 240 || (legacy ? !route.endsWith(`-${id}/`) : !routeShape.test(route) || route === '') || occupied.has(route)) throw new Error('Unsafe or duplicate SEO historical route.');
        occupied.set(route, `${kind}:${id}`);
      }
      result[kind][id] = all;
    }
  }
  return result;
}
// Old listing addresses of the previous scheme, for the current listings.
function legacyListingAliases(model) {
  const aliases = [{ route: 'terenuri/', target: paths.sportsPath('ro') }, { route: 'ro/', target: '' }];
  for (const sport of paths.SPORT_VALUES) aliases.push({ route: `terenuri/${paths.sportSlug(sport)}/`, target: paths.sportPath(sport, 'ro') });
  for (const entry of Object.values(model.routes.cities)) {
    for (const [sport, routesByLanguage] of Object.entries(entry.sports)) aliases.push({ route: `terenuri/${paths.sportSlug(sport)}/${paths.citySlug(entry.names.ro)}/`, target: routesByLanguage.ro });
  }
  return aliases;
}
export function seoAliases(input, history) {
  const model = pageModel(input), reviewed = reconcileRouteHistory(model.catalog, history);
  const aliases = legacyListingAliases(model).map(alias => ({ ...alias, language: 'ro' }));
  for (const kind of ['courts', 'bases']) {
    for (const [id, all] of Object.entries(reviewed[kind])) {
      const current = model.routes[kind][id];
      if (!current) continue;
      for (const route of all) {
        const language = legacyRoute[kind].test(route) ? 'ro' : paths.languageOf(route);
        if (route === current[language] || Object.values(current).includes(route)) continue;
        aliases.push({ route, target: current[language], language });
      }
    }
  }
  // A current page always wins over an old address that now belongs to it.
  const taken = new Set(model.pageRoutes), result = [];
  for (const alias of aliases.sort((a, b) => a.route.localeCompare(b.route, 'en'))) {
    if (taken.has(alias.route)) continue;
    taken.add(alias.route);
    result.push(alias);
  }
  return result;
}
export function seoPaths(input, history) {
  const model = pageModel(input);
  return [...SEO_PATHS, ...model.pages.map(page => page.route + 'index.html'), ...seoAliases(model.catalog, history).map(alias => alias.route + 'index.html')];
}
export function netlifyAliasRedirects(catalog, history) {
  return seoAliases(catalog, history).flatMap(({ route, target }) => [`/${route} /${target} 301!`, `/${route.slice(0, -1)} /${target} 301!`]).join('\n') + '\n';
}

export async function readReviewedFile(root, relative) {
  let location = path.resolve(root);
  const parts = relative.split('/');
  const rootStat = await lstat(location);
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) throw new Error('SEO root must be a real directory.');
  for (let index = 0; index < parts.length; index++) {
    if (!parts[index] || parts[index] === '.' || parts[index] === '..') throw new Error('Invalid reviewed SEO input path.');
    location = path.join(location, parts[index]);
    const stat = await lstat(location);
    if (stat.isSymbolicLink() || (index < parts.length - 1 ? !stat.isDirectory() : !stat.isFile())) throw new Error(`SEO input must have no symlink components: ${relative}`);
  }
  const handle = await open(location, constants.O_RDONLY | constants.O_NOFOLLOW);
  try { return await handle.readFile('utf8'); } finally { await handle.close(); }
}

// ------------------------------------------------------------------ shell ---
// Only balanced, explicitly labelled homepage sections may be changed. Keep the
// shared app modals and auxiliary public directories required by its bootstrap.
function sportSections(template) {
  const sections = [], stack = [];
  const expression = /<\/?section\b[^>]*>/gi;
  let match;
  while ((match = expression.exec(template))) {
    if (/^<\/section/i.test(match[0])) {
      const section = stack.pop();
      if (!section) throw new Error('Unbalanced section in SEO template.');
      if (section.sport || section.homeIntro) sections.push({ ...section, end: expression.lastIndex });
    } else stack.push({ start: match.index, sport: match[0].match(/\bdata-home-sport="([^"]+)"/)?.[1], homeIntro: /\bdata-home-intro(?=[\s=>])/.test(match[0]) });
  }
  if (stack.length || sections.filter(section => section.sport).length !== SPORTS.length || sections.filter(section => section.homeIntro).length > 1 || SPORTS.some(({ sport }) => sections.filter(section => section.sport === sport).length !== 1)) throw new Error('SEO template must contain exactly the five reviewed sport sections and at most one homepage introduction.');
  return sections;
}
function withoutSections(template, sections) {
  for (const section of [...sections].sort((a, b) => b.start - a.start)) template = template.slice(0, section.start) + template.slice(section.end);
  return template;
}
// The Romanian home links to Romanian pages; the same shell in another
// language links to that language's version of each fixed page.
function fixedLinkMap(language) {
  const map = new Map([['./', language === 'ro' ? './' : paths.homePath(language)], [paths.sportsPath('ro'), paths.sportsPath(language)]]);
  for (const sport of paths.SPORT_VALUES) map.set(paths.sportPath(sport, 'ro'), paths.sportPath(sport, language));
  return map;
}
function localize(html, language, dictionary) {
  html = html.replace(/<html\b[^>]*>/i, opening => /\blang="/.test(opening) ? opening.replace(/\blang="[^"]*"/, `lang="${language}"`) : opening.replace(/>$/, ` lang="${language}">`));
  if (language !== 'ro') {
    const words = dictionary?.[language] || {};
    html = html.replace(/(<([a-z][a-z0-9]*)\b[^>]*\sdata-i18n="([^"]+)"[^>]*>)([^<]*)(<\/\2>)/gi, (whole, opening, _tag, key, _text, closing) => typeof words[key] === 'string' && !/[<>]/.test(words[key]) ? `${opening}${words[key]}${closing}` : whole);
    html = html.replace(/<[^>]*\sdata-i18n-placeholder="([^"]+)"[^>]*>/gi, (tag, key) => typeof words[key] === 'string' ? tag.replace(/\splaceholder="[^"]*"/, ` placeholder="${escape(words[key])}"`) : tag);
    const shell = SHELL_TEXT[language];
    html = html.replace(/\s(aria-label|title|placeholder)="([^"]*)"/g, (whole, attribute, value) => Object.hasOwn(shell, value) ? ` ${attribute}="${escape(shell[value])}"` : whole);
    html = html.replace(/>([^<>]+)</g, (whole, value) => {
      const trimmed = value.trim();
      return trimmed && Object.hasOwn(shell, trimmed) ? `>${value.replace(trimmed, escape(shell[trimmed]))}<` : whole;
    });
    // Romanian-only links (the guides) are left out of other languages.
    html = html.replace(/<li\b[^>]*\bdata-ro-only\b[^>]*>[\s\S]*?<\/li>/gi, '').replace(/<a\b[^>]*\bdata-ro-only\b[^>]*>[\s\S]*?<\/a>/gi, '');
  }
  const links = fixedLinkMap(language);
  return html.replace(/\b(href|action)="([^"]*)"/g, (whole, name, value) => links.has(value) ? `${name}="${links.get(value)}"` : whole);
}
// The language links of the shell (menu, header, footer) point to this page's
// own versions; a language without a version goes to that language's home.
function languageLinks(html, page) {
  return html.replace(/<a\b[^>]*\bdata-language-link="(ro|hu|en)"[^>]*>/g, (tag, language) => {
    const target = page.alternates?.[language] ?? (language === 'ro' && page.alternatesWithRomanianHome ? '' : paths.homePath(language));
    let result = tag.replace(/\shref="[^"]*"/, ` href="${target === '' ? './' : escape(target)}"`).replace(/\saria-current="[^"]*"/, '');
    if (language === page.language) result = result.replace(/>$/, ' aria-current="true">');
    return result;
  });
}
function alternateLinks(baseUrl, page) {
  const entries = Object.entries(page.alternates || {});
  if (page.alternatesWithRomanianHome) entries.unshift(['ro', '']);
  if (entries.length < 2) return '';
  const ordered = LANGUAGES.filter(language => entries.some(([key]) => key === language)).map(language => [language, entries.find(([key]) => key === language)[1]]);
  const romanian = ordered.find(([language]) => language === 'ro')?.[1] ?? ordered[0][1];
  return [...ordered, ['x-default', romanian]].map(([language, route]) => `<link rel="alternate" hreflang="${language}" href="${escape(new URL(route, baseUrl).href)}">`).join('');
}
// 1200x630 social preview (Facebook, WhatsApp, X).
const SOCIAL_IMAGE = 'assets/imagini/spotivity-og.jpg';
function metadata(html, { baseUrl, title, description, route, language, alternates, robots, image, imageAlt }) {
  const canonical = new URL(route, baseUrl).href;
  const social = image || new URL(SOCIAL_IMAGE, baseUrl).href;
  html = html.replace(/<title>[^<]*<\/title>/i, () => `<title>${escape(title)}</title>`);
  const replacements = new Map([['name="description"', description], ['property="og:title"', title], ['property="og:description"', description], ['property="og:url"', canonical], ['property="og:image"', social], ['property="og:locale"', LOCALES[language]]]);
  for (const [attribute, value] of replacements) {
    const expression = new RegExp(`<meta\\s+${attribute}\\s+content="[^"]*"\\s*\\/?>`, 'i');
    if (!expression.test(html)) throw new Error(`SEO template is missing ${attribute}.`);
    html = html.replace(expression, () => `<meta ${attribute} content="${escape(value)}">`);
  }
  for (const [attribute, value] of [['name="twitter:title"', title], ['name="twitter:description"', description], ['name="twitter:image"', social]]) {
    html = html.replace(new RegExp(`<meta\\s+${attribute}\\s+content="[^"]*"\\s*\\/?>`, 'i'), () => `<meta ${attribute} content="${escape(value)}">`);
  }
  if (image) {
    // A page photo has its own size: the default image dimensions no longer apply.
    html = html.replace(/<meta\s+property="og:image:(?:width|height)"\s+content="[^"]*"\s*\/?>/gi, '');
    html = html.replace(/(<meta\s+property="og:image:alt"\s+content=")[^"]*("\s*\/?>)/i, (_, start, end) => `${start}${escape(imageAlt || title)}${end}`);
  } else if (language !== 'ro') {
    html = html.replace(/(<meta\s+property="og:image:alt"\s+content=")[^"]*("\s*\/?>)/i, (_, start, end) => `${start}${escape(HOME[language].title)}${end}`);
  }
  if (robots) html = html.replace(/<meta name="robots" content="[^"]*">/i, `<meta name="robots" content="${robots}">`);
  if (!/<link rel="canonical" href="[^"]*"\s*\/?>/i.test(html)) throw new Error('SEO template is missing its canonical link.');
  html = html.replace(/<link rel="alternate" hreflang="[^"]*" href="[^"]*">/gi, '');
  return html.replace(/<link rel="canonical" href="[^"]*"\s*\/?>/i, () => `<link rel="canonical" href="${escape(canonical)}">${alternates}`);
}
function structuredData(html, options) {
  const expression = /<script\b(?=[^>]*\bid=["']spotivity-seo-data["'])[^>]*>[\s\S]*?<\/script\s*>/gi;
  const blocks = [...html.matchAll(expression)];
  const opening = blocks[0]?.[0].split('>')[0] || '';
  if (blocks.length !== 1 || !/\btype=["']application\/ld\+json["']/i.test(opening) || /\bsrc\s*=/i.test(opening)) throw new Error('SEO template must contain exactly one inline application/ld+json block with id spotivity-seo-data.');
  return html.replace(expression, () => seoData.script(seoData.graphFor(options)));
}
// The Romanian home is the hand-maintained index.html: it must already carry
// the language alternates and the home structured data of its deployment.
export function homeAlternates(baseUrl) {
  return alternateLinks(baseUrl, { alternates: { hu: 'hu/', en: 'en/' }, alternatesWithRomanianHome: true });
}
export function productionHome(html) {
  const source = html;
  html = html.replace(/(<link rel="canonical" href=")[^"]*(")/i, `$1${PRODUCTION_BASE_URL}$2`).replace(/(<meta property="og:url" content=")[^"]*(")/i, `$1${PRODUCTION_BASE_URL}$2`).replace(/(<meta property="og:image" content=")[^"]*(")/i, `$1${new URL(SOCIAL_IMAGE, PRODUCTION_BASE_URL).href}$2`).replace(/(<meta name="twitter:image" content=")[^"]*(")/i, `$1${new URL(SOCIAL_IMAGE, PRODUCTION_BASE_URL).href}$2`);
  html = html.replace(/<link rel="alternate" hreflang="[^"]*" href="[^"]*">/gi, '');
  html = html.replace(/(<link rel="canonical" href="[^"]*">)/i, `$1${homeAlternates(PRODUCTION_BASE_URL)}`);
  if (html === source && !html.includes(PRODUCTION_BASE_URL)) throw new Error('Home template has no canonical link.');
  return structuredData(html, { baseUrl: PRODUCTION_BASE_URL, kind: 'home', lang: 'ro', route: '' });
}
export function assertHomeTemplate(template) {
  if (!template.includes(homeAlternates(PAGES_BASE_URL))) throw new Error('Idee Site/index.html must contain the language alternates: ' + homeAlternates(PAGES_BASE_URL));
  const expected = seoData.script(seoData.graphFor({ baseUrl: PAGES_BASE_URL, kind: 'home', lang: 'ro', route: '', title: HOME.ro.title }));
  if (!template.includes(expected)) throw new Error('Idee Site/index.html structured data is stale. Expected: ' + expected);
}

// --------------------------------------------------------------- markup ---
const link = (route, label, attributes = '') => `<a href="${route === '' ? './' : escape(route)}"${attributes}>${escape(label)}</a>`;
function breadcrumb(crumbs, language) {
  return `<nav class="category-breadcrumb" aria-label="${escape(UI[language].breadcrumb)}">${crumbs.map(({ route, name, attributes }, index) => index === crumbs.length - 1 ? `<span aria-current="page">${escape(name)}</span>` : link(route, name, attributes)).join(' ')}</nav>`;
}
const faqSection = (faq, heading) => faq?.length ? `<section class="category-faq" aria-labelledby="faq-title"><h2 id="faq-title">${escape(heading)}</h2>${faq.map(item => `<details><summary>${escape(item.question)}</summary><p>${escape(item.answer)}</p></details>`).join('')}</section>` : '';
const linkList = (items, heading, id) => items.length ? `<nav class="category-cities" aria-labelledby="${id}"><h2 id="${id}">${escape(heading)}</h2><ul>${items.map(item => `<li>${link(item.route, item.label)}</li>`).join('')}</ul></nav>` : '';
const related = (items, label) => items.length ? `<nav class="category-related" aria-label="${escape(label)}">${items.map(item => link(item.route, item.label)).join(' ')}</nav>` : '';
const money = (value, language) => new Intl.NumberFormat({ ro: 'ro-RO', hu: 'hu-HU', en: 'en-GB' }[language]).format(value);
const basePhotoUrl = value => value ? STORAGE + 'poze_baze_sportive/' + value : '';
// Search results show about 60 characters of a title and 160 of a description. Long base,
// court or city names would push the important part out, so the optional words go first.
const TITLE_MAX = 60, DESCRIPTION_MAX = 160;
const cut = (value, max) => value.length <= max ? value : value.slice(0, value.lastIndexOf(' ', max - 1)).replace(/[\s,;:–-]+$/, '') + '…';
// A title is never cut: it would lose the city or the sport. Only optional words go.
export function fitTitle(title, optional = []) {
  for (const words of [...optional, ' – Rezervări online', ' | Online foglalás', ' – book online', ' | Spotivity']) {
    if (title.length <= TITLE_MAX) break;
    if (words) title = title.replace(words, '');
  }
  return title;
}
export function fitDescription(description) {
  if (description.length > DESCRIPTION_MAX) description = description.replace(/ \([^)]*\)/, '');
  if (description.length > DESCRIPTION_MAX) description = description.replace(/ (?:pe Spotivity|a Spotivityn|on Spotivity)(?=[.,])/, '');
  return cut(description, DESCRIPTION_MAX);
}

export function generateSeoFiles({ template, catalog: input, routeHistory, baseUrl = PAGES_BASE_URL, dictionary }) {
  if (![PAGES_BASE_URL, PRODUCTION_BASE_URL].includes(baseUrl)) throw new Error('Unreviewed SEO deployment origin.');
  assertHomeTemplate(template);
  const model = pageModel(input), { catalog, routes, basesById } = model;
  const sections = sportSections(template), files = new Map();
  const stripped = withoutSections(template, sections);
  const cityName = (value, language) => paths.cityName(value, language);
  const sportLabel = (sport, language) => paths.sportName(sport, language);
  const snapshotNote = language => `<p class="category-catalog-note">${escape(UI[language].priceNote(catalog.refreshedAt.slice(0, 10)))}</p>`;
  const courtRoute = (court, language) => routes.courts[String(court.id)][language];
  const baseRoute = (base, language) => routes.bases[String(base.id)][language];
  const cityEntry = name => routes.cities[paths.citySlug(name)];

  function courtCards(courts, language) {
    return courts.map(court => {
      const base = basesById.get(court.baza_sportiva_id), city = cityName(court.oras, language);
      const place = base ? `${base.nume}, ${city}` : city;
      const photo = court.poza ? `<img class="home-court-photo" src="${escape(court.poza)}" alt="${escape(UI[language].photoAlt(court.nume, court.sport, place))}" width="240" height="160" loading="lazy" decoding="async">` : '';
      const price = court.pret === null ? '' : `<span class="home-court-price">${escape(money(court.pret, language))} ${escape(UI[language].perHour)}</span>`;
      return `<a href="${escape(courtRoute(court, language))}" class="home-court-card" data-entity-court-id="${escape(court.id)}" data-seo-court-id="${escape(court.id)}" data-city="${escape(court.oras)}" aria-label="${escape(UI[language].courtCard(court.nume, court.sport, place))}">${photo}<span class="home-court-details"><strong>${escape(court.nume)}</strong><span class="home-court-meta">${escape(sportLabel(court.sport, language))} · ${escape(place)}</span>${price}</span></a>`;
    }).join('\n');
  }
  // City chooser of a sport page: filters in place (sport) or opens the other city's page (city-sport).
  function cityToolbar(sport, language, currentCity) {
    const entries = Object.values(routes.cities).filter(entry => entry.sports[sport]).sort((a, b) => a.names[language].localeCompare(b.names[language], language));
    if (!entries.length) return '';
    const count = entry => catalog.courts.filter(court => court.sport === sport && paths.citySlug(court.oras) === paths.citySlug(entry.names.ro)).length;
    const options = [`<option value="" data-href="${escape(paths.sportPath(sport, language))}">${escape(UI[language].allCities)}</option>`, ...entries.map(entry => {
      const key = paths.citySlug(entry.names.ro);
      const coordinates = Number.isFinite(entry.lat) ? ` data-lat="${entry.lat}" data-lon="${entry.lon}"` : '';
      return `<option value="${escape(key)}" data-city="${escape(entry.names.ro)}" data-href="${escape(entry.sports[sport][language])}"${coordinates}${currentCity && key === paths.citySlug(currentCity) ? ' selected' : ''}>${escape(entry.names[language])} (${count(entry)})</option>`;
    })].join('');
    return `<div class="category-toolbar" data-city-chooser="${currentCity ? 'navigate' : 'filter'}" data-sport="${escape(sport)}"><label for="category-city">${escape(UI[language].city)}</label><select id="category-city">${options}</select><button type="button" class="category-near-me" data-near-me><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.3-7-11.5a7 7 0 0 1 14 0C19 14.7 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg><span>${escape(UI[language].nearMe)}</span></button><p class="category-toolbar-status" role="status" data-city-status></p></div>`;
  }
  // Category page built on the shell's own sport section (photo, list strip).
  function sportListing(sport, language, { heading, intro, courts, city }) {
    const source = sections.find(section => section.sport === sport);
    let section = template.slice(source.start, source.end);
    section = section.replace(/<h[12]\b([^>]*)>[^<]*<\/h[12]>/i, (_, attributes) => `<h1${attributes.replace(/\sdata-i18n="[^"]*"/gi, '')}>${escape(heading)}</h1>`);
    section = section.replace(/(<\/h1>\s*<\/div>)/, (_, opening) => `${opening}\n<p class="category-intro">${escape(intro)}</p>`);
    // The homepage link to this page becomes the date-and-time chooser of the live list.
    section = section.replace(/<a\b([^>]*\bclass="[^"]*\bhome-reserve-button\b[^"]*"[^>]*)>[\s\S]*?<\/a>/i, (_, attributes) => `<button type="button" class="card-sport home-reserve-button" data-sport="${escape(sport)}" aria-haspopup="dialog">${escape(UI[language].dateTime)}</button>`);
    section = section.replace(/\bloading="lazy"/, 'loading="eager" fetchpriority="high"');
    section = section.replace(/\balt=""/, `alt="${escape(heading)}"`);
    const strip = /(<div\b[^>]*\bdata-home-courts="[^"]+"[^>]*>)[\s\S]*?(<\/div>)/;
    if (!strip.test(section)) throw new Error(`Missing public court strip: ${sport}`);
    section = section.replace(strip, (_, opening, closing) => `${opening.replace(/aria-busy="true"/, 'aria-busy="false"').replace(/aria-label="[^"]*"/, `aria-label="${escape(heading)}"`)}${courts.length ? courtCards(courts, language) : `<p class="home-discovery-message">${escape(UI[language].noCourts)}</p>`}${closing}${snapshotNote(language)}`);
    // Inside the cards area (grid row 2), so the chooser sits right above the cards it filters.
    section = section.replace(/(<div class="home-courts-wrap">)/, `$1${cityToolbar(sport, language, city)}`);
    return section;
  }
  function render(page) {
    const { language } = page, ui = UI[language];
    const home = { name: ui.home, route: language === 'ro' ? '' : paths.homePath(language) };
    // A city crumb links only to a generated city page.
    const cityCrumb = (entry, name) => model.pageRoutes.has(entry.routes[language]) ? [{ name, route: entry.routes[language] }] : [];
    let shell = page.kind === 'home' ? template : stripped, body = '', crumbs = [], data = {}, title, description, robots, image, imageAlt, bodyAttribute = '';
    if (page.kind === 'home') {
      ({ title, description } = HOME[language]);
    } else if (page.kind === 'catalog') {
      const cities = Object.values(routes.cities).filter(entry => Object.keys(entry.sports).length).map(entry => entry.names[language]);
      const copy = sportsPage(language, { total: catalog.courts.length, cities });
      ({ title, description } = copy);
      crumbs = [home, { name: ui.sports, route: page.route }];
      const groups = paths.SPORT_VALUES.map(sport => {
        const courts = catalog.courts.filter(court => court.sport === sport), id = `catalog-${paths.sportSlug(sport)}`;
        return `<section class="catalog-sport" aria-labelledby="${id}"><h2 id="${id}">${link(paths.sportPath(sport, language), sportPage(sport, language).heading)}</h2><div class="entity-courts">${courts.length ? courtCards(courts, language) : `<p>${escape(ui.noCourts)}</p>`}</div></section>`;
      }).join('');
      const cityLinks = linkList(Object.values(routes.cities).filter(entry => Object.keys(entry.sports).length).sort((a, b) => a.names[language].localeCompare(b.names[language], language)).map(entry => ({ route: entry.routes[language], label: entry.names[language] })), ui.citiesList, 'catalog-cities-title');
      const faq = sportPage('Fotbal', language).faq.slice(0, 3).map((item, index) => index === 0 ? { ...item, question: { ro: 'Cum rezerv un teren de sport pe Spotivity?', hu: 'Hogyan foglalhatok sportpályát a Spotivityn?', en: 'How do I book a sports court on Spotivity?' }[language] } : item);
      body = `${breadcrumb(crumbs, language)}<section class="entity-page" aria-labelledby="entity-title"><p class="entity-eyebrow">${escape(copy.eyebrow)}</p><h1 id="entity-title">${escape(copy.heading)}</h1><p class="entity-intro">${escape(copy.intro)}</p><button type="button" class="home-reserve-button" data-search-target aria-haspopup="dialog" aria-controls="modal-cautare-terenuri">${escape(SHELL_TEXT[language]?.['Caută un teren'] || 'Caută un teren')}</button>${groups}${cityLinks}${snapshotNote(language)}</section>${faqSection(faq, ui.faq)}`;
      data = { faq };
      bodyAttribute = ' data-category-catalog="true"';
    } else if (page.kind === 'sport') {
      const copy = sportPage(page.sport, language), courts = catalog.courts.filter(court => court.sport === page.sport);
      ({ title, description } = copy);
      crumbs = [home, { name: ui.sports, route: paths.sportsPath(language) }, { name: copy.heading, route: page.route }];
      const cities = Object.values(routes.cities).filter(entry => entry.sports[page.sport]).sort((a, b) => a.names[language].localeCompare(b.names[language], language));
      body = breadcrumb(crumbs, language) + sportListing(page.sport, language, { heading: copy.heading, intro: copy.intro, courts })
        + linkList(cities.map(entry => ({ route: entry.sports[page.sport][language], label: `${entry.names[language]} (${catalog.courts.filter(court => court.sport === page.sport && paths.citySlug(court.oras) === paths.citySlug(entry.names.ro)).length})` })), ui.byCity(page.sport), 'category-cities-title')
        + faqSection(copy.faq, ui.faq)
        + related(paths.SPORT_VALUES.filter(other => other !== page.sport).map(other => ({ route: paths.sportPath(other, language), label: sportPage(other, language).heading })), ui.otherSports);
      data = { faq: copy.faq };
      bodyAttribute = ` data-category-sport="${escape(page.sport)}"`;
    } else if (page.kind === 'city') {
      const entry = cityEntry(page.city.name), city = entry.names[language], courts = page.city.courts;
      const sports = paths.SPORT_VALUES.filter(sport => entry.sports[sport]).map(sport => ({ sport, count: courts.filter(court => court.sport === sport).length }));
      const bases = page.city.bases.filter(base => catalog.courts.some(court => court.baza_sportiva_id === String(base.id)));
      const prices = courts.map(court => court.pret).filter(price => price !== null);
      const copy = cityPage(language, { city, sports, bases: bases.map(base => base.nume), total: courts.length, prices });
      ({ title, description } = copy);
      crumbs = [home, { name: city, route: page.route }];
      const groups = sports.map(({ sport }) => {
        const id = `city-${paths.sportSlug(sport)}`;
        return `<section class="catalog-sport" aria-labelledby="${id}"><h2 id="${id}">${link(entry.sports[sport][language], citySportPage(sport, language, { city, count: 1, bases: [], prices: [], otherSports: [] }).heading)}</h2><div class="entity-courts">${courtCards(courts.filter(court => court.sport === sport), language)}</div></section>`;
      }).join('');
      const baseLinks = linkList(bases.map(base => ({ route: baseRoute(base, language), label: base.nume })), ui.basesInCity(city), 'city-bases-title');
      body = `${breadcrumb(crumbs, language)}<section class="entity-page" aria-labelledby="entity-title"><p class="entity-eyebrow">${escape(ui.sportsInCity(city))}</p><h1 id="entity-title">${escape(copy.heading)}</h1><p class="entity-intro">${escape(copy.intro)}</p>${groups}${baseLinks}${snapshotNote(language)}</section>${faqSection(copy.faq, ui.faq)}${related([{ route: paths.sportsPath(language), label: ui.allSportsCta }], ui.related)}`;
      data = { faq: copy.faq };
      bodyAttribute = ` data-category-city="${escape(page.city.name)}"`;
    } else if (page.kind === 'city-sport') {
      const entry = cityEntry(page.city.name), city = entry.names[language];
      const courts = page.city.courts.filter(court => court.sport === page.sport);
      const bases = [...new Set(courts.map(court => basesById.get(court.baza_sportiva_id)?.nume).filter(Boolean))];
      const prices = courts.map(court => court.pret).filter(price => price !== null);
      const otherSports = paths.SPORT_VALUES.filter(sport => sport !== page.sport && entry.sports[sport]);
      const copy = citySportPage(page.sport, language, { city, count: courts.length, bases, prices, otherSports });
      ({ title, description } = copy);
      crumbs = [home, { name: city, route: entry.routes[language] }, { name: paths.sportName(page.sport, language), route: page.route }];
      const otherCities = Object.values(routes.cities).filter(other => other !== entry && other.sports[page.sport]).sort((a, b) => a.names[language].localeCompare(b.names[language], language));
      const baseList = page.city.bases.filter(base => courts.some(court => court.baza_sportiva_id === String(base.id)));
      body = breadcrumb(crumbs, language) + sportListing(page.sport, language, { heading: copy.heading, intro: copy.intro, courts, city: page.city.name })
        + linkList(baseList.map(base => ({ route: baseRoute(base, language), label: base.nume })), ui.basesInCity(city), 'city-bases-title')
        + linkList(otherCities.map(other => ({ route: other.sports[page.sport][language], label: other.names[language] })), ui.inOtherCities(page.sport), 'category-cities-title')
        + faqSection(copy.faq, ui.faq)
        + related([{ route: paths.sportPath(page.sport, language), label: ui.allOf(page.sport) }, { route: entry.routes[language], label: ui.sportsInCity(city) }, ...otherSports.map(sport => ({ route: entry.sports[sport][language], label: citySportPage(sport, language, { city, count: 1, bases: [], prices: [], otherSports: [] }).heading }))], ui.related);
      data = { faq: copy.faq };
      bodyAttribute = ` data-category-sport="${escape(page.sport)}" data-category-city="${escape(page.city.name)}"`;
    } else if (page.kind === 'base') {
      const base = page.base, entry = cityEntry(base.oras), city = cityName(base.oras, language);
      const courts = catalog.courts.filter(court => court.baza_sportiva_id === String(base.id));
      const sports = paths.SPORT_VALUES.filter(sport => courts.some(court => court.sport === sport));
      const copy = basePage(language, { base: base.nume, city, courts: courts.length, sports });
      ({ title, description } = copy);
      crumbs = [home, ...cityCrumb(entry, city), { name: base.nume, route: page.route }];
      const cover = base.poza ? `<img class="entity-cover" src="${escape(basePhotoUrl(base.poza))}" alt="${escape(ui.coverAlt(base.nume))}" width="1200" height="675" loading="eager" fetchpriority="high" decoding="async">` : '';
      const avatar = base.poza_profil ? `<img class="entity-avatar" src="${escape(basePhotoUrl(base.poza_profil))}" alt="${escape(`${base.nume} – logo`)}" width="96" height="96" decoding="async">` : '';
      const facilities = base.facilitati.length ? `<section class="base-facilities" aria-labelledby="base-facilities-title"><h2 id="base-facilities-title">${escape(ui.facilities)}</h2><ul>${base.facilitati.map(key => `<li data-facility="${escape(key)}">${escape(FACILITIES[key][language])}</li>`).join('')}</ul></section>` : '';
      const gallery = base.galerie.length ? `<section class="base-gallery" aria-labelledby="base-gallery-title"><h2 id="base-gallery-title">${escape(ui.gallery)}</h2><div class="base-gallery-grid">${base.galerie.map((photo, index) => `<img src="${escape(basePhotoUrl(photo))}" alt="${escape(ui.galleryAlt(base.nume, index + 1))}" width="600" height="400" loading="lazy" decoding="async">`).join('')}</div></section>` : '';
      const groups = sports.map(sport => `<h3>${escape(paths.sportName(sport, language))}</h3><div class="entity-courts">${courtCards(courts.filter(court => court.sport === sport), language)}</div>`).join('');
      body = `${breadcrumb(crumbs, language)}<section class="entity-page entity-base" aria-labelledby="entity-title">${cover}<div class="entity-heading">${avatar}<div><p class="entity-eyebrow">${escape(copy.eyebrow)}</p><h1 id="entity-title">${escape(copy.heading)}</h1></div></div><p class="entity-intro">${escape(copy.intro)}</p>${base.descriere ? `<p class="entity-description">${escape(base.descriere)}</p>` : ''}${facilities}<button type="button" class="home-reserve-button" data-entity-base="${escape(base.id)}">${escape(ui.seeBase)}</button>${gallery}<h2>${escape(ui.courtsAt(base.nume))}</h2>${courts.length ? groups : `<p>${escape(ui.noCourts)}</p>`}${snapshotNote(language)}</section>${related([...cityCrumb(entry, city).map(() => ({ route: entry.routes[language], label: ui.sportsInCity(city) })), ...sports.filter(sport => entry.sports[sport]).map(sport => ({ route: entry.sports[sport][language], label: citySportPage(sport, language, { city, count: 1, bases: [], prices: [], otherSports: [] }).heading }))], ui.related)}`;
      const images = [basePhotoUrl(base.poza), ...base.galerie.map(basePhotoUrl)].filter(Boolean);
      data = { place: { name: base.nume, city: base.oras, description: base.descriere, images, features: base.facilitati.map(key => FACILITIES[key][language]) } };
      if (images[0]) { image = images[0]; imageAlt = ui.coverAlt(base.nume); }
      bodyAttribute = ` data-base-id="${escape(base.id)}"`;
    } else if (page.kind === 'court') {
      const { court, base } = page, entry = cityEntry(court.oras), city = cityName(court.oras, language);
      const copy = courtPage(court.sport, language, { court: court.nume, base: base?.nume, city });
      ({ title, description } = copy);
      crumbs = [home, ...cityCrumb(entry, city)];
      if (base) crumbs.push({ name: base.nume, route: baseRoute(base, language), attributes: ` data-entity-base-id="${escape(base.id)}"` });
      crumbs.push({ name: court.nume, route: page.route });
      const place = base ? `${base.nume}, ${city}` : city;
      const photo = court.poza ? `<img class="entity-cover" src="${escape(court.poza)}" alt="${escape(ui.photoAlt(court.nume, court.sport, place))}" width="1200" height="675" loading="eager" fetchpriority="high" decoding="async">` : '';
      const intro = `${escape(copy.intro)}${base ? `${link(baseRoute(base, language), base.nume, ` data-entity-base-id="${escape(base.id)}"`)}.` : ''}`;
      // What makes each court page its own: the base's facilities, its other courts and the court's questions.
      const courtFacilities = base?.facilitati.length ? `<section class="base-facilities" aria-labelledby="court-facilities-title"><h2 id="court-facilities-title">${escape(ui.facilitiesAt(base.nume))}</h2><ul>${base.facilitati.map(key => `<li data-facility="${escape(key)}">${escape(FACILITIES[key][language])}</li>`).join('')}</ul></section>` : '';
      const siblings = base ? catalog.courts.filter(other => other.baza_sportiva_id === String(base.id) && String(other.id) !== String(court.id)) : [];
      const otherCourts = linkList(siblings.map(other => ({ route: courtRoute(other, language), label: `${other.nume} – ${sportLabel(other.sport, language)}` })), ui.otherCourtsAt(base?.nume ?? ''), 'court-siblings-title');
      const faq = courtFaq(court.sport, language, { court: court.nume, price: court.pret });
      body = `${breadcrumb(crumbs, language)}<section class="entity-page" aria-labelledby="entity-title">${photo}<p class="entity-eyebrow">${escape(copy.eyebrow)}</p><h1 id="entity-title">${escape(copy.heading)}</h1><p class="entity-intro">${intro}</p>${court.pret === null ? '' : `<p class="entity-price">${escape(ui.price)}: ${escape(money(court.pret, language))} ${escape(ui.perHour)}</p>`}<button type="button" class="home-reserve-button" data-entity-booking="${escape(court.id)}">${escape(ui.reserve)}</button>${courtFacilities}${otherCourts}${snapshotNote(language)}${related([{ route: entry.sports[court.sport][language], label: citySportPage(court.sport, language, { city, count: 1, bases: [], prices: [], otherSports: [] }).heading }, { route: paths.sportPath(court.sport, language), label: ui.allOf(court.sport) }], ui.related)}</section>${faqSection(faq, ui.faq)}`;
      data = { faq, place: { name: court.nume, city: court.oras, images: court.poza ? [court.poza] : [] }, ...(base ? { containedIn: { route: baseRoute(base, language), name: base.nume, city: base.oras } } : {}) };
      if (court.poza) { image = court.poza; imageAlt = ui.photoAlt(court.nume, court.sport, place); }
      bodyAttribute = ` data-court-id="${escape(court.id)}"`;
    } else if (page.kind === 'blog') {
      title = 'Ghiduri de sport – sfaturi pentru jucători | Spotivity';
      description = 'Ghiduri practice de la Spotivity: cum îți alegi ghetele de fotbal, racheta de tenis și echipamentul potrivit pentru terenurile pe care joci.';
      crumbs = [home, { name: ui.blog, route: page.route }];
      const cards = ARTICLES.map(article => `<article class="blog-card"><h2>${link(`ro/blog/${article.slug}/`, article.title)}</h2><p class="blog-meta"><time datetime="${escape(article.published)}">${escape(new Date(article.published + 'T12:00:00Z').toLocaleDateString('ro-RO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }))}</time></p><p>${escape(article.summary)}</p>${link(`ro/blog/${article.slug}/`, ui.readMore, ' class="blog-more"')}</article>`).join('');
      body = `${breadcrumb(crumbs, language)}<section class="entity-page blog-index" aria-labelledby="entity-title"><h1 id="entity-title">Ghiduri de sport</h1><p class="entity-intro">Sfaturi practice pentru jucători: echipamentul potrivit, terenul potrivit și cum te pregătești de meci.</p>${cards}</section>`;
    } else if (page.kind === 'article') {
      const { article } = page;
      ({ title, description } = article);
      title = `${article.seoTitle ?? article.title} | Spotivity`;
      crumbs = [home, { name: ui.blog, route: 'ro/blog/' }, { name: article.title, route: page.route }];
      const date = new Date(article.published + 'T12:00:00Z').toLocaleDateString('ro-RO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
      const blocks = article.body.map(block => block.h2 ? `<h2>${escape(block.h2)}</h2>` : block.ul ? `<ul>${block.ul.map(item => `<li>${escape(item)}</li>`).join('')}</ul>` : `<p>${escape(block.p)}${block.link ? ` ${link(paths.sportPath(block.link.sport, 'ro'), block.link.text)}.` : ''}</p>`).join('');
      const others = ARTICLES.filter(other => other !== article);
      body = `${breadcrumb(crumbs, language)}<article class="entity-page blog-article" aria-labelledby="entity-title"><p class="entity-eyebrow">${escape(ui.blog)} · <time datetime="${escape(article.published)}">${escape(date)}</time></p><h1 id="entity-title">${escape(article.title)}</h1>${blocks}</article>${related([...others.map(other => ({ route: `ro/blog/${other.slug}/`, label: other.title })), { route: paths.sportPath(article.sport, 'ro'), label: sportPage(article.sport, 'ro').heading }], ui.related)}`;
      data = { article: { headline: article.title, description: article.description, published: article.published, modified: article.modified } };
    } else if (page.kind === 'about') {
      ({ title, description } = ABOUT);
      crumbs = [home, { name: ABOUT.heading, route: page.route }];
      const blocks = ABOUT.body.map(block => block.h2 ? `<h2>${escape(block.h2)}</h2>` : `<p>${escape(block.p)}</p>`).join('');
      body = `${breadcrumb(crumbs, language)}<article class="entity-page blog-article" aria-labelledby="entity-title"><h1 id="entity-title">${escape(ABOUT.heading)}</h1>${blocks}</article>`;
      if (page.draft) robots = 'noindex,nofollow';
    }
    let html = page.kind === 'home' ? shell : shell.replace(/(<main\b[^>]*>)/i, (_, opening) => `${opening}\n${body}`);
    html = html.replace(/<body\b([^>]*)>/i, (_, attributes) => `<body${attributes}${bodyAttribute}>`);
    html = html.replace(/(<a\b[^>]*\bid="home-brand"[^>]*\bhref=")[^"]*(")/i, `$1${language === 'ro' ? './' : paths.homePath(language)}$2`);
    if (page.sport) html = html.replace(/<a\b[^>]*\bdata-sport-target="[^"]*"[^>]*>/gi, tag => tag.includes(`data-sport-target="${page.sport}"`) ? tag.replace(/\saria-current="[^"]*"/gi, '').replace(/>$/, ' aria-current="page">') : tag);
    if (!['home', 'blog', 'article', 'about'].includes(page.kind)) html = html.replace('</main>', `<noscript><p class="category-catalog-note">${escape(ui.noscript)}</p></noscript>\n</main>`);
    html = localize(html, language, dictionary);
    html = languageLinks(html, page);
    title = fitTitle(title, page.kind === 'court' && page.base ? [`, ${page.base.nume}`] : []); description = fitDescription(description);
    html = metadata(html, { baseUrl, title, description, route: page.route, language, alternates: page.draft ? '' : alternateLinks(baseUrl, page), robots, image, imageAlt });
    html = structuredData(html, { baseUrl, kind: page.kind, lang: language, route: page.route, title, crumbs: crumbs.map(({ name, route }) => ({ name, route })), ...data });
    const prefix = '../'.repeat(page.route.split('/').filter(Boolean).length);
    html = html.replace(/\b(src|href|action)="([^"]*)"/gi, (attribute, name, value) => {
      if (/^(?:[A-Za-z][A-Za-z\d+.-]*:|\/\/|#|\/)/.test(value)) return attribute;
      return `${name}="${value === './' ? prefix || './' : prefix + value}"`;
    });
    // Desktop <picture> sources contain one bundled image each.
    html = html.replace(/\bsrcset="(assets\/imagini\/[A-Za-z0-9_.-]+)"/g, (_, value) => `srcset="${prefix + value}"`);
    return html.replace(/(<!doctype html>)/i, (_, declaration) => `${declaration}\n${GENERATED_MARKER}`).replace(/[ \t]+(?=\r?$)/gm, '');
  }
  for (const page of model.pages) files.set(page.route + 'index.html', render(page));

  // Runtime index: generated addresses of every court, base, city and city-sport page.
  files.set('js/seo-route-index.js', `// Generated from the reviewed anonymous public catalog. No account data.\nwindow.spotivitySeoRoutes = ${JSON.stringify({ version: 3, ...routes })};\n`);
  files.set('js/seo-alias-redirect.js', `// Generated public alias navigation. No inline script is needed.\n(${redirectSeoAlias.toString()})();\n`);
  files.set('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${new URL('sitemap.xml', baseUrl).href}\n`);
  const lastmod = escape(catalog.refreshedAt.slice(0, 10));
  const sitemapEntries = [{ route: '', alternates: { ro: '', hu: 'hu/', en: 'en/' } }, ...model.pages.filter(page => !page.draft).map(page => page.kind === 'home' ? { route: page.route, alternates: { ro: '', hu: 'hu/', en: 'en/' } } : page)];
  files.set('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${sitemapEntries.map(entry => {
    const alternates = Object.entries(entry.alternates || {});
    const links = alternates.length > 1 ? [...alternates, ['x-default', entry.alternates.ro ?? alternates[0][1]]].map(([language, route]) => `<xhtml:link rel="alternate" hreflang="${language}" href="${escape(new URL(route, baseUrl).href)}"/>`).join('') : '';
    return `  <url><loc>${escape(new URL(entry.route, baseUrl).href)}</loc><lastmod>${entry.article?.modified || entry.article?.published || lastmod}</lastmod>${links}</url>`;
  }).join('\n')}\n</urlset>\n`);
  const csp = template.match(/<meta\b[^>]*http-equiv="Content-Security-Policy"[^>]*>/i)?.[0];
  const referrer = template.match(/<meta\b[^>]*name="referrer"[^>]*>/i)?.[0];
  if (!csp || !referrer) throw new Error('Alias pages require the shared CSP and referrer policy.');
  for (const { route, target, language } of seoAliases(catalog, routeHistory)) {
    const prefix = '../'.repeat(route.split('/').filter(Boolean).length), ui = UI[language];
    files.set(route + 'index.html', `<!doctype html>\n${GENERATED_MARKER}\n<html lang="${language}"><head><meta charset="UTF-8">${csp}${referrer}<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,follow"><title>${escape(ui.movedTitle)}</title><link rel="canonical" href="${escape(new URL(target, baseUrl).href)}"><script src="${prefix}js/seo-alias-redirect.js" defer></script></head><body><main><h1>${escape(ui.moved)}</h1><p>${escape(ui.movedText)}</p><p><a id="seo-alias-destination" href="${prefix + target || './'}">${escape(ui.movedLink)}</a></p><p><a href="${prefix || './'}">${escape(ui.movedHome)}</a></p></main></body></html>\n`);
  }
  return new Map(seoPaths(catalog, routeHistory).map(relative => {
    if (!files.has(relative)) throw new Error(`Generated SEO file is missing: ${relative}`);
    return [relative, files.get(relative)];
  }));
}
