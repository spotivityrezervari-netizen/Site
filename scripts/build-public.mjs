// Publish only reviewed browser assets. Repository sources and secrets stay out
// of Netlify's web root; browser JavaScript remains inherently public.
import { constants } from 'node:fs';
import { lstat, open, mkdir, mkdtemp, rm, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEO_PATHS, seoPaths as reviewedSeoPaths, generateSeoFiles, productionHome, PRODUCTION_BASE_URL, reconcileRouteHistory, netlifyAliasRedirects, APP_SHELL_PATH, NETLIFY_APP_REWRITES, productionAppShell } from './seo-pages.mjs';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// 404.html is the reviewed static "page not found" screen (no scripts) served by Netlify.
const assetPath = /^(?:index\.html|404\.html|rezervare\/index\.html|(?:termeni|confidentialitate|cookies)\.html|css\/[A-Za-z0-9_-]+\.css|js\/(?:modules\/)?[A-Za-z0-9_-]+\.js|assets\/imagini\/[A-Za-z0-9_-]+\.(?:png|jpe?g|webp|avif|gif|ico)|assets\/fonts\/[A-Za-z0-9_-]+\.woff2)$/;

async function readRegularFile(root, relative) {
  const parts = relative.split('/');
  let location = root;
  for (let i = 0; i < parts.length; i++) {
    location = path.join(location, parts[i]);
    const stat = await lstat(location);
    if (stat.isSymbolicLink() || (i < parts.length - 1 ? !stat.isDirectory() : !stat.isFile())) {
      throw new Error(`Build input must be a regular file with no symlink components: ${relative}`);
    }
  }
  // Do not follow a leaf symlink even if it replaces a checked input mid-build.
  const handle = await open(location, constants.O_RDONLY | constants.O_NOFOLLOW);
  try { return await handle.readFile(); }
  finally { await handle.close(); }
}

function assertNoPrivateMaterial(relative, content) {
  const privateValue = /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----|\b(?:sb_secret_[A-Za-z0-9_-]{8,}|sbp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|nfp_[A-Za-z0-9_-]{20,}|GOCSPX-[A-Za-z0-9_-]{8,}|sk_(?:live|test)_[A-Za-z0-9]{16,})\b/;
  if (privateValue.test(content)) throw new Error(`Private credential pattern in public input: ${relative}`);
  // A private Make webhook URL is itself an invocation credential. The browser
  // must call authenticated application endpoints rather than these URLs.
  if (/https?:\/\/hook\.(?:(?:eu|us)[0-9]+\.)?(?:make|integromat)\.com\/[A-Za-z0-9_-]{10,}/i.test(content)) {
    throw new Error(`Private webhook URL in public input: ${relative}`);
  }
  for (const match of content.matchAll(/\beyJ[A-Za-z0-9_-]+\.([A-Za-z0-9_-]+)\.[A-Za-z0-9_-]+\b/g)) {
    let payload;
    try { payload = JSON.parse(Buffer.from(match[1], 'base64url').toString('utf8')); }
    catch { throw new Error(`Unrecognized embedded JWT in public input: ${relative}`); }
    if (payload.role !== 'anon' || payload.sub || payload.session_id) {
      throw new Error(`Privileged or personal JWT in public input: ${relative}`);
    }
  }
  if (/sourceMappingURL\s*=/.test(content)) throw new Error(`Source map reference in public input: ${relative}`);
}

