// Booking selection, consecutive hours, confirmation and realtime availability.
// Factories share one explicit context; only app.js controls initialization.
(() => {
    'use strict';
    const modules = window.SpotivityModules ||= {};
    modules.publicBookings = function(context) {
        const { db, state, services } = context;
        let hoursRequest = 0, bookingContextGeneration = 0;
        let bookingInFlight = false, hoursLoading = false;
        let selectFilteredHourOnLoad = false;
        let terenCurent = '', terenCurentId = '', pretTerenCurent = 0, pretMingeCurent = 15;
        let mingeBifata = false, oraSelectata = [], dataSelectataStr = '';
        // A waiting-list email opens one court on one day with the freed hours selected once.
        let preselect = null;
        const quoteTotal = () => Math.round((pretTerenCurent * oraSelectata.length + (mingeBifata ? pretMingeCurent : 0)) * 100) / 100;
        function applyCourtSettings(court) {
            terenCurent = court.nume; terenCurentId = String(court.id);
            pretTerenCurent = Number(court.pret); pretMingeCurent = Number(court.pret_minge ?? 15);
            document.getElementById('rezervare-teren-selectat').textContent = court.nume;
            document.getElementById('buton-vezi-locatia').onclick = () => {
                const url = window.safeUrl(court.locatie);
                if (url) window.open(url, '_blank', 'noopener,noreferrer');
                else alert('Locația terenului nu este disponibilă momentan.');
            };
            if (!court.optiune_minge) mingeBifata = false;
            document.getElementById('checkbox-minge').checked = mingeBifata;
            document.getElementById('container-minge').style.display = court.optiune_minge ? 'flex' : 'none';
            document.getElementById('text-label-minge').innerText = `${window.dict[window.lang]['nevoie_minge']} (+${pretMingeCurent}\u00a0${moneda()})`;
        }
        // Prețurile afișate în formular au mereu moneda lângă sumă.
        const moneda = () => ({ hu: 'lej', en: 'RON' })[window.lang] || 'Lei';
        function incarcaInterfataRezervare(terenDinDB, options = {}) {
            bookingContextGeneration++;
            preselect = /^\d{4}-\d{2}-\d{2}$/.test(options.day || '') ? { day: options.day, hours: Array.isArray(options.hours) ? options.hours : [] } : null;
            mingeBifata = false;
            applyCourtSettings(terenDinDB);

            document.getElementById('modal-terenuri').style.display = 'none';
            document.getElementById('modal-rezervare').style.display = 'flex';

            // Aplica fundalul sportului si pe modal-rezervare
            const modalRezervare = document.querySelector('#modal-rezervare .modal-continut');
            if (modalRezervare && state.sport) {
                services.ui.setSportBackground(modalRezervare, state.sport, true);
            }

            window.genereazaZile();
            window.dispatchEvent(new CustomEvent('spotivity:public-court-opened', { detail: { court: terenDinDB } }));
        }
        function genereazaZile() {
            const containerZile = document.getElementById('container-zile');
            if(!containerZile) return;
            containerZile.innerHTML = '';
            const azi = new Date(`${window.siteDate()}T12:00:00Z`);

            // Extragem data din filtru pentru a o selecta automat
            let indexDeSelectat = 0;
            const filtruDataInput = document.getElementById('filtru-data');
            const ziCautata = preselect?.day || filtruDataInput?.value;
            if (ziCautata) {
                const dataC = new Date(`${ziCautata}T12:00:00Z`);
                const aziFaraOra = azi;
                const diffDays = Math.round((dataC - aziFaraOra) / (1000 * 60 * 60 * 24));
                if (diffDays >= 0 && diffDays < 7) {
                    indexDeSelectat = diffDays;
                }
            }

            for (let i = 0; i < 7; i++) {
                let dataCurenta = new Date(azi); dataCurenta.setUTCDate(azi.getUTCDate() + i);
                let btnZi = document.createElement('button'); btnZi.className = 'btn-zi' + (i === indexDeSelectat ? ' selectat' : '');

                let ziTextVizual = i === 0 ? window.dict[window.lang]['azi'] : (i === 1 ? window.dict[window.lang]['maine'] : window.dict[window.lang]['zile'][dataCurenta.getUTCDay()]);

                let ziNumar = String(dataCurenta.getUTCDate()).padStart(2, '0');
                let lunaNumar = String(dataCurenta.getUTCMonth() + 1).padStart(2, '0');

                btnZi.innerText = `${ziTextVizual}\n${ziNumar}.${lunaNumar}`;
                btnZi.addEventListener('click', () => {
                    document.querySelectorAll('.btn-zi').forEach(b => b.classList.remove('selectat')); btnZi.classList.add('selectat');
                    bookingContextGeneration++;
                    dataSelectataStr = dataCurenta.toISOString().slice(0,10);
                    oraSelectata = [];
                    selectFilteredHourOnLoad = true;
                    incarcaOreDinSupabase();
                });
                containerZile.appendChild(btnZi);
                if (i === indexDeSelectat) btnZi.click();
            }
        };

        async function incarcaOreDinSupabase() {
            if (bookingInFlight || pendingBooking()) { actualizeazaButonFinal(); return; }
            const selection = [...oraSelectata];
            const previousQuote = quoteTotal();
            hoursLoading = true; actualizeazaButonFinal();
            const containerOre = document.getElementById('container-ore');
            containerOre.innerHTML = '<p style="grid-column: span 4; text-align:center;">⏳...</p>';

            const request = ++hoursRequest;
            const requestDay = dataSelectataStr, requestCourt = terenCurent;
            const [availability, settings] = await Promise.all([
                db.from('rezervari_disponibilitate').select('ora').eq('teren', requestCourt).eq('data_str', requestDay),
                db.from('terenuri').select('*').eq('id', terenCurentId).maybeSingle()
            ]);
            if (request !== hoursRequest || requestDay !== dataSelectataStr || requestCourt !== terenCurent) return;
            hoursLoading = false;
            oraSelectata = [];
            actualizeazaButonFinal();
            const rezervariOcupate = availability.data;
            if (availability.error || settings.error || !settings.data || settings.data.este_activ === false) {
                containerOre.textContent = services.ui.availabilityText(true);
                return;
            }
            applyCourtSettings(settings.data);
            if (!Number.isFinite(pretTerenCurent) || pretTerenCurent < 0 || !Number.isFinite(pretMingeCurent) || pretMingeCurent < 0) {
                containerOre.textContent = services.ui.availabilityText(true); return;
            }
            // A rename changes the public availability key. Re-read the new key.
            if (terenCurent !== requestCourt) { oraSelectata = selection; return incarcaOreDinSupabase(); }
            const oreTeren = window.getCourtBookingHours(settings.data);
            if (!oreTeren.length) { containerOre.textContent = services.ui.availabilityText(); return; }

            let oreOcupateArray = rezervariOcupate ? rezervariOcupate.map(r => r.ora) : [];

            const {hour: oraCurenta, minute: minutCurent} = window.siteClock();
            const esteZiuaDeAzi = (dataSelectataStr === window.siteDate());

            // SETARE: Cu câte ore înainte se poate face o rezervare cel târziu (Marjă de siguranță)
            const ORE_AVANS_MINIM = 1;

            // NOU: Verificăm ce a selectat clientul în filtru pentru Oră
            const filtruOraInput = document.getElementById('filtru-ora');
            const oraCautataInFiltru = filtruOraInput ? filtruOraInput.value : 'ALL';

            // Verificăm dacă suntem fix pe ziua căutată în filtru
            let suntemPeZiuaCautata = false;
            const filtruDataInput = document.getElementById('filtru-data');
            if (filtruDataInput && filtruDataInput.value) {
                if (filtruDataInput.value === dataSelectataStr) {
                    suntemPeZiuaCautata = true;
                }
            }

            // The filter seeds a new day/court selection once. Availability
            // refreshes must preserve an explicit removal or replacement of it.
            const selectFilteredHour = selectFilteredHourOnLoad;
            selectFilteredHourOnLoad = false;
            const preselectHours = preselect && preselect.day === dataSelectataStr ? preselect.hours : [];
            preselect = null;
            const busyHours = [];
            containerOre.innerHTML = '';
            for (const oraTxt of oreTeren) {
                const i = Number(oraTxt.split(':')[0]);
                const btnOra = document.createElement('button');
                btnOra.className = 'btn-ora'; btnOra.innerText = oraTxt;

                // Calculăm dacă e prea din scurt
                let estePreaDinScurt = false;
                if (esteZiuaDeAzi) {
                    let minutePanaLaRezervare = (i * 60) - (oraCurenta * 60 + minutCurent);
                    if (minutePanaLaRezervare < (ORE_AVANS_MINIM * 60)) {
                        estePreaDinScurt = true;
                    }
                }

                if (oreOcupateArray.includes(oraTxt) && !estePreaDinScurt) busyHours.push(oraTxt);
                if (oreOcupateArray.includes(oraTxt) || estePreaDinScurt) {
                    btnOra.classList.add('ocupat');
                    // Orele trecute au un stil separat, mai ușor de citit decât cele ocupate.
                    if (!oreOcupateArray.includes(oraTxt)) btnOra.classList.add('trecut');
                    btnOra.disabled = true;
                    btnOra.innerText += oreOcupateArray.includes(oraTxt) ? ` (${window.dict[window.lang]['ocupat']})` : ` (${window.dict[window.lang]['trecut']})`;
                } else {
                    btnOra.addEventListener('click', () => toggleOra(btnOra, oraTxt));

                    // Dacă ora curentă corespunde cu cea din filtru, o bifăm automat
                    const wanted = preselectHours.includes(oraTxt) && consecutiveHours([...oraSelectata, oraTxt]);
                    if (selection.includes(oraTxt) || wanted || (selectFilteredHour && suntemPeZiuaCautata && oraCautataInFiltru === oraTxt)) {
                        btnOra.classList.add('selectat');
                        oraSelectata.push(oraTxt);
                    }
                }
                containerOre.appendChild(btnOra);
            }

            actualizeazaButonFinal();
            // Booked hours: "Anunță-mă" (waiting list, migration 059). No-op until the backend exists.
            const decoratedRequest = request;
            void window.SpotivityWaitlist?.decorate({
                container: containerOre, courtId: terenCurentId, day: dataSelectataStr, hours: busyHours,
                note: text => { bookingNote().textContent = text; },
                isCurrent: () => decoratedRequest === hoursRequest && requestDay === dataSelectataStr && document.getElementById('modal-rezervare')?.style.display === 'flex'
            });
            if (selection.length && quoteTotal() !== previousQuote) bookingNote().textContent = 'Prețul s-a actualizat. Verifică noul total înainte de confirmare.'; // Reactualizăm butonul de rezervare ca să fie verde și gata de plată
        }

        function pendingBooking() {
            return window.SpotivityBooking?.pendingSelection(state.user?.id);
        }

        function consecutiveHours(hours) {
            const ordered = [...hours].sort();
            return ordered.every((hour, index) => !index || Number(hour.slice(0, 2)) === Number(ordered[index - 1].slice(0, 2)) + 1);
        }

        function bookingNote() {
            let note = document.getElementById('booking-consecutive-note');
            if (!note) {
                note = document.createElement('p'); note.id = 'booking-consecutive-note'; note.className = 'booking-consecutive-note';
                note.setAttribute('role', 'status'); note.setAttribute('aria-live', 'polite');
                document.getElementById('container-ore')?.after(note);
            }
            return note;
        }

        function toggleOra(btn, ora) {
            if (bookingInFlight || hoursLoading || pendingBooking()) return;
            const proposed = btn.classList.contains('selectat') ? oraSelectata.filter(value => value !== ora) : [...oraSelectata, ora];
            if (!consecutiveHours(proposed)) {
                bookingNote().textContent = 'Selectează ore consecutive. Pentru a schimba intervalul, debifează orele de la capete.';
                return;
            }
            oraSelectata = proposed;
            btn.classList.toggle('selectat', oraSelectata.includes(ora));
            actualizeazaButonFinal();
        }

        function actualizeazaButonFinal() {
            const butonConfirma = document.getElementById('buton-confirma');
            if (!butonConfirma) return;
            const pending = pendingBooking();
            if (bookingInFlight) { butonConfirma.disabled = true; return; }
            if (pending) {
                const court = state.courts.find(row => String(row.id) === pending.court_id);
                bookingNote().textContent = `Verifică rezervarea trimisă anterior: ${court?.nume || 'teren selectat'}, ${window.traduData(pending.day)}, ${pending.hours.join(', ')}. Se păstrează aceleași date pentru a evita o dublură.`;
                butonConfirma.innerText = 'Verifică rezervarea anterioară'; butonConfirma.disabled = false; butonConfirma.style.opacity = '1';
            } else if (hoursLoading || oraSelectata.length === 0) {
                bookingNote().textContent = 'O singură rezervare pe zi la același sport, cu una sau mai multe ore consecutive, indiferent de oraș.';
                butonConfirma.innerText = window.dict[window.lang]['alegeti_o_ora']; butonConfirma.disabled = true; butonConfirma.style.opacity = '0.5';
            } else if (!consecutiveHours(oraSelectata)) {
                bookingNote().textContent = 'Selectează numai ore consecutive, pe același teren.';
                butonConfirma.disabled = true;
            } else {
                bookingNote().textContent = 'O singură rezervare pe zi la același sport, cu una sau mai multe ore consecutive, indiferent de oraș.';
                const pretTotal = quoteTotal();
                butonConfirma.innerText = `${window.dict[window.lang]['rezerva']} (${pretTotal}\u00a0${moneda()})`; butonConfirma.disabled = false; butonConfirma.style.opacity = '1';
            }
        }

        function mount() {
            window.genereazaZile = genereazaZile;
            document.getElementById('inchide-rezervare')?.addEventListener('click', () => {
                document.getElementById('modal-rezervare').style.display = 'none';
                services.ui.resetSportBackground();
            });
            document.getElementById('checkbox-minge')?.addEventListener('change', (e) => { mingeBifata = e.target.checked; actualizeazaButonFinal(); });
            window.addEventListener('spotivity:booking-signin', () => {
                if (state.user || pendingBooking()) return;
                document.getElementById('modal-rezervare').style.display = 'none';
                document.getElementById('modal-terenuri').style.display = 'none';
                services.ui.resetSportBackground();
                document.getElementById('tab-login')?.click();
                document.getElementById('modal-auth').style.display = 'flex';
                document.getElementById('login-email')?.focus({ preventScroll: true });
            });

            document.getElementById('buton-confirma')?.addEventListener('click', async () => {
                if (bookingInFlight || hoursLoading || (!oraSelectata.length && !pendingBooking())) return;
                const ownerId = state.user?.id || null;
                const submittedGeneration = bookingContextGeneration;
                const identity = state.user ? { ...state.user } : null;
                const selected = pendingBooking() || {
                    court_id: terenCurentId, day: dataSelectataStr, hours: [...oraSelectata].sort(), with_ball: mingeBifata, expected_total: quoteTotal()
                };
                const submittedContextIsCurrent = selected.court_id === terenCurentId && selected.day === dataSelectataStr;
                if (!consecutiveHours(selected.hours)) { bookingNote().textContent = 'Selectează numai ore consecutive.'; return; }
                if (!window.SpotivityBooking) { alert('Serviciul de rezervări nu s-a încărcat. Reîncarcă pagina.'); return; }
                const butonConfirma = document.getElementById('buton-confirma');
                bookingInFlight = true;
                butonConfirma.innerText = 'Se procesează…'; butonConfirma.disabled = true;
                try {
                    const court = state.courts.find(row => String(row.id) === selected.court_id);
                    const result = await window.SpotivityBooking.create(selected, { user: identity, court_name: court?.nume || terenCurent });
                    if (!result || (state.user?.id || null) !== ownerId) return;
                    // A reply belongs to the submitted selection. Navigation may
                    // have opened another day/court while that request was pending.
                    if (submittedContextIsCurrent && submittedGeneration === bookingContextGeneration && document.getElementById('modal-rezervare').style.display === 'flex') {
                        document.getElementById('modal-rezervare').style.display = 'none';
                        document.getElementById('modal-terenuri').style.display = 'none';
                        services.ui.resetSportBackground();
                    }
                    if (typeof window.SpotivityBooking.showConfirmation === 'function') {
                        let courtUrl = '';
                        try { courtUrl = court ? window.SpotivityNavigation?.courtUrl?.(court) || '' : ''; } catch (_) { /* The message still has the booking details. */ }
                        window.SpotivityBooking.showConfirmation(result, {
                            court_name: court?.nume || terenCurent, day: selected.day, hours: selected.hours,
                            total: selected.expected_total, court_url: courtUrl, location: court?.locatie || ''
                        });
                    } else services.ui.showBookingSuccess(window.SpotivityBooking.notificationText(result));
                    window.dispatchEvent(new CustomEvent('spotivity:booking-created', { detail: { booking_id: result.booking_id } }));
                } catch (error) {
                    if ((state.user?.id || null) === ownerId) alert(error.message || 'Rezervarea nu a putut fi confirmată. Încearcă din nou.');
                } finally {
                    bookingInFlight = false;
                    actualizeazaButonFinal();
                    if (!pendingBooking() && document.getElementById('modal-rezervare').style.display === 'flex') incarcaOreDinSupabase();
                }
            });

            // ----------------------------------------
            // REALTIME REZERVĂRI (pentru update vizual live)
            // ----------------------------------------
            db.channel('rezervari_live')
                .on('postgres_changes', { event: '*', schema: 'public', table: 'rezervari_disponibilitate' }, payload => {
                    if (document.getElementById('modal-rezervare')?.style.display === 'flex') {
                        if (payload.eventType === 'DELETE') { incarcaOreDinSupabase(); return; }
                        if (payload.new && payload.new.teren === terenCurent && payload.new.data_str === dataSelectataStr) {
                            const oraOcupata = payload.new.ora;
                            const btns = document.querySelectorAll('.btn-ora');
                            btns.forEach(b => {
                                if (b.innerText.startsWith(oraOcupata) && !b.classList.contains('ocupat')) {
                                    b.classList.add('ocupat');
                                    b.disabled = true;
                                    b.innerText = `${oraOcupata} (${window.dict[window.lang]['ocupat']})`;
                                    if (b.classList.contains('selectat')) {
                                        b.classList.remove('selectat');
                                        oraSelectata = oraSelectata.filter(o => o !== oraOcupata);
                                        actualizeazaButonFinal();
                                    }
                                    // A newly booked hour can be waited for at once (waiting list, 059).
                                    const day = dataSelectataStr, court = terenCurent;
                                    void window.SpotivityWaitlist?.decorate({
                                        container: document.getElementById('container-ore'), courtId: terenCurentId, day, hours: [oraOcupata],
                                        note: text => { bookingNote().textContent = text; },
                                        isCurrent: () => day === dataSelectataStr && court === terenCurent && document.getElementById('modal-rezervare')?.style.display === 'flex'
                                    });
                                }
                            });
                        }
                    }
                })
                .subscribe();
            setInterval(() => {
                if (document.visibilityState === 'visible' && document.getElementById('modal-rezervare')?.style.display === 'flex') incarcaOreDinSupabase();
            }, 15000);
        }
        return {
            mount,
            openCourt: incarcaInterfataRezervare,
            generation: () => bookingContextGeneration,
            invalidate: () => { bookingContextGeneration++; }
        };
    };
})();
