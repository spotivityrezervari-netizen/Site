/* Public page controls: the home quick search (sport + city), the city chooser
 * of the sport pages, "Locația mea" and the remembered city. Addresses come
 * from the generated route index; nothing here reads account data. */
(() => {
    'use strict';
    const paths = window.SpotivityEntityPaths;
    if (!paths) return;
    const lang = paths.LANGUAGES.includes(document.documentElement.lang) ? document.documentElement.lang : 'ro';
    const storageKey = 'spotivity-city';
    // Generated links are relative to this page's own address; opening a court changes location later.
    const pageUrl = new URL(window.location.href);
    const text = {
        ro: { allCities: 'Toate orașele', locating: 'Caut orașul cel mai apropiat…', nearest: (city, km) => `Cel mai apropiat oraș cu terenuri: ${city} (aprox. ${km} km).`, denied: 'Nu ai permis accesul la locație. Alege orașul din listă.', unavailable: 'Locația nu este disponibilă pe acest dispozitiv. Alege orașul din listă.', noCities: 'Nu există încă orașe cu terenuri pentru acest sport.', shown: count => count === 1 ? 'Un teren în orașul ales.' : `${count} terenuri în orașul ales.`, none: 'Niciun teren în orașul ales pentru acest sport.' },
        hu: { allCities: 'Minden város', locating: 'A legközelebbi várost keresem…', nearest: (city, km) => `A legközelebbi város pályákkal: ${city} (kb. ${km} km).`, denied: 'Nem engedélyezted a helymeghatározást. Válassz várost a listából.', unavailable: 'A helymeghatározás nem érhető el ezen az eszközön. Válassz várost a listából.', noCities: 'Ehhez a sporthoz még nincs város pályákkal.', shown: count => `${count} pálya a kiválasztott városban.`, none: 'A kiválasztott városban nincs pálya ehhez a sporthoz.' },
        en: { allCities: 'All cities', locating: 'Finding the nearest city…', nearest: (city, km) => `Nearest city with courts: ${city} (about ${km} km).`, denied: 'Location access was not allowed. Choose a city from the list.', unavailable: 'Location is not available on this device. Choose a city from the list.', noCities: 'No city has courts for this sport yet.', shown: count => count === 1 ? 'One court in the chosen city.' : `${count} courts in the chosen city.`, none: 'No court for this sport in the chosen city.' }
    }[lang];
    const routes = () => window.spotivitySeoRoutes || {};
    const cityEntries = () => Object.entries(routes().cities || {}).filter(([key, entry]) => /^[a-z0-9-]{1,60}$/.test(key) && entry && typeof entry === 'object');
    const validRoute = value => typeof value === 'string' && /^(?:(?:ro|hu|en)\/(?:[a-z0-9-]+\/)*)?$/.test(value) && value.length <= 240;
    const goTo = route => { if (validRoute(route)) window.location.assign(new URL(route || './', window.siteHomeUrl?.() || document.baseURI).href); };

    function rememberedCity() {
        try { return window.localStorage.getItem(storageKey) || ''; } catch { return ''; }
    }
    function remember(city) {
        try { if (city) window.localStorage.setItem(storageKey, city); else window.localStorage.removeItem(storageKey); }
        catch { /* The choice still applies to this page. */ }
    }
    // The hidden global city filter drives the live court lists of every page.
    let wantedCity = null;
    function syncGlobal(city) {
        wantedCity = city;
        const select = document.getElementById('filtru-oras-global');
        if (!select) return;
        const option = city ? [...select.options].find(item => item.value !== 'ALL' && paths.citySlug(item.value) === paths.citySlug(city)) : select.querySelector('option[value="ALL"]');
        if (!option || select.value === option.value) return;
        select.value = option.value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    function watchGlobal() {
        const select = document.getElementById('filtru-oras-global');
        if (!select) return;
        // The options arrive with the live catalog; apply the choice made before that.
        new MutationObserver(() => { if (wantedCity !== null) syncGlobal(wantedCity); }).observe(select, { childList: true });
    }
    function distanceKm(a, b) {
        const rad = value => value * Math.PI / 180;
        const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
        const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
        return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
    }
    // "Locația mea": the browser asks the visitor; the position never leaves the page.
    function nearest(options, status, choose) {
        const candidates = options.filter(option => Number.isFinite(Number(option.dataset.lat)) && Number.isFinite(Number(option.dataset.lon)));
        if (!candidates.length) { status.textContent = text.noCities; return; }
        if (!navigator.geolocation) { status.textContent = text.unavailable; return; }
        status.textContent = text.locating;
        navigator.geolocation.getCurrentPosition(position => {
            const here = { lat: position.coords.latitude, lon: position.coords.longitude };
            let best = null, bestDistance = Infinity;
            for (const option of candidates) {
                const distance = distanceKm(here, { lat: Number(option.dataset.lat), lon: Number(option.dataset.lon) });
                if (distance < bestDistance) { best = option; bestDistance = distance; }
            }
            status.textContent = text.nearest(best.textContent.replace(/\s*\(\d+\)$/, ''), Math.max(1, Math.round(bestDistance)));
            choose(best);
        }, error => {
            status.textContent = error?.code === 1 ? text.denied : text.unavailable;
        }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
    }

    // Home quick search: Alege sportul + Alege orașul + Caută.
    function quickSearch() {
        const form = document.getElementById('home-quick-search');
        const sportSelect = document.getElementById('home-quick-sport');
        const citySelect = document.getElementById('home-quick-city');
        if (!form || !sportSelect || !citySelect) return;
        const remembered = paths.citySlug(rememberedCity());
        function fillCities() {
            const sport = sportSelect.value, previous = citySelect.value || remembered;
            const entries = cityEntries().filter(([, entry]) => !sport || entry.sports?.[sport])
                .sort((a, b) => String(a[1].names?.[lang] || '').localeCompare(String(b[1].names?.[lang] || ''), lang));
            const all = document.createElement('option');
            all.value = ''; all.textContent = text.allCities;
            const options = entries.map(([key, entry]) => {
                const option = document.createElement('option');
                option.value = key; option.textContent = String(entry.names?.[lang] || entry.names?.ro || key);
                option.dataset.city = String(entry.names?.ro || '');
                return option;
            });
            citySelect.replaceChildren(all, ...options);
            citySelect.value = options.some(option => option.value === previous) ? previous : '';
        }
        fillCities();
        sportSelect.addEventListener('change', fillCities);
        citySelect.addEventListener('change', () => {
            const city = citySelect.selectedOptions[0]?.dataset.city || '';
            remember(city);
            syncGlobal(city);
        });
        form.addEventListener('submit', event => {
            event.preventDefault();
            const sport = paths.sportKey(sportSelect.value), key = citySelect.value;
            const entry = key ? routes().cities?.[key] : null;
            if (entry?.names?.ro) remember(entry.names.ro);
            if (sport && entry) goTo(entry.sports?.[sport]?.[lang] || entry.routes?.[lang]);
            else if (entry) goTo(entry.routes?.[lang]);
            else if (sport) goTo(paths.sportPath(sport, lang));
            // Nothing chosen: list every bookable court at once, as the old
            // "Rezervă un teren" button did; the sports page is the fallback.
            else if (typeof window.openCourtSearch === 'function') window.openCourtSearch('', event.submitter || form.querySelector('[type="submit"]'));
            else goTo(paths.sportsPath(lang));
        });
    }

    // Sport pages: the city list filters in place; a city's own sport page opens another city.
    function cityChooser() {
        const chooser = document.querySelector('[data-city-chooser]');
        const select = chooser?.querySelector('select');
        if (!chooser || !select) return;
        const status = chooser.querySelector('[data-city-status]');
        const navigate = chooser.dataset.cityChooser === 'navigate';
        const options = [...select.options];
        function filterCards() {
            const city = select.selectedOptions[0]?.dataset.city || '';
            const cards = [...document.querySelectorAll('[data-home-courts] [data-seo-court-id][data-city]')];
            let shown = 0;
            for (const card of cards) {
                const match = !city || paths.citySlug(card.dataset.city) === paths.citySlug(city);
                card.hidden = !match;
                if (match) shown++;
            }
            if (status && cards.length) status.textContent = city ? (shown ? text.shown(shown) : text.none) : '';
        }
        function choose(option, fromVisitor) {
            const city = option?.dataset.city || '';
            if (fromVisitor) remember(city);
            if (navigate) {
                // The generated option holds a page-relative link to that city's sport page.
                const href = option?.getAttribute('data-href') || '';
                if (!fromVisitor || !/^(?:\.\.\/)*(?:(?:ro|hu|en)\/(?:[a-z0-9-]+\/)*)?$/.test(href)) return;
                const target = new URL(href || './', pageUrl);
                if (target.origin === window.location.origin && target.pathname !== window.location.pathname) window.location.assign(target.href);
                return;
            }
            select.value = option?.value || '';
            filterCards();
            syncGlobal(city);
        }
        select.addEventListener('change', () => choose(select.selectedOptions[0], true));
        chooser.querySelector('[data-near-me]')?.addEventListener('click', () => {
            nearest(options.filter(option => option.value), status || document.createElement('p'), option => {
                select.value = option.value;
                choose(option, true);
            });
        });
        if (!navigate) {
            // The city chosen on an earlier visit is preselected.
            const remembered = paths.citySlug(rememberedCity());
            const option = remembered && options.find(item => item.value === remembered);
            if (option) choose(option, false);
            // Live cards replace the generated ones: keep the chosen city applied.
            document.querySelectorAll('[data-home-courts]').forEach(strip => new MutationObserver(filterCards).observe(strip, { childList: true }));
        }
    }
    function init() {
        watchGlobal();
        quickSearch();
        cityChooser();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
    else init();
})();
