// Court catalog loading, city filters, availability search and court entry point.
// Factories share one explicit context; only app.js controls initialization.
(() => {
    'use strict';
    const modules = window.SpotivityModules ||= {};
    modules.publicCourts = function(context) {
        const { db, state, services } = context;
        // Sport photo behind the court list and inside its dialog.
        function aplicaFundalSport() {
            const bgDiv = document.getElementById('fundal-imagine-sport');
            if (!bgDiv || !state.sport) return;
            services.ui.setSportBackground(bgDiv, state.sport);
            bgDiv.style.opacity = '1';
            const modalContinut = document.querySelector('#modal-terenuri .modal-continut');
            if (modalContinut) services.ui.setSportBackground(modalContinut, state.sport, true);
        }
        let filterRequest = 0, baseCourtRequest = 0, catalogRefresh = 0;
        let citiesInitialized = false;
        async function incarcaTerenuri() {
            const generation = state.authGeneration, identity = state.user?.id || null;
            const { data, error } = await window.spotivityReadAllRows(() => db.from('terenuri').select('*').order('id'));
            if (error || !data || generation !== state.authGeneration || identity !== (state.user?.id || null)) return false;
            state.courts = data;
            return true;
        }
        function populeazaFiltruOrase() {
            const selectOras = document.getElementById('filtru-oras-global');
            if (!selectOras) return;
            let selectedCity = selectOras.value || 'ALL';
            if (!citiesInitialized) {
                // The last city the visitor chose is preselected on the next visit.
                try { selectedCity = window.localStorage.getItem('spotivity-city') || selectedCity; }
                catch { /* The filter still works if browser storage is disabled. */ }
            }

            const oraseUnice = [...new Set(state.courts.map(t => t.oras ? t.oras.trim().replace(/\.+$/, '') : '').filter(o => o !== ''))];
            oraseUnice.sort((a, b) => a.localeCompare(b));

            let html = `<option value="ALL">${window.lang === 'hu' ? 'Minden város' : (window.lang === 'en' ? 'All Cities' : 'Toate Orașele')}</option>`;
            oraseUnice.forEach(oras => {
                html += `<option value="${window.escapeHtml(oras)}">${window.escapeHtml(oras)}</option>`;
            });

            selectOras.innerHTML = html;
            // A city page (ro/<oras>/<sport>/) starts filtered on its own city.
            const pageCity = document.body.dataset.categoryCity;
            const citySlug = window.SpotivityEntityPaths?.citySlug;
            if (!citiesInitialized && pageCity && citySlug) {
                selectedCity = Array.from(selectOras.options).find(option => option.value !== 'ALL'
                    && citySlug(option.value) === citySlug(pageCity))?.value || selectedCity;
            }
            selectOras.value = Array.from(selectOras.options).some(option => option.value === selectedCity)
                ? selectedCity : 'ALL';
            citiesInitialized = true;
            const change = new Event('change');
            change.spotivityPreset = true;
            selectOras.dispatchEvent(change);
        }
        window.refreshSpotivityPublicCatalog = async function() {
            const refresh = ++catalogRefresh;
            const generation = state.authGeneration;
            const identity = state.user?.id || null;
            const current = () => refresh === catalogRefresh && generation === state.authGeneration
                && identity === (state.user?.id || null);
            try {
                const initialAuth = await db.auth.getSession();
                if (!current() || initialAuth.error) return false;
                const authenticatedIdentity = initialAuth.data?.session?.user?.id || null;
                // Keep the current page intact until the refreshed catalog is
                // ready. This operation never opens or changes a booking form.
                const { data, error } = await window.spotivityReadAllRows(() => db.from('terenuri').select('*').order('id'));
                const latestAuth = await db.auth.getSession();
                if (!current() || latestAuth.error || error || !Array.isArray(data)
                    || authenticatedIdentity !== (latestAuth.data?.session?.user?.id || null)) return false;
                state.courts = data;
                const cities = document.getElementById('filtru-oras-global');
                const selectedCity = cities?.value || 'ALL';
                populeazaFiltruOrase();
                if (cities) cities.value = Array.from(cities.options).some(option => option.value === selectedCity)
                    ? selectedCity : 'ALL';
                if (typeof window.refreshSpotivityDiscovery === 'function') {
                    const loaded = await window.refreshSpotivityDiscovery({ isCurrent: current });
                    if (!current() || loaded === false) return false;
                }
                return current();
            } catch (_) {
                return false;
            }
        };
        window.closeSpotivityPublicCourts = function() {
            catalogRefresh++;
            filterRequest++;
            baseCourtRequest++;
            clearTimeout(searchTimer);
            services.bookings?.invalidate();
            for (const id of ['modal-terenuri', 'modal-rezervare']) {
                const modal = document.getElementById(id);
                if (modal) modal.style.display = 'none';
            }
            services.ui.resetSportBackground();
        };
        let searchTimer;
        const normalizaNume = value => String(value ?? '').normalize('NFD')
            .replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('ro-RO').trim();
        async function aplicaFiltruSiDeseneazaTerenuri() {
            const request = ++filterRequest;
            const searchText = normalizaNume(document.getElementById('filtru-nume')?.value);
            const dataSelectataDinFiltru = document.getElementById('filtru-data').value;
            const filtruOra = document.getElementById('filtru-ora');
            const containerDinamicTerenuri = document.getElementById('container-dinamic-terenuri');
            containerDinamicTerenuri.innerHTML = `<p style="color:white; width:100%; text-align:center;">${window.dict[window.lang]['se_cauta']}</p>`;
            const loaded = await incarcaTerenuri();
            if (request !== filterRequest) return;
            if (!loaded) { containerDinamicTerenuri.textContent = services.ui.availabilityText(true); return; }

            const orasSelectat = document.getElementById('filtru-oras-global')?.value || 'ALL';
            const terenuriPentruAcestSport = state.courts.filter(t =>
                window.normalizeSportName(t.sport) === state.sport &&
                t.este_activ !== false && (orasSelectat === 'ALL' || (t.oras && t.oras.trim().replace(/\.+$/, '') === orasSelectat)));
            const selectedHour = filtruOra.value;
            const availableHours = window.bookingHourOptions.filter(hour =>
                terenuriPentruAcestSport.some(court => window.getCourtBookingHours(court).includes(hour)));
            filtruOra.innerHTML = `<option value="ALL" data-i18n="toate_orele">${window.dict[window.lang]['toate_orele']}</option>` +
                availableHours.map(hour => `<option value="${hour}">${hour}</option>`).join('');
            filtruOra.value = availableHours.includes(selectedHour) ? selectedHour : 'ALL';
            const oraAleasa = filtruOra.value;
            let terenuriDisponibile = terenuriPentruAcestSport.filter(court => {
                const hours = window.getCourtBookingHours(court);
                return hours.length > 0 && (oraAleasa === 'ALL' || hours.includes(oraAleasa));
            });
            if (oraAleasa !== 'ALL') {
                const {data: rezervari, error} = await window.spotivityReadAllRows(() => db.from('rezervari_disponibilitate').select('id,teren,ora')
                    .eq('data_str', dataSelectataDinFiltru).eq('ora', oraAleasa).order('id'));
                if (request !== filterRequest) return;
                if (error || !rezervari) { containerDinamicTerenuri.textContent = services.ui.availabilityText(true); return; }
                terenuriDisponibile = terenuriDisponibile.filter(court => !rezervari.some(rez => rez.teren === court.nume));
            }
            terenuriDisponibile = terenuriDisponibile.filter(court => normalizaNume(court.nume).includes(searchText));
            containerDinamicTerenuri.innerHTML = '';
            if (terenuriDisponibile.length === 0 && searchText) {
                containerDinamicTerenuri.textContent = window.dict[window.lang]['niciun_teren_cautare'];
                return;
            }
            if (terenuriDisponibile.length === 0) {
                containerDinamicTerenuri.textContent = '0' + (oraAleasa === 'ALL' ? '' : ` / ${oraAleasa}`);
                return;
            }

            terenuriDisponibile.forEach(teren => {
                const divTeren = document.createElement('a');
                divTeren.className = 'card-teren-poza btn-teren';
                divTeren.href = window.SpotivityNavigation.courtUrl(teren);
                const fallbackPhoto = window.appAssetUrl('assets/imagini/spotivity-256.webp');
                divTeren.innerHTML = `<img src="${window.escapeHtml((window.spotivityPhotoUrl?.(teren.poza, 720) ?? window.appAssetUrl(teren.poza)) || fallbackPhoto)}" loading="lazy" decoding="async" alt="${window.escapeHtml(teren.nume)}"><div class="info-teren-poza"><h3>${window.escapeHtml(teren.nume)}</h3><p>${window.escapeHtml(teren.pret)} ${window.dict[window.lang]['lei_ora']}</p></div>`;
                divTeren.querySelector('img').addEventListener('error', function () {
                    if (this.getAttribute('src') !== fallbackPhoto) this.src = fallbackPhoto;
                });
                divTeren.addEventListener('click', event => {
                    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                    event.preventDefault();
                    services.bookings.openCourt(teren);
                });
                containerDinamicTerenuri.appendChild(divTeren);
            });
        }
        // Base details use the same booking form and recheck the selected court via RLS.
        async function openCourtReservation(courtId, { signal, day, hours } = {}) {
            const id = String(courtId ?? '');
            if (!/^(?:[1-9]\d{0,18}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.test(id) || signal?.aborted) return false;
            const request = ++baseCourtRequest;
            const generation = state.authGeneration;
            const bookingGeneration = services.bookings.generation();
            try {
                let query = db.from('terenuri').select('*').eq('id', id);
                if (signal) query = query.abortSignal(signal);
                const {data: court, error} = await query.maybeSingle();
                if (signal?.aborted || request !== baseCourtRequest || generation !== state.authGeneration ||
                    bookingGeneration !== services.bookings.generation() || error || !court || court.este_activ === false) return false;
                state.sport = window.normalizeSportName(court.sport);
                document.getElementById('modal-terenuri').dataset.sport = state.sport;
                const translatedSport = window.dict[window.lang][state.sport.toLowerCase()] || state.sport;
                document.getElementById('titlu-sport').textContent = `${window.dict[window.lang]['alege_terenul']} - ${translatedSport}`;
                document.getElementById('filtru-data').value = window.siteDate();
                document.getElementById('filtru-ora').value = 'ALL';
                document.getElementById('filtru-nume').value = '';
                clearTimeout(searchTimer);
                services.ui.updateFilterDate();
                const background = document.getElementById('fundal-imagine-sport');
                services.ui.setSportBackground(background, state.sport);
                if (background) background.style.opacity = '1';
                services.ui.setSportBackground(document.querySelector('#modal-terenuri .modal-continut'), state.sport, true);
                services.bookings.openCourt(court, { day, hours });
                // Prepare the existing back-to-courts view using the current filters.
                void aplicaFiltruSiDeseneazaTerenuri();
                return true;
            } catch (_) {
                return false;
            }
        };

        async function openCourtList(sport, filters = {}) {
            state.sport = window.normalizeSportName(sport);
            const numeSportTradus = window.dict[window.lang][state.sport.toLowerCase()] || state.sport;

            document.getElementById('titlu-sport').innerText = `${window.dict[window.lang]['alege_terenul']} - ${numeSportTradus}`;
            document.getElementById('modal-terenuri').dataset.sport = state.sport;
            document.getElementById('modal-terenuri').style.display = 'flex';

            aplicaFundalSport();

            const aziFormatStandard = window.siteDate();
            const filtruData = document.getElementById('filtru-data');
            if(filtruData) filtruData.value = typeof filters.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(filters.date)
                ? filters.date : aziFormatStandard;
            services.ui.updateFilterDate();
            const filtruOra = document.getElementById('filtru-ora');
            if(filtruOra) {
                const hour = window.bookingHourOptions.includes(filters.hour) ? filters.hour : 'ALL';
                if (![...filtruOra.options].some(option => option.value === hour)) filtruOra.add(new Option(hour, hour));
                filtruOra.value = hour;
            }
            const filtruNume = document.getElementById('filtru-nume');
            if (filtruNume) filtruNume.value = typeof filters.name === 'string' ? filters.name.slice(0, 1000) : '';
            clearTimeout(searchTimer);

            await aplicaFiltruSiDeseneazaTerenuri();
        }

        function mount() {
            window.openSpotivityCourtList = openCourtList;
            document.querySelectorAll('button.card-sport[data-sport]').forEach(card => {
                card.addEventListener('click', () => openCourtList(card.getAttribute('data-sport')));
            });
            document.getElementById('filtru-oras-global')?.addEventListener('change', event => {
                // Remember only the visitor's own choice, not a list refresh or city-page preset.
                if (event.spotivityPreset) return;
                try { window.localStorage.setItem('spotivity-city', event.target.value); }
                catch { /* Navigating by sport remains available without storage. */ }
            });
            document.getElementById('filtru-nume')?.addEventListener('input', () => {
                clearTimeout(searchTimer);
                // Invalidate an earlier fetch as soon as the search changes.
                filterRequest++;
                searchTimer = setTimeout(aplicaFiltruSiDeseneazaTerenuri,150);
            });
            document.getElementById('filtru-nume')?.addEventListener('keydown', event => {
                if (event.key === 'Enter') { event.preventDefault(); clearTimeout(searchTimer); aplicaFiltruSiDeseneazaTerenuri(); }
            });
            document.getElementById('filtru-data')?.addEventListener('input', services.ui.updateFilterDate);
            document.getElementById('filtru-data')?.addEventListener('change', () => {
                services.ui.updateFilterDate();
                aplicaFiltruSiDeseneazaTerenuri();
            });
            document.getElementById('filtru-ora')?.addEventListener('change', aplicaFiltruSiDeseneazaTerenuri);
            document.getElementById('inchide-terenuri')?.addEventListener('click', () => {
                document.getElementById('modal-terenuri').style.display = 'none';
                services.ui.resetSportBackground();
            });
            document.getElementById('inapoi-la-terenuri')?.addEventListener('click', () => { document.getElementById('modal-rezervare').style.display = 'none'; document.getElementById('modal-terenuri').style.display = 'flex';
                    window.dispatchEvent(new CustomEvent('spotivity:public-court-closed', { detail: { toList: true } }));

                    aplicaFundalSport(); });

            window.openCourtReservation = openCourtReservation;
            window.dispatchEvent(new Event('spotivity:booking-ready'));
        }
        return { load: incarcaTerenuri, populateCities: populeazaFiltruOrase, render: aplicaFiltruSiDeseneazaTerenuri, mount };
    };
})();
