/* Public discovery shares the existing, RLS-checked reservation form. */
(() => {
    'use strict';
    const labels = {
        ro: { home_search: 'Caută teren sau bază', home_search_nav: 'Teren sau bază', home_search_hint: 'Caută după teren, bază sportivă, sport sau oraș, în toate orașele.', home_search_placeholder: 'Teren, bază, sport sau oraș', loading: 'Se încarcă…', error: 'Terenurile nu au putut fi încărcate.', basesError: 'Bazele sportive nu au putut fi încărcate.', retry: 'Încearcă din nou', empty: 'Nu sunt terenuri disponibile în acest oraș.', emptyAll: 'Curând disponibil — încă nu sunt terenuri publicate pentru acest sport.', noBasesAll: 'Curând disponibil — încă nu sunt baze sportive publicate.',noResults: 'Nu am găsit terenuri sau baze sportive. Încearcă alt nume, sport sau oraș.', noBases: 'Nu sunt baze sportive disponibile în acest oraș.', hour: 'Lei/oră', results: 'terenuri găsite', baseFound: 'bază sportivă', basesFound: 'baze sportive', reserve: 'Rezervă', booking: 'Se deschide terenul…', bookingError: 'Terenul nu mai este disponibil sau nu a putut fi deschis. Încearcă din nou.', close: 'Închide', singleCourt: 'teren', courts: 'terenuri' },
        hu: { home_search: 'Pálya vagy sportközpont keresése', home_search_nav: 'Pálya vagy központ', home_search_hint: 'Keress pálya, sportközpont, sport vagy város alapján, minden városban.', home_search_placeholder: 'Pálya, sportközpont, sport vagy város', loading: 'Betöltés…', error: 'A pályákat nem sikerült betölteni.', basesError: 'A sportközpontokat nem sikerült betölteni.', retry: 'Újrapróbálkozás', empty: 'Ebben a városban nincsenek elérhető pályák.', emptyAll: 'Hamarosan — ehhez a sporthoz még nincsenek közzétett pályák.', noBasesAll: 'Hamarosan — még nincsenek közzétett sportközpontok.',noResults: 'Nincs találat. Próbálj más nevet, sportot vagy várost.', noBases: 'Ebben a városban nincsenek elérhető sportközpontok.', hour: 'Lej/óra', results: 'talált pálya', baseFound: 'sportközpont', basesFound: 'sportközpont', reserve: 'Foglalás', booking: 'Pálya megnyitása…', bookingError: 'A pálya nem érhető el. Próbáld újra.', close: 'Bezárás', singleCourt: 'pálya', courts: 'pálya' },
        en: { home_search: 'Find a court or centre', home_search_nav: 'Court or centre', home_search_hint: 'Search by court, sports centre, sport or city, across all cities.', home_search_placeholder: 'Court, centre, sport or city', loading: 'Loading…', error: 'Courts could not be loaded.', basesError: 'Sports centres could not be loaded.', retry: 'Try again', empty: 'No courts are available in this city.', emptyAll: 'Coming soon — no courts have been published for this sport yet.', noBasesAll: 'Coming soon — no sports centres have been published yet.',noResults: 'No courts or sports centres found. Try another name, sport or city.', noBases: 'No sports centres are available in this city.', hour: 'RON/hour', results: 'courts found', baseFound: 'sports centre', basesFound: 'sports centres', reserve: 'Book', booking: 'Opening court…', bookingError: 'The court is unavailable or could not be opened. Please try again.', close: 'Close', singleCourt: 'court', courts: 'courts' }
    };
    for (const [language, copy] of Object.entries(labels)) {
        if (window.dict?.[language]) {
            for (const key of ['home_search', 'home_search_nav', 'home_search_hint', 'home_search_placeholder']) window.dict[language][key] = copy[key];
        }
    }
    const t = key => (labels[window.lang] || labels.ro)[key];
    const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim();
    const cityName = value => String(value || '').trim().replace(/\.+$/, '');
    const ordinaryClick = event => event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
    const node = (tag, className, text) => {
        const result = document.createElement(tag);
        if (className) result.className = className;
        if (text !== undefined) result.textContent = text;
        return result;
    };
    const action = (text, handler, className = 'sports-bases-action') => {
        const result = node('button', className, text);
        result.type = 'button';
        result.addEventListener('click', handler);
        return result;
    };

    function init() {
        const modal = document.getElementById('modal-cautare-terenuri');
        const input = document.getElementById('home-search-input');
        const results = document.getElementById('home-search-results');
        const status = document.getElementById('home-search-status');
        const directory = document.getElementById('home-bases-directory');
        const strips = [...document.querySelectorAll('[data-home-courts]')];
        if (!modal || !input || !results || !directory) return;
        let courts = [], bases = [];
        let courtsState = 'loading', basesState = 'loading';
        let loadGeneration = 0, bookingGeneration = 0;
        let authGeneration = 0, observedIdentity;
        let bookingController = null, loadingController = null;
        let bookingBusy = false, previousFocus = null;
        const isOpen = () => modal.style.display === 'flex';
        const translatedSport = court => window.dict?.[window.lang]?.[window.normalizeSportName(court.sport).toLowerCase()] || court.sport;
        // A city page (ro/<oras>/<sport>/) shows only its own city until
        // the visitor picks another city in the header filter.
        const pageCity = document.body.dataset.categoryCity || '';
        let visitorChoseCity = false;
        const selectedCity = () => {
            const value = document.getElementById('filtru-oras-global')?.value || 'ALL';
            return pageCity && !visitorChoseCity && value === 'ALL' ? pageCity : value;
        };
        const sameCity = (a, b) => window.SpotivityEntityPaths?.citySlug
            ? window.SpotivityEntityPaths.citySlug(a) === window.SpotivityEntityPaths.citySlug(b) : cityName(a) === cityName(b);
        const matchesCity = court => selectedCity() === 'ALL' || sameCity(court.oras, selectedCity());

        function message(container, text, retry = false) {
            container.replaceChildren(node('p', 'home-discovery-message', text));
            if (retry) container.append(action(t('retry'), load));
        }
        function cancelBooking() {
            bookingGeneration++;
            bookingController?.abort();
            bookingController = null;
            bookingBusy = false;
            document.querySelectorAll('[data-discovery-court]').forEach(button => { button.disabled = false; button.removeAttribute('aria-disabled'); });
        }
        // A search has its own shareable address (?q=...). Search results are
        // never indexed: robots becomes noindex while the search is open.
        const robots = document.querySelector('meta[name="robots"]');
        let robotsBefore = null, searchPath = null;
        function syncSearchAddress(open) {
            // An administrator's site preview keeps the management session address.
            const preview = document.getElementById('admin-site-preview');
            if (preview && !preview.hidden) return;
            const url = new URL(location.href);
            const query = open ? input.value.trim().slice(0, 100) : '';
            if (!open && searchPath !== null && url.pathname !== searchPath) {
                // A court opened from the results now owns the address and metadata.
                robotsBefore = null; searchPath = null;
                return;
            }
            // The search over every court lives at ro/sporturi/ (the generated
            // all-courts page); the navigation module owns that history entry,
            // its metadata and robots (?q= results stay noindex).
            const navigation = window.SpotivityNavigation;
            if (navigation?.enterSearch && (open ? navigation.enterSearch(query) : navigation.leaveSearch())) {
                searchPath = open ? new URL(location.href).pathname : null;
                return;
            }
            if (query) url.searchParams.set('q', query); else url.searchParams.delete('q');
            if (url.href !== location.href) history.replaceState(history.state, '', url.href);
            if (open) {
                searchPath = url.pathname;
                if (robots && robotsBefore === null) robotsBefore = robots.getAttribute('content');
                robots?.setAttribute('content', 'noindex,follow');
            } else {
                if (robots && robotsBefore !== null) robots.setAttribute('content', robotsBefore);
                robotsBefore = null; searchPath = null;
            }
        }
        function close(restoreFocus = true) {
            cancelBooking();
            if (isOpen()) syncSearchAddress(false);
            modal.style.display = 'none';
            if (restoreFocus && previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
        }
        async function reserve(court, feedback) {
            if (bookingBusy) return;
            bookingBusy = true;
            const token = ++bookingGeneration;
            bookingController = new AbortController();
            const controller = bookingController;
            const timeout = setTimeout(() => controller.abort(), 15000);
            document.querySelectorAll('[data-discovery-court]').forEach(button => { button.disabled = true; button.setAttribute('aria-disabled', 'true'); });
            feedback.textContent = t('booking');
            try {
                const opened = await window.openCourtReservation?.(court.id, { signal: controller.signal });
                if (token !== bookingGeneration) return;
                if (opened) {
                    feedback.textContent = '';
                    if (isOpen()) close(false);
                } else feedback.textContent = t('bookingError');
            } catch {
                if (token === bookingGeneration) feedback.textContent = t('bookingError');
            } finally {
                clearTimeout(timeout);
                if (token === bookingGeneration) cancelBooking();
            }
        }
        function courtCard(court, feedback) {
            const card = node('a', 'home-court-card');
            card.href = window.SpotivityNavigation.courtUrl(court);
            card.addEventListener('click', event => {
                if (!ordinaryClick(event)) return;
                event.preventDefault();
                reserve(court, feedback);
            });
            card.dataset.discoveryCourt = String(court.id);
            card.disabled = bookingBusy;
            if (bookingBusy) card.setAttribute('aria-disabled', 'true');
            card.setAttribute('aria-label', `${t('reserve')} ${court.nume}, ${translatedSport(court)}, ${cityName(court.oras)}`);
            const image = node('img', 'home-court-photo');
            const photo = window.spotivityPhotoUrl?.(court.poza, 480);
            image.src = photo || window.appAssetUrl('assets/imagini/spotivity-256.webp');
            // A real court photo is described for image search; the logo fallback is decorative.
            image.alt = photo ? `${court.nume} – ${translatedSport(court)}, ${cityName(court.oras)}` : '';
            image.width = 240; image.height = 160; image.loading = 'lazy'; image.decoding = 'async';
            image.addEventListener('error', () => { image.remove(); }, { once: true });
            const details = node('span', 'home-court-details');
            details.append(node('strong', '', court.nume), node('span', 'home-court-meta', `${translatedSport(court)} · ${cityName(court.oras)}`));
            if (court.pret !== null && court.pret !== undefined && Number.isFinite(Number(court.pret))) {
                details.append(node('span', 'home-court-price', `${new Intl.NumberFormat(window.lang === 'hu' ? 'hu-HU' : window.lang === 'en' ? 'en-GB' : 'ro-RO').format(Number(court.pret))} ${t('hour')}`));
            }
            card.append(image, details);
            return card;
        }
        function renderCourts() {
            for (const strip of strips) {
                strip.setAttribute('aria-busy', String(courtsState === 'loading'));
                const sport = window.normalizeSportName(strip.dataset.homeCourts);
                strip.setAttribute('aria-label', `${window.dict?.[window.lang]?.[sport.toLowerCase()] || sport} — ${selectedCity()}`);
                if (courtsState !== 'ready') {
                    if (courtsState === 'loading' && strip.querySelector('[data-seo-court-id]')) continue;
                    message(strip, t(courtsState === 'loading' ? 'loading' : 'error'), courtsState === 'error');
                    continue;
                }
                const visible = courts.filter(court => matchesCity(court) && window.normalizeSportName(court.sport) === sport);
                strip.replaceChildren();
                const feedback = strip.parentElement.querySelector('.home-courts-status') || node('p', 'home-courts-status');
                feedback.setAttribute('role', 'status');
                strip.after(feedback);
                if (!visible.length) message(strip, t(selectedCity() === 'ALL' ? 'emptyAll' : 'empty'));
                else visible.forEach(court => strip.append(courtCard(court, feedback)));
            }
        }
        function renderBases() {
            directory.setAttribute('aria-busy', String(basesState === 'loading' || courtsState === 'loading'));
            if (basesState === 'loading' || courtsState === 'loading') return message(directory, t('loading'));
            if (basesState === 'error' || courtsState === 'error') return message(directory, t('basesError'), true);
            const visible = bases.filter(base => matchesCity(base) && courts.some(court => court.baza_sportiva_id === base.id));
            directory.replaceChildren();
            if (!visible.length) return message(directory, t(selectedCity() === 'ALL' ? 'noBasesAll' : 'noBases'));
            for (const base of visible) directory.append(baseCard(base, 'homeBaseId', () => window.openSportsBases?.(base.id)));
        }
        // One sports-base card: the homepage directory and the search results share it.
        function baseCard(base, idKey, open) {
            const card = node('a', 'sports-base-card');
            card.href = window.SpotivityNavigation.baseUrl(base);
            card.addEventListener('click', event => {
                if (!ordinaryClick(event)) return;
                event.preventDefault();
                open();
            });
            card.dataset[idKey] = base.id;
            const photo = window.createSportsBasePhoto?.(base, 'sports-base-photo');
            card.classList.toggle('has-base-cover', !!photo);
            photo?.addEventListener('error', () => card.classList.remove('has-base-cover'), { once: true });
            const media = node('span', 'sports-base-card-media');
            if (photo) media.append(photo);
            const avatar = window.createSportsBaseAvatar?.(base);
            if (avatar) media.append(avatar);
            const content = node('span', 'sports-base-card-content');
            const heading = node('span', 'sports-base-card-heading');
            const count = courts.filter(court => court.baza_sportiva_id === base.id).length;
            heading.append(node('strong', 'sports-base-name', base.nume),
                node('span', 'sports-base-count', `${count} ${t(count === 1 ? 'singleCourt' : 'courts')}`));
            content.append(node('span', 'sports-base-city', cityName(base.oras)), heading);
            if (base.descriere?.trim()) content.append(node('span', 'home-base-summary', base.descriere));
            card.append(media, content);
            return card;
        }
        function renderSearch() {
            results.setAttribute('aria-busy', String(courtsState === 'loading'));
            status.textContent = '';
            if (courtsState !== 'ready') return message(results, t(courtsState === 'loading' ? 'loading' : 'error'), courtsState === 'error');
            const words = normalize(input.value).split(/\s+/).filter(Boolean);
            // Deliberately ignore the homepage city/sport filters here.
            // A court is also found by its sports base name ("Transil fotbal").
            const baseNames = new Map(bases.map(base => [base.id, base.nume]));
            const visible = courts.filter(court => {
                const text = normalize([court.nume, court.sport, translatedSport(court), cityName(court.oras), baseNames.get(court.baza_sportiva_id) || ''].join(' '));
                return words.every(word => text.includes(word));
            });
            // Bases with at least one published court, matched by name or city,
            // are listed first; a typed search is needed so the list stays short.
            const foundBases = !words.length || basesState !== 'ready' ? [] : bases.filter(base =>
                courts.some(court => court.baza_sportiva_id === base.id)
                && words.every(word => normalize([base.nume, cityName(base.oras)].join(' ')).includes(word)));
            results.replaceChildren();
            const counts = [`${visible.length} ${t('results')}`];
            if (foundBases.length) counts.unshift(`${foundBases.length} ${t(foundBases.length === 1 ? 'baseFound' : 'basesFound')}`);
            status.textContent = counts.join(' · ');
            if (!visible.length && !foundBases.length) return message(results, t('noResults'));
            if (foundBases.length) {
                const list = node('div', 'home-search-bases');
                foundBases.forEach(base => list.append(baseCard(base, 'searchBaseId', () => { close(); window.openSportsBases?.(base.id); })));
                results.append(list);
            }
            visible.forEach(court => results.append(courtCard(court, status)));
        }
        function render() {
            renderCourts(); renderBases();
            if (isOpen()) renderSearch();
            input.placeholder = t('home_search_placeholder');
            document.getElementById('inchide-cautare-terenuri').setAttribute('aria-label', t('close'));
        }
        async function readPublicRows(table, fields, activeColumn, signal) {
            return window.spotivityReadAllRows(() => db.from(table).select(fields).eq(activeColumn, true)
                .order('nume').order('id').abortSignal(signal));
        }
        async function load({ quiet = false, isCurrent = null } = {}) {
            const token = ++loadGeneration;
            loadingController?.abort();
            loadingController = new AbortController();
            const controller = loadingController;
            const timeout = setTimeout(() => controller.abort(), 15000);
            let current = () => token === loadGeneration
                && (typeof isCurrent !== 'function' || isCurrent());
            if (!quiet) {
                courtsState = basesState = 'loading';
                render();
            }
            try {
                const initialAuth = await db.auth.getSession();
                if (!current()) return false;
                if (initialAuth.error) throw initialAuth.error;
                const identity = initialAuth.data?.session?.user?.id || null;
                const capturedAuth = authGeneration;
                const currentLoad = current;
                current = () => currentLoad() && capturedAuth === authGeneration;
                const reads = await Promise.allSettled([
                    readPublicRows('terenuri', 'id,nume,sport,oras,pret,poza,baza_sportiva_id,este_activ', 'este_activ', controller.signal),
                    window.readSportsBasePresentation(fields => readPublicRows('baze_sportive', fields, 'este_activa', controller.signal))
                ]);
                const latestAuth = await db.auth.getSession();
                if (!current()) return false;
                if (latestAuth.error) throw latestAuth.error;
                if (identity !== (latestAuth.data?.session?.user?.id || null)) return false;
                for (const [index, read] of reads.entries()) {
                    const value = read.status === 'fulfilled' ? read.value : null;
                    const ok = value && !value.error && Array.isArray(value.data);
                    if (index === 0) { courtsState = ok ? 'ready' : 'error'; courts = ok ? value.data.filter(court => court.este_activ === true) : []; }
                    else { basesState = ok ? 'ready' : 'error'; bases = ok ? value.data.filter(base => base.este_activa === true) : []; }
                }
                return courtsState === 'ready' && basesState === 'ready';
            } catch {
                if (current()) courtsState = basesState = 'error';
                return false;
            } finally {
                clearTimeout(timeout);
                if (current()) render();
            }
        }
        window.refreshSpotivityDiscovery = options => load({ ...options, quiet: true });
        for (const button of document.querySelectorAll('[data-seo-court-id]')) {
            button.dataset.discoveryCourt = button.dataset.seoCourtId;
            button.addEventListener('click', event => {
                if (button.matches('a[href]')) {
                    if (!ordinaryClick(event)) return;
                    event.preventDefault();
                }
                const strip = button.closest('[data-home-courts]');
                let feedback = strip?.parentElement.querySelector('.home-courts-status');
                if (!feedback && strip) {
                    feedback = node('p', 'home-courts-status');
                    feedback.setAttribute('role', 'status');
                    strip.after(feedback);
                }
                if (!feedback) {
                    feedback = document.getElementById('entity-navigation-status') || node('p', 'home-courts-status');
                    feedback.id = 'entity-navigation-status';
                    feedback.setAttribute('role', 'status');
                    if (!feedback.isConnected) button.parentElement.after(feedback);
                }
                if (feedback) reserve({ id: button.dataset.seoCourtId }, feedback);
            });
        }
        window.closeCourtSearch = close;
        window.openCourtSearch = (query = '', trigger = null) => {
            previousFocus = trigger || document.activeElement;
            cancelBooking();
            input.value = String(query);
            modal.style.display = 'flex';
            syncSearchAddress(true);
            renderSearch();
            input.focus({ preventScroll: true });
        };
        input.addEventListener('input', () => { cancelBooking(); syncSearchAddress(true); renderSearch(); });
        document.getElementById('inchide-cautare-terenuri').addEventListener('click', () => close());
        modal.addEventListener('click', event => { if (event.target === modal) close(); });
        modal.addEventListener('keydown', event => {
            if (event.key === 'Escape') { event.preventDefault(); close(); }
            if (event.key !== 'Tab') return;
            const items = [...modal.querySelectorAll('a[href],input:not([disabled]),button:not([disabled])')]
                .filter(item => item.tabIndex >= 0 && item.getClientRects().length && getComputedStyle(item).visibility !== 'hidden');
            if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items.at(-1)?.focus(); }
            else if (!event.shiftKey && document.activeElement === items.at(-1)) { event.preventDefault(); items[0]?.focus(); }
        });
        document.getElementById('filtru-oras-global')?.addEventListener('change', event => {
            if (!event.spotivityPreset) visitorChoseCity = true;
            cancelBooking(); render();
        });
        window.addEventListener('spotivity:language', render);
        window.addEventListener('spotivity:base-updated', event => {
            if (!event.detail?.id) return;
            bases = bases.map(base => base.id === event.detail.id ? { ...base, ...event.detail } : base);
            renderBases();
        });
        window.addEventListener('spotivity:booking-ready', () => { cancelBooking(); render(); });
        db.auth.onAuthStateChange((event, session) => {
            const identity = session?.user?.id || null;
            const changed = observedIdentity !== undefined && observedIdentity !== identity;
            observedIdentity = identity;
            if (changed) {
                authGeneration++;
                // Supabase Auth methods run after the synchronous SDK callback.
                setTimeout(() => window.refreshSpotivityDiscovery(), 0);
            }
        });
        window.spotivityDiscoveryReady = load();
        // Opening a shared search address (?q=...) shows the same search again.
        const sharedQuery = new URL(location.href).searchParams.get('q');
        if (sharedQuery !== null && !window.isSpotivityAuthCallback?.() && !window.isSpotivityRecoveryCallback?.()) {
            window.openCourtSearch(sharedQuery.slice(0, 100));
        }
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
    else init();
})();