function assertLocalAsset(relative, reference, files) {
  if (!reference || /^(?:[A-Za-z][A-Za-z\d+.-]*:|\/\/|#)/.test(reference)) return;
  const target = decodeURIComponent(reference.split(/[?#]/, 1)[0]);
  if (!target) return;
  const resolved = path.posix.normalize(target.startsWith('/') ? target.slice(1) : path.posix.join(path.posix.dirname(relative), target));
  if (!files.has(resolved)) throw new Error(`Referenced browser asset is not in the public manifest: ${relative} -> ${resolved}`);
}

export async function buildPublic({ repoRoot = repositoryRoot } = {}) {
  repoRoot = path.resolve(repoRoot);
  const rootStat = await lstat(repoRoot);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new Error('Repository root must be a real directory.');
  const manifestBytes = await readRegularFile(repoRoot, 'scripts/public-files.json');
  const manifest = JSON.parse(manifestBytes.toString('utf8'));
  if (manifest.version !== 1 || !Array.isArray(manifest.files) || !manifest.files.includes('index.html')) {
    throw new Error('Public manifest must have version 1, a files array, and index.html.');
  }
  // Named pages are approved by the sanitized public snapshot, never by a
  // wildcard HTML pattern. Read it through the same no-symlink/secret guards.
  const includesSeo = SEO_PATHS.some(relative => manifest.files.includes(relative))
    || manifest.files.includes('js/seo-route-index.js');
  let catalog, routeHistory;
  let expectedSeoPaths = [];
  if (includesSeo) {
    const catalogBytes = await readRegularFile(repoRoot, 'scripts/seo-public-catalog.json');
    assertNoPrivateMaterial('scripts/seo-public-catalog.json', catalogBytes.toString('utf8'));
    catalog = JSON.parse(catalogBytes.toString('utf8'));
    let history;
    try {
      const source = (await readRegularFile(repoRoot, 'scripts/seo-route-history.json')).toString('utf8');
      assertNoPrivateMaterial('scripts/seo-route-history.json', source);
      history = JSON.parse(source);
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    routeHistory = reconcileRouteHistory(catalog, history);
    if (history && JSON.stringify(history) !== JSON.stringify(routeHistory)) throw new Error('SEO route history is stale. Run node scripts/generate-seo-pages.mjs');
    expectedSeoPaths = reviewedSeoPaths(catalog, routeHistory);
  }
  const seoPaths = new Set(expectedSeoPaths);
  const files = new Set();
  for (const relative of manifest.files) {
    if (typeof relative !== 'string' || !(assetPath.test(relative) || seoPaths.has(relative)) || files.has(relative)) {
      throw new Error(`Unsafe, unsupported, or duplicate public manifest entry: ${String(relative)}`);
    }
    files.add(relative);
  }
  let generated = new Map();
  if (includesSeo) {
    if (expectedSeoPaths.some(relative => !files.has(relative))) throw new Error('Public manifest must include the complete reviewed SEO route set.');
    const template = (await readRegularFile(repoRoot, 'Idee Site/index.html')).toString('utf8');
    const pagesSource = generateSeoFiles({ template, catalog, routeHistory });
    for (const [relative, expected] of pagesSource) {
      const source = await readRegularFile(repoRoot, `Idee Site/${relative}`);
      assertNoPrivateMaterial(relative, source.toString('utf8'));
      if (source.toString('utf8') !== expected) throw new Error(`Generated SEO source is stale: ${relative}. Run node scripts/generate-seo-pages.mjs`);
    }
    generated = generateSeoFiles({ template, catalog, routeHistory, baseUrl: PRODUCTION_BASE_URL });
  }
  const entries = [];
  for (const relative of files) {
    let content = generated.has(relative) ? Buffer.from(generated.get(relative)) : await readRegularFile(repoRoot, `Idee Site/${relative}`);
    if (includesSeo && relative === 'index.html') content = Buffer.from(productionHome(content.toString('utf8')));
    // Scan every file, including readable image metadata. This is a secondary
    // guard for known credential formats, not an exhaustive secret detector.
    const text = content.toString('utf8');
    assertNoPrivateMaterial(relative, text);
    if (/\.(?:html|css|js)$/.test(relative)) {
      if (relative.endsWith('.html')) {
        for (const tag of text.matchAll(/<(?:script|link|img)\b[^>]*>/gi)) {
          for (const attribute of tag[0].matchAll(/\b(?:src|href)\s*=\s*["']([^"']*)["']/gi)) assertLocalAsset(relative, attribute[1], files);
        }
      }
      if (relative.endsWith('.css')) {
        for (const reference of text.matchAll(/url\(\s*["']?([^"')\s]+)["']?\s*\)/gi)) assertLocalAsset(relative, reference[1], files);
      }
    }
    entries.push([relative, content]);
  }
  const headers = await readRegularFile(repoRoot, 'deploy/netlify/_headers');
  assertNoPrivateMaterial('_headers', headers.toString('utf8'));
  entries.push(['_headers', headers]);
  if (includesSeo) {
    // App shell for court/base/city addresses created after this build. Its
    // root-absolute references are checked against the manifest like any page.
    if (files.has(APP_SHELL_PATH)) throw new Error('The production app shell path is reserved.');
    const shell = productionAppShell((await readRegularFile(repoRoot, 'Idee Site/index.html')).toString('utf8'));
    assertNoPrivateMaterial(APP_SHELL_PATH, shell);
    for (const tag of shell.matchAll(/<(?:script|link|img)\b[^>]*>/gi)) {
      for (const attribute of tag[0].matchAll(/\b(?:src|href)\s*=\s*["']([^"']*)["']/gi)) assertLocalAsset(APP_SHELL_PATH, attribute[1], files);
    }
    entries.push([APP_SHELL_PATH, Buffer.from(shell)]);
    // Aliases (301!) first; the non-forced rewrites only answer missing files.
    const redirects = netlifyAliasRedirects(catalog, routeHistory) + NETLIFY_APP_REWRITES.join('\n') + '\n';
    entries.push(['_redirects', Buffer.from(redirects.replace(/^\n+/, ''))]);
  }

  const destination = path.join(repoRoot, 'dist');
  try {
    const existing = await lstat(destination);
    if (!existing.isDirectory() || existing.isSymbolicLink()) throw new Error('dist must be a real generated directory.');
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const stage = await mkdtemp(path.join(repoRoot, '.public-build-'));
  try {
    for (const [relative, content] of entries) {
      const output = path.join(stage, relative);
      await mkdir(path.dirname(output), { recursive: true });
      await writeFile(output, content);
    }
    await rm(destination, { recursive: true, force: true });
    await rename(stage, destination);
  } catch (error) {
    await rm(stage, { recursive: true, force: true });
    throw error;
  }
  return { directory: destination, files: entries.map(([relative]) => relative) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildPublic().then(result => console.log(`Built ${result.files.length} reviewed public files in ${result.directory}`))
    .catch(error => { console.error(`Public build refused: ${error.message}`); process.exitCode = 1; });
}
