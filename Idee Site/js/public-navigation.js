/* Public entity URLs identify a court/base; live RLS reads still authorize it. */
(() => {
    'use strict';
    const paths = window.SpotivityEntityPaths;
    if (!paths || typeof window.siteHomeUrl !== 'function') return;
    const initialDocumentUrl = new URL(window.location.href);
    const documentLinkBase = new URL(initialDocumentUrl);
    documentLinkBase.search = ''; documentLinkBase.hash = '';
    const appRoot = new URL(window.siteHomeUrl());
    appRoot.search = ''; appRoot.hash = '';
    const stateKey = 'spotivityPublicNavigation';
    const publicModals = new Set(['modal-terenuri', 'modal-rezervare', 'modal-baze-sportive', 'modal-cautare-terenuri']);
    const protectedKeys = ['code', 'token', 'token_hash', 'access_token', 'refresh_token', 'error', 'error_code'];
    function protectedIntent(url = new URL(location.href)) {
        const hash = new URLSearchParams(url.hash.slice(1));
        return protectedKeys.some(key => url.searchParams.has(key) || hash.has(key))
            || url.searchParams.get('type') === 'recovery' || hash.get('type') === 'recovery'
            || hash.has('spotivity-action') || url.searchParams.has('spotivity-action');
    }
    const initialProtectedIntent = protectedIntent(initialDocumentUrl);
    const preLaunchNoindex = /noindex/i.test(document.querySelector('meta[name="robots"]')?.getAttribute('content') || '');
    let ready = false, initialized = false, restoring = false, goingBack = false;
    let generation = 0, controller = null, active = null, currentEntry = null;
    let previousView = null, baseOrigin = null, hasBaseOrigin = false, queuedEntity = null;
    let restoreAfterClose = true;
    let pendingPromise = Promise.resolve(), settle = null;
    let sourceMetadata, canonicalRoot;
    const entityRecords = new Map();
    const byId = id => document.getElementById(id);
    const visible = id => {
        const node = byId(id);
        return !!node && node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden';
    };
    const foreignModal = () => [...document.querySelectorAll('.modal')]
        .some(node => !publicModals.has(node.id) && node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden');
    const isPrivateWorkspace = () => document.body.classList.contains('base-admin-owner')
        || !!document.querySelector('#base-admin-workspace:not([hidden])');
    // The page's own language: hu/… and en/… pages keep their visitors in that language.
    const pageLang = paths.LANGUAGES.includes(document.documentElement.lang) ? document.documentElement.lang : 'ro';
    const routeShape = /^(?:ro|hu|en)\/(?:[a-z0-9-]+\/)+$/;
    const words = {
        ro: { home: 'Acasă', court: 'Rezervări', base: 'Bază sportivă', in: 'în', invalid: 'Linkul terenului sau al bazei sportive nu este valid.', courtGone: 'Acest teren nu mai este disponibil sau nu a putut fi încărcat.', baseGone: 'Această bază sportivă nu mai este disponibilă sau nu a putut fi încărcată.', failed: 'Pagina nu a putut fi încărcată. Încearcă din nou.', openFailed: 'Pagina nu a putut fi deschisă. Încearcă din nou.',
            courtText: (name, city) => `Consultă programul și rezervă ${name}${city ? ` în ${city}` : ''} pe Spotivity. Disponibilitatea și tariful se verifică în formular.`, baseText: (name, city) => `Descoperă ${name}${city ? ` în ${city}` : ''}, vezi terenurile publicate și verifică programul de rezervare pe Spotivity.`,
            catalog: 'Terenuri de sport – Rezervări online | Spotivity', catalogText: 'Toate terenurile de sport de pe Spotivity: fotbal, baschet, tenis, volei și tenis de picior, pe orașe. Compară tarifele, verifică programul și rezervă online.', search: query => `Căutare „${query}” – terenuri de sport | Spotivity` },
        hu: { home: 'Főoldal', court: 'Foglalás', base: 'Sportközpont', in: '–', invalid: 'A pálya vagy a sportközpont linkje érvénytelen.', courtGone: 'Ez a pálya már nem elérhető, vagy nem sikerült betölteni.', baseGone: 'Ez a sportközpont már nem elérhető, vagy nem sikerült betölteni.', failed: 'Az oldalt nem sikerült betölteni. Próbáld újra.', openFailed: 'Az oldalt nem sikerült megnyitni. Próbáld újra.',
            courtText: (name, city) => `Nézd meg a(z) ${name}${city ? ` (${city})` : ''} időbeosztását, és foglalj a Spotivityn. Az elérhetőséget és az árat az űrlap ellenőrzi.`, baseText: (name, city) => `Ismerd meg: ${name}${city ? ` (${city})` : ''}. Nézd meg a pályákat és a foglalható időpontokat a Spotivityn.`,
            catalog: 'Sportpályák – online foglalás | Spotivity', catalogText: 'Minden sportpálya a Spotivityn: foci, kosárlabda, tenisz, röplabda és lábtenisz, városonként. Hasonlítsd össze az árakat, és foglalj online.', search: query => `Keresés: „${query}” – sportpályák | Spotivity` },
        en: { home: 'Home', court: 'Bookings', base: 'Sports centre', in: 'in', invalid: 'This court or sports centre link is not valid.', courtGone: 'This court is no longer available or could not be loaded.', baseGone: 'This sports centre is no longer available or could not be loaded.', failed: 'The page could not be loaded. Please try again.', openFailed: 'The page could not be opened. Please try again.',
            courtText: (name, city) => `Check the schedule and book ${name}${city ? ` in ${city}` : ''} on Spotivity. Availability and price are checked in the booking form.`, baseText: (name, city) => `Discover ${name}${city ? ` in ${city}` : ''}, see its courts and check the booking schedule on Spotivity.`,
            catalog: 'Sports courts – Online booking | Spotivity', catalogText: 'Every sports court on Spotivity: football, basketball, tennis, volleyball and foot tennis, by city. Compare prices, check the schedule and book online.', search: query => `Search „${query}” – sports courts | Spotivity` }
    }[pageLang];
    // Addresses of one court or base in every language, from the generated route index.
    function indexedRoutes(kind, id) {
        const value = window.spotivitySeoRoutes?.[kind === 'court' ? 'courts' : 'bases']?.[id];
        if (!value || typeof value !== 'object') return null;
        const result = {};
        for (const language of paths.LANGUAGES) {
            const route = value[language];
            if (typeof route !== 'string' || route.length > 240 || !routeShape.test(route) || paths.languageOf(route) !== language) return null;
            result[language] = route;
        }
        return result;
    }
    const indexedPath = (kind, id) => indexedRoutes(kind, id)?.[pageLang] || '';
    const cityEntry = value => {
        const key = paths.citySlug(value);
        const entry = key ? window.spotivitySeoRoutes?.cities?.[key] : null;
        return entry && typeof entry === 'object' ? entry : null;
    };
    const generatedRoute = value => typeof value === 'string' && routeShape.test(value) && paths.languageOf(value) === pageLang ? value : '';
    // The court list of one sport (and city) has the address of its generated page.
    function listRoute(view) {
        if (!paths.sportSlug(view?.sport)) return '';
        const citySport = view.city ? generatedRoute(cityEntry(view.city)?.sports?.[view.sport]?.[pageLang]) : '';
        return citySport || paths.sportPath(view.sport, pageLang);
    }
    // A court or base newer than the last page generation uses its query link
    // on this language's home page; it always reloads and opens the dialog.
    function entityUrl(kind, row) {
        const id = paths.normalizedId(row?.id);
        if (!id) return '';
        const indexed = indexedPath(kind, id);
        if (indexed) return new URL(indexed, appRoot).href;
        const url = new URL(paths.homePath(pageLang), appRoot);
        url.searchParams.set(kind === 'court' ? 'teren' : 'baza', id);
        url.searchParams.set('nume', paths.slug(row?.nume) || (kind === 'court' ? 'teren' : 'baza'));
        const city = paths.citySlug(row?.oras);
        if (city) url.searchParams.set('oras', city);
        return url.href;
    }
    function startPending() {
        settle?.();
        pendingPromise = new Promise(resolve => { settle = resolve; });
    }
    function finishPending() { settle?.(); settle = null; }
    async function whenSettled() {
        const observed = pendingPromise;
        await observed;
        if (observed !== pendingPromise || settle || restoring || goingBack) return whenSettled();
    }
    function status(text = '') {
        let node = byId('public-navigation-status');
        if (!node && text) {
            node = document.createElement('p'); node.id = 'public-navigation-status';
            node.className = 'category-catalog-note'; node.setAttribute('role', 'status');
            (byId('home-main') || document.body).prepend(node);
        }
        if (node) { node.textContent = text; node.hidden = !text; }
    }
    function captureMetadata() {
        const selectors = ['link[rel="canonical"]', 'meta[name="description"]', 'meta[name="robots"]',
            'meta[property="og:title"]', 'meta[property="og:description"]', 'meta[property="og:url"]',
            'meta[name="twitter:title"]', 'meta[name="twitter:description"]'];
        const languageLinks = [...document.querySelectorAll('a[data-language-link]')].map(node => [node, node.getAttribute('href')]);
        const alternates = [...document.querySelectorAll('link[rel="alternate"][hreflang]')].map(node => [node, node.getAttribute('href')]);
        return { languageLinks, alternates, title: document.title, values: selectors.map(selector => {
            const node = document.querySelector(selector);
            return [selector, node?.getAttribute(node.tagName === 'LINK' ? 'href' : 'content') ?? null];
        }), structuredData: byId('spotivity-seo-data')?.textContent ?? null };
    }
    function restoreMetadata() {
        if (!sourceMetadata) return;
        document.title = sourceMetadata.title;
        for (const [selector, value] of sourceMetadata.values) {
            const node = document.querySelector(selector);
            if (node && value !== null) node.setAttribute(node.tagName === 'LINK' ? 'href' : 'content', value);
        }
        const structured = byId('spotivity-seo-data');
        if (structured && sourceMetadata.structuredData !== null) structured.textContent = sourceMetadata.structuredData;
        for (const [node, href] of [...sourceMetadata.languageLinks, ...sourceMetadata.alternates]) if (href !== null) node.setAttribute('href', href);
    }
    // The language switch of an open court or base leads to its translated page.
    function languageAlternates(routes) {
        for (const node of document.querySelectorAll('a[data-language-link]')) {
            const language = node.getAttribute('data-language-link');
            const route = routes?.[language] ?? paths.homePath(language);
            node.setAttribute('href', new URL(route || './', appRoot).href);
        }
        for (const node of document.querySelectorAll('link[rel="alternate"][hreflang]')) {
            const language = node.getAttribute('hreflang') === 'x-default' ? 'ro' : node.getAttribute('hreflang');
            if (routes?.[language]) node.setAttribute('href', new URL(routes[language], canonicalRoot).href);
        }
    }
    // Breadcrumbs home › city › this page, and the court's base as its container.
    // (The generated page also names the base; the public route index has no names.)
    function trail(kind, route, name, cityValue, row) {
        const crumbs = [{ name: words.home, route: paths.homePath(pageLang) }];
        const city = cityEntry(cityValue), cityRoute = generatedRoute(city?.routes?.[pageLang]);
        if (cityRoute && typeof city.names?.[pageLang] === 'string') crumbs.push({ name: city.names[pageLang], route: cityRoute });
        crumbs.push({ name, route });
        const baseRoute = kind === 'court' ? indexedPath('base', paths.normalizedId(row?.baza_sportiva_id)) : '';
        return baseRoute ? { crumbs, containedIn: { route: baseRoute } } : { crumbs };
    }
    function updateMetadata(kind, row) {
        const id = paths.normalizedId(row?.id), name = String(row?.nume || '').slice(0, 200);
        const cityValue = String(row?.oras || '').trim().replace(/\.+$/, '').slice(0, 120);
        const city = cityValue ? paths.cityName(cityValue, pageLang) : '';
        const title = `${name}${city ? ` ${words.in} ${city}` : ''} – ${kind === 'court' ? words.court : words.base} | Spotivity`;
        const description = kind === 'court' ? words.courtText(name, city) : words.baseText(name, city);
        const routes = indexedRoutes(kind, id), indexed = routes?.[pageLang] || '';
        const canonical = new URL(indexed || paths.homePath(pageLang) || './', canonicalRoot).href;
        document.title = title;
        for (const [selector, value] of [['link[rel="canonical"]', canonical], ['meta[name="description"]', description],
            ['meta[property="og:title"]', title], ['meta[property="og:description"]', description], ['meta[property="og:url"]', canonical],
            ['meta[name="twitter:title"]', title], ['meta[name="twitter:description"]', description],
            // Before launch the whole site is noindex; opening a court must not switch that off.
            ['meta[name="robots"]', indexed && !preLaunchNoindex ? 'index,follow' : 'noindex,follow']]) {
            const node = document.querySelector(selector);
            if (node) node.setAttribute(node.tagName === 'LINK' ? 'href' : 'content', value);
        }
        languageAlternates(routes);
        const structured = byId('spotivity-seo-data'), seo = window.SpotivitySeoData;
        if (structured && seo) {
            const home = { baseUrl: canonicalRoot.href, kind: 'home', lang: pageLang, route: paths.homePath(pageLang) };
            try {
                structured.textContent = seo.serialize(seo.graphFor(indexed ? {
                    baseUrl: canonicalRoot.href, kind, lang: pageLang, route: indexed, title, ...trail(kind, indexed, name, cityValue, row),
                    place: { name, city: cityValue, ...(kind === 'base' && row?.descriere ? { description: String(row.descriere).slice(0, 5000) } : {}) }
                } : home));
            } catch {
                // Incomplete live catalog details must not prevent booking or
                // leave the previous court advertised as the selected place.
                try { structured.textContent = seo.serialize(seo.graphFor(home)); } catch { /* An unreviewed origin keeps the page's own graph. */ }
            }
        }
    }
    function readView() {
        if (visible('modal-rezervare')) return active ? { kind: active.kind, id: active.id } : null;
        if (visible('modal-baze-sportive')) {
            const id = paths.normalizedId(byId('modal-baze-sportive')?.dataset.selectedBaseId);
            return id ? { kind: 'base', id } : { kind: 'base-list' };
        }
        if (visible('modal-terenuri')) {
            const city = byId('filtru-oras-global')?.value || 'ALL';
            return { kind: 'court-list', sport: byId('modal-terenuri')?.dataset.sport || '',
                city: city === 'ALL' ? '' : paths.citySlug(city),
                date: byId('filtru-data')?.value || '', hour: byId('filtru-ora')?.value || 'ALL', name: byId('filtru-nume')?.value || '' };
        }
        if (visible('modal-cautare-terenuri')) return { kind: 'search' };
        return null;
    }
    function freezeRelativeLinks() {
        for (const node of document.querySelectorAll('[href], [src]')) {
            for (const attribute of ['href', 'src']) {
                const value = node.getAttribute(attribute);
                if (value === null || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(value)) continue;
                // Bundled assets assigned at runtime are relative to the app
                // root even when this document began on a detail page.
                const base = /^assets\//.test(value) ? appRoot : documentLinkBase;
                try { node.setAttribute(attribute, new URL(value, base).href); } catch { /* Invalid optional resource remains untouched. */ }
            }
        }
    }
    function writeState(entry, url, replace = false) {
        // Visual/catalog refreshes may have assigned another relative asset
        // since initialization. Freeze those before the document URL changes.
        if (new URL(url, location.href).pathname !== location.pathname) freezeRelativeLinks();
        const original = history.state && typeof history.state === 'object' && !Array.isArray(history.state) ? history.state : {};
        history[replace ? 'replaceState' : 'pushState']({ ...original, [stateKey]: entry }, '', url);
        currentEntry = entry;
    }
    function readLocation() {
        const url = new URL(location.href);
        const court = url.searchParams.get('teren'), base = url.searchParams.get('baza');
        if (court !== null || base !== null) {
            if (court !== null && base !== null) return { kind: 'invalid' };
            const id = paths.normalizedId(court ?? base);
            return id ? { kind: court !== null ? 'court' : 'base', id, direct: true } : { kind: 'invalid' };
        }
        const relative = url.pathname.startsWith(appRoot.pathname) ? url.pathname.slice(appRoot.pathname.length).replace(/index\.html$/, '') : '';
        for (const kind of ['court', 'base']) {
            const entries = window.spotivitySeoRoutes?.[kind === 'court' ? 'courts' : 'bases'] || {};
            for (const id of Object.keys(entries)) if (paths.validId(id) && indexedPath(kind, id) === relative) return { kind, id, direct: true };
        }
        // A sport page, or a sport in one city: the list of that page.
        for (const sport of paths.SPORT_VALUES) {
            if (relative === paths.sportPath(sport, pageLang)) return { kind: null, view: { kind: 'court-list', sport, city: '' }, list: true, direct: true };
        }
        for (const entry of Object.values(window.spotivitySeoRoutes?.cities || {})) {
            for (const [sport, routes] of Object.entries(entry?.sports || {})) {
                if (generatedRoute(routes?.[pageLang]) === relative) return { kind: null, view: { kind: 'court-list', sport, city: paths.citySlug(entry.names?.ro) }, list: true, direct: true };
            }
        }
        return { kind: null, view: null, direct: true };
    }
    function closeUi() {
        window.closeCourtSearch?.(false);
        window.closeSpotivityPublicCourts?.();
        window.closeSportsBases?.(false);
    }
    async function restoreView(view) {
        if (!view || foreignModal() || isPrivateWorkspace()) return;
        if (view.kind === 'court-list') {
            // A city address (ro/cluj-napoca/fotbal/) reopens the list on that city.
            const cities = byId('filtru-oras-global');
            if (cities && typeof view.city === 'string') {
                const option = view.city ? [...cities.options].find(item => item.value !== 'ALL' && paths.citySlug(item.value) === view.city) : null;
                const value = option ? option.value : 'ALL';
                if ((option || !view.city) && cities.value !== value) cities.value = value;
            }
            if (typeof window.openSpotivityCourtList === 'function') await window.openSpotivityCourtList(view.sport, { date: view.date, hour: view.hour, name: view.name });
            else [...document.querySelectorAll('button.card-sport[data-sport]')].find(node => node.dataset.sport === view.sport)?.click();
        } else if (view.kind === 'base-list') await window.openSportsBases?.();
        else if (view.kind === 'search') window.openCourtSearch?.(byId('home-search-input')?.value || '');
    }
    async function applyEntry(entry) {
        const token = ++generation;
        controller?.abort(); controller = new AbortController();
        const signal = controller.signal;
        restoring = true; active = null; startPending();
        freezeRelativeLinks();
        closeUi(); status('');
        try {
            if (entry?.kind === 'invalid') { status(words.invalid); return; }
            if (entry?.kind === 'court' || entry?.kind === 'base') {
                if (entry.closed) {
                    const record = entityRecords.get(`${entry.kind}:${entry.id}`);
                    if (record) updateMetadata(entry.kind, record);
                    else restoreMetadata();
                    return;
                }
                if (foreignModal() || isPrivateWorkspace()) return;
                const opened = entry.kind === 'court'
                    ? await window.openCourtReservation?.(entry.id, { signal })
                    : await window.openSportsBases?.(entry.id);
                if (signal.aborted || token !== generation) return;
                if (!opened) {
                    active = null; closeUi();
                    status(entry.kind === 'court' ? words.courtGone : words.baseGone);
                }
            } else {
                restoreMetadata();
                await restoreView(entry?.view);
            }
        } finally {
            if (token === generation) { restoring = false; previousView = readView(); finishPending(); }
        }
    }
    function opened(kind, row) {
        const id = paths.normalizedId(row?.id);
        if (!initialized || !id || protectedIntent()) return;
        entityRecords.set(`${kind}:${id}`, { id, nume: row.nume, oras: row.oras,
            ...(kind === 'court' ? { sport: row.sport, baza_sportiva_id: row.baza_sportiva_id } : { descriere: row.descriere }) });
        if (goingBack) { queuedEntity = { kind, id }; return; }
        const item = { kind, id };
        if (restoring) { active = item; updateMetadata(kind, row); return; }
        status('');
        const url = entityUrl(kind, row);
        if (currentEntry?.kind === kind && currentEntry.id === id && new URL(url).href === location.href) {
            if (currentEntry.closed) writeState({ ...currentEntry, closed: false }, location.href, true);
            active = item; updateMetadata(kind, row); return;
        }
        const view = kind === 'base' && hasBaseOrigin ? baseOrigin : previousView;
        baseOrigin = null; hasBaseOrigin = false;
        writeState({ ...currentEntry, view }, location.href, true);
        writeState({ ...item, direct: false }, url);
        active = item;
        updateMetadata(kind, row);
        previousView = readView();
    }
    function closed(kind, options = {}) {
        if (!active || active.kind !== kind || restoring || goingBack) return;
        active = null;
        controller?.abort(); ++generation;
        if (currentEntry?.kind === kind && !currentEntry.direct) {
            goingBack = true; restoreAfterClose = options?.toList === true;
            startPending(); history.back();
        } else {
            if (currentEntry?.kind === kind) writeState({ ...currentEntry, closed: true }, location.href, true);
            finishPending();
        }
    }
    async function popstate() {
        if (!initialized || protectedIntent()) return;
        const queued = queuedEntity;
        queuedEntity = null; goingBack = false;
        currentEntry = history.state?.[stateKey] || readLocation();
        if (!restoreAfterClose && (currentEntry.list || currentEntry.search) && currentEntry.pushed && !currentEntry.kind) {
            // A court opened from a list or search was closed outright: leave that address too.
            queuedEntity = queued; goingBack = true;
            history.back();
            return;
        }
        const entry = !restoreAfterClose && !currentEntry.kind ? { ...currentEntry, view: null } : currentEntry;
        restoreAfterClose = true;
        await applyEntry(entry);
        if (queued) await openUser(queued.kind, queued.id);
    }
    async function openUser(kind, value) {
        const id = paths.normalizedId(value);
        if (!id || protectedIntent() || foreignModal() || isPrivateWorkspace()) return false;
        if (goingBack) await whenSettled();
        const token = ++generation;
        restoring = false;
        controller?.abort(); controller = new AbortController();
        const signal = controller.signal;
        startPending(); status('');
        try {
            const opened = kind === 'court'
                ? await window.openCourtReservation?.(id, { signal })
                : await window.openSportsBases?.(id);
            if (signal.aborted || token !== generation) return false;
            if (!opened) status(kind === 'court' ? words.courtGone : words.baseGone);
            return !!opened;
        } finally { if (token === generation) finishPending(); }
    }
    // Opening a sport's court list shows its own address (ro/sporturi/fotbal/, or
    // ro/<oras>/fotbal/ once a city is chosen); closing it returns to the
    // previous address through history, so Back and Forward stay consistent.
    function syncListAddress(view) {
        if (restoring || goingBack || settle || active || protectedIntent() || foreignModal() || isPrivateWorkspace()) return;
        if (view?.kind === 'court-list') {
            const route = listRoute(view);
            if (!route) return;
            const url = new URL(route, appRoot);
            const here = new URL(location.href);
            if (currentEntry?.list && url.pathname === here.pathname) {
                // Keep the latest filters for Back from a court opened from this list.
                if (JSON.stringify(currentEntry.view) !== JSON.stringify(view)) writeState({ ...currentEntry, view }, location.href, true);
                return;
            }
            if (currentEntry?.list) {
                // Another city in the same open list: replace, do not stack entries.
                writeState({ ...currentEntry, view }, url.href, true);
            } else if (url.pathname === here.pathname) {
                // Already on this category page: the list now belongs to it.
                writeState({ ...currentEntry, view, list: true, pushed: false }, location.href, true);
            } else {
                writeState({ ...currentEntry, view: null }, location.href, true);
                writeState({ kind: null, view, list: true, pushed: true, direct: false }, url.href);
            }
            if (!active) restoreMetadata();
        } else if (!view && currentEntry?.list && !visible('modal-rezervare')) {
            if (currentEntry.pushed) {
                goingBack = true; restoreAfterClose = false;
                startPending(); history.back();
            } else writeState({ ...currentEntry, view: null, list: false }, location.href, true);
        }
    }
    // The search over every court has the address of the all-sports page
    // (ro/sporturi/), with that page's title. A typed query (?q=) is a search
    // result and is never indexed.
    function searchMetadata(query) {
        const route = paths.sportsPath(pageLang), canonical = new URL(route, canonicalRoot).href;
        const title = words.catalog, description = words.catalogText;
        document.title = query ? words.search(query) : title;
        for (const [selector, value] of [['link[rel="canonical"]', canonical], ['meta[name="description"]', description],
            ['meta[property="og:title"]', title], ['meta[property="og:description"]', description], ['meta[property="og:url"]', canonical],
            ['meta[name="twitter:title"]', title], ['meta[name="twitter:description"]', description],
            ['meta[name="robots"]', query || preLaunchNoindex ? 'noindex,follow' : 'index,follow']]) {
            const node = document.querySelector(selector);
            if (node) node.setAttribute(node.tagName === 'LINK' ? 'href' : 'content', value);
        }
        languageAlternates(Object.fromEntries(paths.LANGUAGES.map(language => [language, paths.sportsPath(language)])));
        const structured = byId('spotivity-seo-data'), seo = window.SpotivitySeoData;
        if (structured && seo) {
            try { structured.textContent = seo.serialize(seo.graphFor({ baseUrl: canonicalRoot.href, kind: 'catalog', lang: pageLang, route, title })); }
            catch { /* An unreviewed origin keeps the page's own graph. */ }
        }
    }
    function enterSearch(query = '') {
        if (!initialized || protectedIntent() || isPrivateWorkspace()) return false;
        const url = new URL(paths.sportsPath(pageLang), appRoot);
        const text = String(query).trim().slice(0, 100);
        if (text) url.searchParams.set('q', text);
        if (currentEntry?.search) writeState(currentEntry, url.href, true);
        else if (url.pathname === location.pathname) writeState({ ...currentEntry, view: { kind: 'search' }, search: true, pushed: false }, url.href, true);
        else {
            // An old shared ?q= on the page below must not survive the move to the search page.
            const below = new URL(location.href); below.searchParams.delete('q');
            writeState({ ...currentEntry, view: previousView?.kind === 'search' ? null : previousView }, below.href, true);
            writeState({ kind: null, view: { kind: 'search' }, search: true, pushed: true, direct: false }, url.href);
        }
        searchMetadata(text);
        return true;
    }
    function leaveSearch() {
        if (!currentEntry?.search) return false;
        if (currentEntry.pushed) {
            goingBack = true; restoreAfterClose = false;
            startPending(); history.back();
        } else {
            const url = new URL(location.href); url.searchParams.delete('q');
            writeState({ ...currentEntry, view: null, search: false }, url.href, true);
            restoreMetadata();
        }
        return true;
    }
    function initialize() {
        if (initialized) return;
        initialized = true;
        // pushState changes document.baseURI. Freeze trusted document-relative
        // resources/links first, so opening a modal cannot break the next link.
        freezeRelativeLinks();
        sourceMetadata = captureMetadata();
        const canonical = document.querySelector('link[rel="canonical"]')?.href || appRoot.href;
        const relative = initialDocumentUrl.pathname.startsWith(appRoot.pathname)
            ? initialDocumentUrl.pathname.slice(appRoot.pathname.length).replace(/index\.html$/, '') : '';
        canonicalRoot = new URL(canonical);
        if (relative && canonicalRoot.pathname.endsWith(relative)) canonicalRoot.pathname = canonicalRoot.pathname.slice(0, -relative.length);
        else if (relative) canonicalRoot = new URL(appRoot);
        canonicalRoot.search = ''; canonicalRoot.hash = '';
        currentEntry = readLocation();
        previousView = readView();
        if (!initialProtectedIntent) writeState(currentEntry, location.href, true);
        // The moving court rows rewrite their own style on every animation frame.
        // Those records never open or close a public view, so skip them before
        // measuring the dialogs (a forced style recalculation each frame).
        const motionOnly = record => record.type === 'attributes' && record.target.nodeType === 1
            && !!record.target.closest('.home-courts-strip');
        const observer = new MutationObserver(records => {
            if (restoring || goingBack || records.every(motionOnly)) return;
            if (active?.kind === 'court' && !visible('modal-rezervare')) closed('court');
            else if (active?.kind === 'base' && !visible('modal-baze-sportive')) closed('base');
            previousView = readView();
            syncListAddress(previousView);
        });
        observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['style', 'hidden', 'class', 'data-selected-base-id'], childList: true });
        document.addEventListener('click', event => {
            // A new explicit selection takes precedence over an older route
            // read, even when it was started by Back/Forward and is still pending.
            if ((!restoring && !settle) || goingBack || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            const target = event.target.closest?.('[data-discovery-court], [data-base-court], [data-base-id], [data-entity-court-id], [data-entity-base-id], [data-entity-booking], [data-entity-base], .card-teren-poza, .sports-base-card, button.card-sport[data-sport], #btn-top-cont, [data-profile-target]');
            if (!target) return;
            controller?.abort(); ++generation;
            restoring = false; active = null; finishPending();
        }, true);
        document.addEventListener('click', event => {
            const target = event.target.closest?.('[data-entity-court-id], [data-entity-base-id], [data-entity-booking], [data-entity-base]');
            if (!target || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            const kind = target.hasAttribute('data-entity-court-id') || target.hasAttribute('data-entity-booking') ? 'court' : 'base';
            const id = kind === 'court' ? target.dataset.entityCourtId || target.dataset.entityBooking : target.dataset.entityBaseId || target.dataset.entityBase;
            if (!paths.validId(id)) return;
            event.preventDefault();
            openUser(kind, id).catch(() => status(words.openFailed));
        });
        if (ready) start();
    }
    function start() {
        ready = true;
        if (!initialized || initialProtectedIntent || protectedIntent() || window.isSpotivityRecoveryCallback?.() || window.isSpotivityAuthCallback?.()) return;
        setTimeout(() => {
            // A generated sport page keeps its own content; a court or base address opens its dialog.
            if (currentEntry?.kind && !foreignModal() && !isPrivateWorkspace()) applyEntry(currentEntry).catch(() => status(words.failed));
        }, 0);
    }
    window.SpotivityNavigation = Object.freeze({
        courtUrl: row => entityUrl('court', row), baseUrl: row => entityUrl('base', row), language: pageLang, listRoute,
        openCourt: id => openUser('court', id), openBase: id => openUser('base', id),
        openCurrent: () => applyEntry(readLocation()), close: closed,
        enterSearch, leaveSearch,
        whenSettled,
        get pending() { return !!settle || restoring || goingBack; }
    });
    window.addEventListener('spotivity:public-court-opened', event => opened('court', event.detail?.court));
    window.addEventListener('spotivity:public-base-opening', () => { baseOrigin = readView(); hasBaseOrigin = true; });
    window.addEventListener('spotivity:public-base-opened', event => opened('base', event.detail?.base));
    window.addEventListener('spotivity:public-court-closed', event => closed('court', event.detail));
    window.addEventListener('spotivity:public-base-closed', event => closed('base', event.detail));
    window.addEventListener('spotivity:public-ready', start);
    window.addEventListener('popstate', () => { popstate().catch(() => status(words.failed)); });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize, { once: true });
    else initialize();
})();
