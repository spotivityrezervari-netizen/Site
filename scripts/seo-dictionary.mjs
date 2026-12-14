// Reads the browser translations (window.dict) without a browser, so the
// generated Hungarian and English pages carry their translated interface text
// in the HTML itself instead of only after JavaScript runs. The reviewed
// browser files run in an isolated VM with inert DOM stubs; nothing is fetched.
import vm from 'node:vm';
import { readReviewedFile } from './seo-pages.mjs';

// Files that define or extend window.dict when they load.
const SOURCES = ['js/modules/public-i18n.js', 'js/home.js', 'js/home-discovery.js', 'js/baze.js', 'js/profile-editor.js', 'js/club-registration.js', 'js/home-gallery.js'];

function inertDocument() {
  const nothing = () => null;
  const element = new Proxy(function() {}, { get: (_, key) => key === Symbol.iterator ? [][Symbol.iterator] : key === 'length' ? 0 : nothing, apply: nothing });
  return {
    readyState: 'loading', addEventListener() {}, removeEventListener() {}, getElementById: nothing, querySelector: nothing,
    querySelectorAll: () => [], createElement: () => element, documentElement: { lang: 'ro', style: { setProperty() {} } }, body: element, currentScript: null
  };
}

export async function loadDictionary(repoRoot) {
  const window = { SpotivityModules: {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }), location: { href: 'https://spotivity.ro/', hostname: 'spotivity.ro' } };
  const context = vm.createContext({ window, document: inertDocument(), localStorage: { getItem: () => null, setItem() {} }, sessionStorage: { getItem: () => null, setItem() {} },
    navigator: {}, console: { log() {}, warn() {}, error() {} }, setTimeout: () => 0, clearTimeout() {}, Event: class {}, CustomEvent: class {}, URL, Intl, MutationObserver: class { observe() {} } });
  window.document = context.document; window.localStorage = context.localStorage;
  for (const relative of SOURCES) {
    const source = await readReviewedFile(repoRoot, `Idee Site/${relative}`);
    try {
      vm.runInContext(source, context, { filename: relative, timeout: 2000 });
      if (relative === 'js/modules/public-i18n.js') window.SpotivityModules.publicI18n();
    } catch { /* A file that touches the DOM at load keeps the entries it added before. */ }
  }
  if (!window.dict?.ro || !window.dict?.hu || !window.dict?.en) throw new Error('Browser translations could not be read for the generated pages.');
  return JSON.parse(JSON.stringify(window.dict));
}
