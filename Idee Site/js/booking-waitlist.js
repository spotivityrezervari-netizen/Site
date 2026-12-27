// Waiting list for booked hours ("Listă de așteptare"), migration 059.
// Every rule (who may join, limits, emails) is enforced by the database RPCs;
// this file only renders and asks. User-visible text is set with textContent.
(() => {
    'use strict';
    const modules = window.SpotivityModules ||= {};
    const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
    const SPORT_ICON = { Fotbal: '⚽', Baschet: '🏀', Tenis: '🎾', Volei: '🏐', 'Tenis Picior': '⚽' };
    const ERRORS = {
        waitlist_sign_in: 'Intră în cont (cu emailul confirmat) ca să te înscrii pe lista de așteptare.',
        waitlist_slot_free: 'Ora s-a eliberat între timp: o poți rezerva acum.',
        waitlist_own_booking: 'Ora este rezervată chiar de tine.',
        waitlist_has_booking: 'Ai deja o rezervare la acest sport în ziua respectivă. Se poate face o singură rezervare pe zi la același sport.',
        waitlist_restricted: 'Rezervările noi la acest teren sunt restricționate pentru contul tău. Contactează baza sportivă.',
        waitlist_limit: 'Poți aștepta cel mult 10 ore în același timp. Ieși de pe o listă ca să intri pe alta.',
        waitlist_rate_limited: 'Te-ai înscris de prea multe ori în ultimele 24 de ore. Încearcă mai târziu.',
        waitlist_full: 'Pe lista acestei ore sunt deja 15 persoane.',
        waitlist_slot_unavailable: 'Ora nu mai poate fi rezervată (a trecut sau nu mai este în program).',
        waitlist_not_found: 'Nu mai ești pe lista acestei ore.',
        waitlist_invalid: 'Ora aleasă nu este validă.'
    };
    const errorText = error => {
        const key = Object.keys(ERRORS).find(code => String(error?.message || '').includes(code));
        return key ? ERRORS[key] : 'Nu am putut finaliza acțiunea. Verifică conexiunea și încearcă din nou.';
    };
    const el = (tag, className, text, style) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = text;
        if (style) node.style.cssText = style;
        return node;
    };
    const button = (text, style) => { const node = el('button', '', text, style); node.type = 'button'; return node; };
    const BTN = 'border:none;border-radius:8px;padding:9px 14px;cursor:pointer;font-weight:600;color:#fff;';
    const PRIMARY = BTN + 'background:#16a34a;', SECONDARY = BTN + 'background:#374151;';
    const CARD = 'background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.12);border-radius:12px;padding:14px;color:#fff;display:flex;flex-direction:column;gap:6px;';
    const span = hour => `${hour}–${String((Number(hour.slice(0, 2)) + 1) % 24).padStart(2, '0')}:00`;
    const dayLabel = iso => {
        const date = new Date(`${iso}T12:00:00Z`);
        return Number.isFinite(date.getTime())
            ? new Intl.DateTimeFormat('ro-RO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(date)
            : iso;
    };
    const people = n => n === 1 ? '1 persoană așteaptă' : `${n}${n % 100 === 0 || n % 100 >= 20 ? ' de' : ''} persoane așteaptă`;

    modules.bookingWaitlist = function(context) {
        const { db, state } = context;
        let mounted = false, supported = null, probe = null, cache = null, cacheOwner = null, cacheRequest = 0;
        const rpc = async (name, args = {}, get = false) => {
            const { data, error } = await (get ? db.rpc(name, args, { get: true }) : db.rpc(name, args));
            if (error) throw error;
            return data;
        };
        const askLogin = () => {
            document.getElementById('modal-rezervare')?.style.setProperty('display', 'none');
            document.getElementById('modal-terenuri')?.style.setProperty('display', 'none');
            const auth = document.getElementById('modal-auth'); if (auth) auth.style.display = 'flex';
            document.getElementById('tab-login')?.click();
        };
        // Until migration 059 is live the RPC does not exist (PostgREST PGRST202):
        // the booked hours then stay exactly as before. Visitors get "permission denied".
        function isSupported() {
            if (supported !== null) return Promise.resolve(supported);
            // Visitors may not call the RPC: asking would only log a 401 on every page.
            // The list is live (059), so they get the toggles, which ask them to sign in.
            if (!state.user) return Promise.resolve(true);
            // Positive detection only: an answer, or "permission denied" for a visitor (the
            // function exists but is for accounts). Any other error keeps the old behaviour.
            probe ||= db.rpc('my_booking_waitlist', {}, { get: true }).then(({ error }) => {
                supported = !error || error.code === '42501' || /permission denied for function/i.test(error.message || '');
                if (!error && state.user) { cache = null; }
                return supported;
            }, () => { probe = null; return false; });
            return probe;
        }
        async function mine(force = false) {
            if (!state.user) return [];
            const owner = state.user.id;
            if (!force && cache && cacheOwner === owner) return cache;
            const ticket = ++cacheRequest;
            const data = await rpc('my_booking_waitlist', {}, true);
            if (ticket === cacheRequest && state.user?.id === owner) { cache = Array.isArray(data) ? data : []; cacheOwner = owner; }
            return Array.isArray(data) ? data : [];
        }
        const invalidate = () => { cache = null; cacheRequest++; };

        // ------------------------------------------------ booked hours in the booking form
        function label(node, hour, entry) {
            // Still reads as booked (red edge, "Ocupat"), but not struck through: the gold tag is the action.
            // Inline styles: this component lives in js/** (css/** belongs to the design AI).
            const taken = window.dict?.[window.lang]?.ocupat || 'Ocupat';
            const tone = entry ? '74,222,128' : '237,202,130';
            node.style.cssText = 'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding-left:2px;padding-right:2px;text-decoration:none;cursor:pointer;'
                + `color:#fca5a5;background:rgba(${entry ? '74,222,128,0.08' : '239,68,68,0.12'});border-color:${entry ? 'rgba(74,222,128,0.7)' : 'rgba(239,68,68,0.6)'};`;
            const cta = el('span', 'waitlist-cta', entry ? 'Pe listă' : 'Anunță\u2011mă',
                `display:inline-block;max-width:100%;margin-top:2px;padding:2px 3px;border-radius:6px;font-size:10px;font-weight:700;letter-spacing:-0.2px;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:clip;color:rgb(${tone});background:rgba(${tone},0.12);border:1px solid rgba(${tone},0.5);`);
            node.replaceChildren(el('span', 'waitlist-hour', hour, 'font-weight:700;color:#fecaca;line-height:1.1;'),
                el('span', 'waitlist-state', taken, 'font-size:11px;line-height:1.1;opacity:.8;'), cta);
            node.setAttribute('aria-pressed', entry ? 'true' : 'false');
            node.setAttribute('aria-label', `${hour}, ${taken.toLowerCase()}. ` + (entry ? 'Ești pe lista de așteptare. Apasă ca să ieși de pe listă.'
                : 'Apasă ca să primești email dacă ora se eliberează.'));
            node.title = entry ? 'Ești pe lista de așteptare. Apasă ca să ieși de pe listă.'
                : 'Ora este rezervată. Apasă ca să primești email dacă se eliberează.';
        }
        /** Called after the booking form draws the hours. Booked hours become waiting-list toggles. */
        async function decorate({ container, courtId, day, hours, note, isCurrent }) {
            if (!container || !courtId || !day || !Array.isArray(hours) || !hours.length) return;
            if (!await isSupported() || !isCurrent()) return;
            let entries = [];
            if (state.user) { try { entries = await mine(); } catch { return; } }
            if (!isCurrent()) return;
            for (const node of container.querySelectorAll('.btn-ora.ocupat:not(.trecut)')) {
                const hour = node.textContent.slice(0, 5);
                if (!hours.includes(hour) || node.dataset.waitlist) continue;
                node.dataset.waitlist = 'on'; node.disabled = false; node.classList.add('waitlist-slot');
                const find = () => (cache || []).find(e => e.court_id === String(courtId) && e.day === day && e.hour === hour);
                label(node, hour, entries.find(e => e.court_id === String(courtId) && e.day === day && e.hour === hour));
                node.addEventListener('click', async () => {
                    if (!state.user) { note('Intră în cont ca să primești email când se eliberează ora.'); askLogin(); return; }
                    if (node.getAttribute('aria-busy') === 'true') return;
                    node.setAttribute('aria-busy', 'true'); node.style.opacity = '.65';
                    try {
                        await mine();
                        const entry = find();
                        if (entry) {
                            await rpc('leave_booking_waitlist', { p_entry_id: entry.id });
                            invalidate(); await mine(true); if (!isCurrent()) return;
                            label(node, hour, null);
                            note(`Ai ieșit de pe lista de așteptare pentru ${span(hour)}.`);
                        } else {
                            const added = await rpc('join_booking_waitlist', { p_court_id: String(courtId), p_day: day, p_hour: hour });
                            invalidate(); await mine(true); if (!isCurrent()) return;
                            label(node, hour, added);
                            note(`Ești pe lista de așteptare pentru ${span(hour)}. Dacă rezervarea se anulează, primești email. Ora o primește primul care o rezervă. ${added.waiting > 1 ? people(added.waiting) + '.' : ''}`.trim());
                        }
                    } catch (error) {
                        if (isCurrent()) note(errorText(error));
                    } finally { node.removeAttribute('aria-busy'); node.style.opacity = ''; }
                });
            }
        }

        // ------------------------------------------------ "Lista de așteptare" in the account
        let view = null;
        function dialog() {
            if (view) return view;
            const modal = el('div', 'modal waitlist-modal'); modal.id = 'modal-lista-asteptare'; modal.style.display = 'none';
            modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-labelledby', 'lista-asteptare-title');
            const panel = el('section', 'modal-continut modal-mare', null, 'width:100%;max-width:640px;max-height:85vh;overflow-y:auto;text-align:left;');
            panel.tabIndex = -1;
            const close = button('X'); close.className = 'buton-inchidere'; close.setAttribute('aria-label', 'Închide');
            const title = el('h2', 'titlu-modal', 'Lista de așteptare', 'margin:0 0 6px;'); title.id = 'lista-asteptare-title';
            const intro = el('p', '', 'Primești email când se eliberează o oră de mai jos. Ora nu este păstrată: o primește primul care o rezervă.', 'margin:0 0 6px;opacity:.85;');
            const status = el('p', '', '', 'min-height:1.2em;margin:6px 0;color:#fbbf24;'); status.setAttribute('role', 'status');
            const body = el('div', '', null, 'display:flex;flex-direction:column;gap:12px;');
            panel.append(close, title, intro, status, body); modal.append(panel); document.body.append(modal);
            let previous = null;
            view = {
                modal, status, body, panel,
                open() {
                    previous = document.activeElement;
                    if (document.body.lastElementChild !== modal) document.body.append(modal);
                    modal.style.display = 'flex'; window.syncSpotivityModalScroll?.(); panel.focus({ preventScroll: true });
                },
                close() {
                    modal.style.display = 'none'; status.textContent = ''; window.syncSpotivityModalScroll?.();
                    if (previous?.isConnected) previous.focus({ preventScroll: true });
                }
            };
            close.addEventListener('click', view.close);
            modal.addEventListener('click', event => { if (event.target === modal) view.close(); });
            modal.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); view.close(); } });
            return view;
        }
        async function book(entry) {
            dialog().close();
            document.getElementById('modal-profil')?.style.setProperty('display', 'none');
            const opened = await window.openCourtReservation?.(entry.court_id, { day: entry.day, hours: [entry.hour] });
            if (!opened) { const v = dialog(); v.open(); v.status.style.color = '#f87171'; v.status.textContent = 'Terenul nu poate fi deschis acum. Încearcă din nou.'; }
        }
        function card(entry, reload) {
            const node = el('article', '', null, CARD);
            node.append(el('strong', '', `${SPORT_ICON[entry.sport] || '🏟️'} ${entry.sport} · ${entry.court_name}`),
                el('span', '', [entry.base_name, entry.city].filter(Boolean).join(' · '), 'opacity:.8;'),
                el('span', '', `${dayLabel(entry.day)} · ${span(entry.hour)}`),
                el('span', '', entry.available ? 'Liberă acum: rezerv-o înainte să o ia altcineva.' : `Încă rezervată · ${people(Number(entry.waiting) || 1)}`,
                    'font-weight:700;color:' + (entry.available ? '#4ade80' : '#fbbf24') + ';'));
            const actions = el('div', '', null, 'display:flex;flex-wrap:wrap;gap:8px;margin-top:6px;');
            if (entry.available) { const go = button('Rezervă acum', PRIMARY); go.addEventListener('click', () => void book(entry)); actions.append(go); }
            const leave = button('Ieși de pe listă', SECONDARY);
            leave.addEventListener('click', async () => {
                leave.disabled = true;
                try { await rpc('leave_booking_waitlist', { p_entry_id: entry.id }); invalidate(); await reload('Ai ieșit de pe listă.'); }
                catch (error) { dialog().status.style.color = '#f87171'; dialog().status.textContent = errorText(error); leave.disabled = false; }
            });
            actions.append(leave); node.append(actions);
            return node;
        }
        async function openMine({ highlight = null } = {}) {
            if (!state.user) { askLogin(); return; }
            const v = dialog(), owner = state.user.id;
            const reload = async message => {
                try {
                    const entries = await mine(true);
                    if (state.user?.id !== owner) return;
                    v.body.replaceChildren(...(entries.length ? entries.map(entry => card(entry, reload))
                        : [el('p', '', 'Nu aștepți nicio oră. Când o oră este ocupată, apasă pe ea în formularul de rezervare și alege „Anunță-mă”.', 'margin:0;opacity:.85;')]));
                    v.status.style.color = '#4ade80'; v.status.textContent = message || '';
                    if (highlight) v.body.querySelector('button')?.focus({ preventScroll: true });
                } catch (error) { v.status.style.color = '#f87171'; v.status.textContent = errorText(error); }
            };
            v.body.replaceChildren(el('p', '', 'Se încarcă…')); v.open();
            await reload();
        }
        /** Email link: open the booking form on the freed hour, or explain why it is not free any more. */
        async function openEntry(entryID) {
            if (!UUID.test(String(entryID || ''))) throw new Error('invalid');
            const entries = await mine(true);
            const entry = entries.find(e => e.id === String(entryID).toLowerCase());
            if (entry?.available) { await book(entry); return; }
            await openMine();
            const v = dialog(); v.status.style.color = '#fbbf24';
            v.status.textContent = entry ? 'Ora a fost rezervată din nou între timp. Rămâi pe listă: te anunțăm dacă se eliberează iar.'
                : 'Nu mai ești pe lista acestei ore: ai rezervat-o, ai ieșit de pe listă sau ora a trecut.';
        }

        function mount() {
            if (mounted) return;
            mounted = true;
            document.getElementById('btn-lista-asteptare')?.addEventListener('click', () => {
                const profile = document.getElementById('modal-profil'); if (profile) profile.style.display = 'none';
                void openMine();
            });
            const hideButton = async () => {
                const target = document.getElementById('btn-lista-asteptare');
                if (target) target.hidden = !await isSupported();
            };
            void hideButton();
            for (const name of ['spotivity:booking-created', 'spotivity:booking-cancelled']) window.addEventListener(name, invalidate);
            window.addEventListener('spotivity:profile-user', () => {
                if ((state.user?.id || null) === cacheOwner) return;
                invalidate(); cacheOwner = null;
                if (view) { view.body.replaceChildren(); view.close(); }
            });
        }
        const api = { mount, decorate, openMine, openEntry, invalidate, isSupported };
        window.SpotivityWaitlist = api;
        window.openSpotivityWaitlist = openMine;
        return api;
    };
})();
