// Open matches ("Meciuri deschise" / "Caută jucători"), migration 054.
// Every rule is enforced by the database RPCs; this file only renders and asks.
// All user-supplied text is assigned with textContent (never as HTML).
(() => {
    'use strict';
    const modules = window.SpotivityModules ||= {};
    const SPORT_ICON = { Fotbal: '⚽', Baschet: '🏀', Tenis: '🎾', Volei: '🏐', 'Tenis Picior': '⚽' };
    const LEVEL = { any: 'Orice nivel', beginner: 'Începător', intermediate: 'Mediu', advanced: 'Avansat' };
    const STATUS = { open: 'Caută jucători', full: 'Complet', started: 'În desfășurare', finished: 'Încheiat', cancelled: 'Anulat' };
    const NO_SHOW_KIND = { no_show: 'Neprezentare', late_leave: 'Ieșire cu mai puțin de 2 ore înainte', organizer_no_show: 'Organizator absent' };
    const NO_SHOW_STATUS = { active: 'Se numără', contested: 'Contestată, în verificare', annulled: 'Anulată după contestație' };
    const RULE = 'La 3 neprezentări în 6 luni nu mai poți intra în meciuri deschise 14 zile. După aceea, încă 3 neprezentări duc la interdicție permanentă. Rezervările la terenuri nu sunt afectate.';
    const ERRORS = {
        open_match_sign_in: 'Intră în cont (cu emailul confirmat) ca să participi.',
        open_match_banned: 'Momentan nu poți intra în meciuri deschise din cauza neprezentărilor. Detalii în „Meciurile mele”.',
        open_match_full: 'Meciul s-a completat între timp.',
        open_match_closed: 'Meciul nu mai primește modificări sau jucători.',
        open_match_removed: 'Organizatorul a refăcut lista și nu mai poți intra în acest meci.',
        open_match_left_late: 'Ai ieșit târziu din acest meci și nu mai poți reintra.',
        open_match_rate_limited: 'Ai intrat în prea multe meciuri în ultimele 24 de ore. Încearcă mai târziu.',
        open_match_overlap: 'Ai deja un meci în același interval orar.',
        open_match_own: 'Acesta este meciul tău.',
        open_match_booking_unavailable: 'Rezervarea nu mai este activă.',
        open_match_hours_not_consecutive: 'Orele rezervării trebuie să fie consecutive.',
        open_match_too_late: 'Meciul se poate deschide cu cel puțin 30 de minute înainte de start.',
        open_match_exists: 'Ai deja un meci deschis pentru această rezervare.',
        open_match_limit: 'Poți avea cel mult 3 meciuri deschise în același timp.',
        open_match_total_too_small: 'Totalul nu poate fi mai mic decât numărul jucătorilor deja înscriși.',
        open_match_invalid: 'Verifică datele introduse.',
        open_match_marking_closed: 'Marcarea se poate face doar în primele 48 de ore după meci.',
        open_match_not_joined: 'Acțiunea nu mai este disponibilă. Lista a fost reîncărcată.',
        open_match_not_found: 'Meciul nu mai este disponibil.',
        open_match_contest_text: 'Scrie o explicație de 10–500 de caractere.',
        open_match_contest_unavailable: 'Contestația nu mai poate fi trimisă.',
        open_match_chat_forbidden: 'Chatul este doar pentru organizator și jucătorii înscriși în meci.',
        open_match_chat_closed: 'Chatul este închis: meciul s-a încheiat sau a fost anulat.',
        open_match_chat_text: 'Scrie un mesaj de 1–500 de caractere.',
        open_match_chat_rate_limited: 'Trimiți prea repede. Așteaptă câteva secunde.'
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
    const button = (text, className, style) => { const node = el('button', className, text, style); node.type = 'button'; return node; };
    const BTN = 'border:none;border-radius:8px;padding:9px 14px;cursor:pointer;font-weight:600;color:#fff;';
    const PRIMARY = BTN + 'background:#16a34a;', SECONDARY = BTN + 'background:#374151;', DANGER = BTN + 'background:#b91c1c;', WARN = BTN + 'background:#b45309;';
    const CARD = 'background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.12);border-radius:12px;padding:14px;color:#fff;';
    const money = value => `${new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 2 }).format(Number(value) || 0)} lei`;
    // "1 loc disponibil", "2 locuri disponibile", "20 de locuri disponibile" (Romanian adds "de" from 20).
    const seats = value => {
        const n = Math.max(0, Number(value) || 0);
        if (!n) return 'Complet';
        if (n === 1) return '1 loc disponibil';
        return `${n}${n % 100 === 0 || n % 100 >= 20 ? ' de' : ''} locuri disponibile`;
    };
    const SEATS = 'align-self:flex-start;background:#14532d;color:#bbf7d0;border-radius:8px;padding:3px 10px;font-weight:700;font-size:1.05em;';
    // Live count: the visible lists are re-read this often while the tab is visible.
    const LIVE_MS = 10000;
    const dayLabel = iso => {
        const date = new Date(iso);
        return Number.isFinite(date.getTime())
            ? new Intl.DateTimeFormat('ro-RO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Bucharest' }).format(date)
            : '';
    };
    const dateTime = iso => {
        const date = new Date(iso);
        return Number.isFinite(date.getTime())
            ? new Intl.DateTimeFormat('ro-RO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Bucharest' }).format(date)
            : '';
    };
    const when = match => `${dayLabel(match.starts_at)} · ${match.start_time}–${match.end_time}`;
    const place = match => [match.base_name, match.court_name].filter(Boolean).join(' · ');

    modules.openMatches = function(context) {
        const { db, state } = context;
        let mounted = false, listRequest = 0, mineRequest = 0, timer = null, lastList = [];
        // Read-only RPCs (stable in SQL) go as GET: browsing never sends a write request.
        const READS = new Set(['list_open_matches', 'get_open_match', 'my_open_matches', 'my_open_match_standing', 'open_match_chat', 'my_open_match_chats']);
        const rpc = async (name, args = {}) => {
            // supabase-js sends a GET argument of null as the text "null" (?p_city=null),
            // which matched no city and emptied the list. Missing arguments use the SQL default.
            const clean = Object.fromEntries(Object.entries(args).filter(([, value]) => value !== null && value !== undefined));
            const { data, error } = await (READS.has(name) ? db.rpc(name, clean, { get: true }) : db.rpc(name, clean));
            if (error) throw error;
            return data;
        };
        const askLogin = () => { const auth = document.getElementById('modal-auth'); if (auth) auth.style.display = 'flex'; };

        // ---------------------------------------------------------- dialogs
        function dialog(id, titleText) {
            let modal = document.getElementById(id);
            if (modal) return modal.spotivityDialog;
            modal = el('div', 'modal open-match-modal'); modal.id = id; modal.style.display = 'none';
            modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-labelledby', `${id}-title`);
            const panel = el('section', 'modal-continut modal-mare open-match-panel', null, 'width:100%;max-width:640px;max-height:85vh;overflow-y:auto;text-align:left;');
            panel.tabIndex = -1;
            const close = button('X', 'buton-inchidere'); close.setAttribute('aria-label', 'Închide');
            const title = el('h2', 'titlu-modal', titleText, 'margin:0 0 6px;'); title.id = `${id}-title`;
            const status = el('p', 'open-match-status', '', 'min-height:1.2em;margin:6px 0;color:#fbbf24;'); status.setAttribute('role', 'status');
            const body = el('div', 'open-match-body', null, 'display:flex;flex-direction:column;gap:12px;');
            panel.append(close, title, status, body); modal.append(panel); document.body.append(modal);
            let previous = null;
            const api = {
                modal, panel, title, status, body,
                open() {
                    previous = document.activeElement;
                    // The dialog opened last is always on top (details over "Găsește meci").
                    if (document.body.lastElementChild !== modal) document.body.append(modal);
                    modal.style.display = 'flex';
                    window.syncSpotivityModalScroll?.(); panel.focus({ preventScroll: true });
                },
                close() {
                    modal.style.display = 'none'; status.textContent = ''; window.syncSpotivityModalScroll?.();
                    if (previous?.isConnected) previous.focus({ preventScroll: true });
                },
                isOpen: () => modal.style.display === 'flex'
            };
            close.addEventListener('click', api.close);
            modal.addEventListener('click', event => { if (event.target === modal) api.close(); });
            modal.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); api.close(); } });
            modal.spotivityDialog = api;
            return api;
        }
        async function act(target, status, work, success) {
            if (target) target.disabled = true;
            status.style.color = '#fbbf24'; status.textContent = 'Se procesează…';
            try {
                const result = await work();
                status.style.color = '#4ade80'; status.textContent = success || '';
                return result;
            } catch (error) {
                status.style.color = '#f87171'; status.textContent = errorText(error);
                return undefined;
            } finally { if (target?.isConnected) target.disabled = false; }
        }

        // ---------------------------------------------------------- venues (court + sports base, public catalog)
        // Photos, address and map come from the public terenuri / baze_sportive rows,
        // the same data every visitor already sees on the court and base pages.
        const courts = new Map(), bases = new Map();
        async function loadVenues(matches) {
            const courtIds = [...new Set(matches.map(match => String(match.court_id || '')).filter(id => /^\d{1,18}$/.test(id) && !courts.has(id)))];
            if (courtIds.length) {
                try {
                    const { data, error } = await db.from('terenuri').select('id,nume,sport,pret,poza,locatie,oras,baza_sportiva_id').in('id', courtIds);
                    if (!error) for (const court of data || []) courts.set(String(court.id), court);
                } catch { /* Cards still render without photos. */ }
            }
            const baseIds = [...new Set([...courts.values()].map(court => court.baza_sportiva_id).filter(id => id && !bases.has(String(id))).map(String))];
            if (baseIds.length && typeof window.readSportsBasePresentation === 'function') {
                try {
                    const { data, error } = await window.readSportsBasePresentation(fields => db.from('baze_sportive').select(fields).in('id', baseIds));
                    if (!error) for (const base of data || []) bases.set(String(base.id), base);
                } catch { /* Cards still render without the base photo. */ }
            }
        }
        const venue = match => {
            const court = courts.get(String(match.court_id)) || null;
            const base = court?.baza_sportiva_id ? bases.get(String(court.baza_sportiva_id)) || null : null;
            return { court, base };
        };
        const mapsUrl = match => window.safeUrl?.(venue(match).court?.locatie || match.maps_url) || '';
        function photo(match, width, style) {
            const { court, base } = venue(match);
            let image = null;
            const src = court?.poza ? window.spotivityPhotoUrl?.(court.poza, width) : '';
            if (src) {
                image = el('img', 'open-match-photo');
                image.src = src; image.alt = court.nume || match.court_name || '';
                image.loading = 'lazy'; image.decoding = 'async';
                image.addEventListener('error', () => image.remove(), { once: true });
            } else if (base) image = window.createSportsBasePhoto?.(base, 'open-match-photo') || null;
            if (image) image.style.cssText = style;
            return image;
        }
        function mapLink(match, text) {
            const maps = mapsUrl(match);
            if (!maps) return null;
            const link = el('a', 'open-match-map', text, 'color:#93c5fd;align-self:center;');
            link.href = maps; link.target = '_blank'; link.rel = 'noopener noreferrer';
            return link;
        }

        // ---------------------------------------------------------- match + venue details
        function openDetails(match) {
            const view = dialog('modal-open-match-details', 'Detalii meci');
            const { court, base } = venue(match);
            view.title.textContent = `${SPORT_ICON[match.sport] || '🏅'} ${match.sport} · ${when(match)}`;
            const cover = photo(match, 1100, 'width:100%;max-height:320px;object-fit:cover;border-radius:12px;display:block;');
            const baseCover = court?.poza && base ? window.createSportsBasePhoto?.(base, 'open-match-photo') : null;
            if (baseCover) baseCover.style.cssText = 'width:100%;max-height:220px;object-fit:cover;border-radius:12px;display:block;';
            const box = el('div', 'open-match-venue', null, CARD + 'display:flex;flex-direction:column;gap:6px;');
            const head = el('div', '', null, 'display:flex;gap:10px;align-items:center;');
            if (base) {
                const avatar = window.createSportsBaseAvatar?.(base, 'open-match-base-avatar');
                if (avatar) { avatar.style.cssText = 'width:48px;height:48px;flex:0 0 48px;'; head.append(avatar); }
            }
            const names = el('div', '', null, 'display:flex;flex-direction:column;');
            names.append(el('strong', '', base?.nume || match.base_name || court?.nume || match.court_name, 'font-size:1.05em;'),
                el('span', '', [court?.nume || match.court_name, court?.sport || match.sport].filter(Boolean).join(' · '), 'opacity:.9;'));
            head.append(names);
            box.append(head, el('span', '', `📍 ${court?.oras || match.city || base?.oras || ''}`.trim(), 'opacity:.9;'));
            if (court?.pret !== null && court?.pret !== undefined && Number.isFinite(Number(court.pret))) box.append(el('span', '', `Tarif teren: ${money(court.pret)} / oră`, 'opacity:.85;'));
            if (base?.descriere) box.append(el('p', '', base.descriere, 'margin:4px 0 0;opacity:.9;white-space:pre-line;overflow-wrap:anywhere;'));
            const players = match.players_present + match.joined;
            const info = el('div', 'open-match-info', null, CARD + 'display:flex;flex-direction:column;gap:4px;');
            info.append(el('span', '', `${when(match)} (${match.start_time}–${match.end_time})`, 'color:#d8b66a;font-weight:600;'),
                el('span', '', `${players} din ${match.players_total} jucători · ${seats(match.spots_left)}`),
                el('span', '', `≈ ${money(match.price_per_player)} de persoană (se plătește la teren)`),
                el('span', '', `${LEVEL[match.level] || LEVEL.any} · organizator: ${match.organizer_name}`, 'opacity:.85;'));
            if (match.note) info.append(el('p', '', `„${match.note}”`, 'margin:2px 0 0;font-style:italic;opacity:.9;overflow-wrap:anywhere;'));
            const actions = el('div', 'open-match-actions', null, 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;');
            const status = el('p', 'open-match-card-status', '', 'margin:0;font-size:.9em;'); status.setAttribute('role', 'status');
            if (match.is_organizer) actions.append(el('span', '', 'Meciul tău', 'color:#4ade80;font-weight:600;'));
            else if (match.my_status === 'joined') actions.append(el('span', '', '✓ Ești înscris', 'color:#4ade80;font-weight:600;'));
            else if (match.status === 'open' && match.spots_left > 0) {
                const join = button('Intru și eu', 'open-match-join', PRIMARY);
                join.addEventListener('click', () => joinMatch(match, join, status));
                actions.append(join);
            }
            const map = mapLink(match, '📍 Deschide în Google Maps');
            if (map) actions.append(map);
            const baseId = court?.baza_sportiva_id;
            if (baseId && typeof window.SpotivityNavigation?.openBase === 'function') {
                const visit = button('Vezi baza sportivă', '', SECONDARY);
                visit.addEventListener('click', () => { closeAll(); void window.SpotivityNavigation.openBase(baseId); });
                actions.append(visit);
            }
            // Only the person who holds the booking may write to the base staff (enforced by the
            // chat rules in the database: an own active booking on this court is required).
            const notice = el('p', 'open-match-chat-notice', match.is_organizer
                ? 'Ai rezervarea, deci poți scrie administratorului terenului din „Rezervări active” → „💬 Chat”.'
                : 'Mesajele către administratorul terenului le poate trimite doar cine are rezervarea (organizatorul). Jucătorii din meci nu pot scrie administratorului.',
            'margin:0;font-size:.85em;opacity:.8;');
            view.body.replaceChildren(...[cover, box, baseCover, info, actions, status, notice].filter(Boolean));
            view.status.textContent = '';
            view.open();
        }
        function closeAll() {
            for (const id of ['modal-open-match-details', 'modal-open-matches-find']) document.getElementById(id)?.spotivityDialog?.close();
        }

        // ---------------------------------------------------------- lists (home section + "Găsește meci")
        const section = () => document.getElementById('home-open-matches');
        const cityKey = value => String(value || '').trim().replace(/\.+$/, '').toLocaleLowerCase('ro-RO');
        const sportKey = value => String(window.normalizeSportName?.(value) ?? value ?? '').trim().toLocaleLowerCase('ro-RO');
        const selectedCity = () => { const value = document.getElementById('filtru-oras-global')?.value || 'ALL'; return value === 'ALL' ? '' : cityKey(value); };
        // City and sport are filtered here with the same normalization as the court catalog
        // (trimmed, no trailing dot), so a match is never hidden by a spelling difference.
        async function fetchMatches(sport) {
            const [data] = await Promise.all([rpc('list_open_matches', { p_limit: 100 }), loadChatUnread()]);
            const city = selectedCity(), wanted = sport ? sportKey(sport) : '';
            const list = (Array.isArray(data) ? data : []).filter(match => (!city || cityKey(match.city) === city) && (!wanted || sportKey(match.sport) === wanted));
            await loadVenues(list);
            return list;
        }
        function card(match) {
            const node = el('article', 'open-match-card', null, CARD + 'min-width:260px;max-width:320px;flex:0 0 auto;display:flex;flex-direction:column;gap:6px;scroll-snap-align:start;');
            Object.assign(node.dataset, { matchId: String(match.id), spots: String(match.spots_left), owner: String(Boolean(match.is_organizer)), mine: String(match.my_status || '') });
            const players = match.players_present + match.joined;
            const image = photo(match, 640, 'width:calc(100% + 28px);margin:-14px -14px 4px;height:150px;object-fit:cover;border-radius:12px 12px 0 0;display:block;cursor:pointer;');
            if (image) { image.addEventListener('click', () => openDetails(match)); node.append(image); }
            if (match.is_organizer) node.append(el('span', 'open-match-own', '⭐ Meciul tău', 'align-self:flex-start;background:#14532d;color:#bbf7d0;border-radius:999px;padding:2px 10px;font-size:.85em;font-weight:600;'));
            node.append(
                el('strong', 'open-match-sport', `${SPORT_ICON[match.sport] || '🏅'} ${match.sport}`, 'font-size:1.05em;'),
                el('span', 'open-match-when', when(match), 'color:#d8b66a;font-weight:600;'),
                el('span', 'open-match-place', place(match)),
                el('span', 'open-match-city', match.city, 'opacity:.8;'),
                el('span', 'open-match-spots', seats(match.spots_left), SEATS),
                el('span', 'open-match-players', `${players} din ${match.players_total} jucători`),
                el('span', 'open-match-price', `≈ ${money(match.price_per_player)} de persoană (se plătește la teren)`),
                el('span', 'open-match-level', `${LEVEL[match.level] || LEVEL.any} · organizator: ${match.organizer_name}`, 'opacity:.85;font-size:.92em;')
            );
            if (match.note) node.append(el('p', 'open-match-note', `„${match.note}”`, 'margin:2px 0;font-style:italic;opacity:.9;overflow-wrap:anywhere;'));
            const actions = el('div', 'open-match-actions', null, 'display:flex;gap:8px;flex-wrap:wrap;margin-top:auto;padding-top:6px;');
            const status = el('p', 'open-match-card-status', '', 'margin:0;font-size:.9em;'); status.setAttribute('role', 'status');
            if (match.is_organizer) { /* labelled above */ }
            else if (match.my_status === 'joined') actions.append(el('span', '', '✓ Ești înscris', 'color:#4ade80;font-weight:600;'));
            else {
                const join = button('Intru și eu', 'open-match-join', PRIMARY);
                join.setAttribute('aria-label', `Intru și eu: ${match.sport}, ${when(match)}, ${place(match)}`);
                join.addEventListener('click', () => joinMatch(match, join, status));
                actions.append(join);
            }
            if (isMember(match)) actions.append(chatButton(match));
            const details = button('Detalii teren', 'open-match-details', SECONDARY);
            details.setAttribute('aria-label', `Detalii teren: ${place(match)}`);
            details.addEventListener('click', () => openDetails(match));
            actions.append(details);
            const map = mapLink(match, '📍 Hartă');
            if (map) actions.append(map);
            node.append(actions, status);
            return node;
        }
        // Live count: when the same matches are still listed, only the numbers change in place
        // (no flicker, an open message or focus stays); otherwise the list is redrawn.
        function syncCards(container, list, make) {
            const nodes = [...container.children].filter(node => node.classList.contains('open-match-card'));
            const same = nodes.length > 0 && nodes.length === list.length && nodes.every((node, index) => node.dataset.matchId === String(list[index].id)
                && node.dataset.owner === String(Boolean(list[index].is_organizer)) && node.dataset.mine === String(list[index].my_status || ''));
            if (!same) { container.replaceChildren(...list.map(make)); return; }
            nodes.forEach((node, index) => {
                const match = list[index];
                const chat = node.querySelector('.open-match-chat-open');
                if (chat) chat.textContent = chatLabel(match.id);
                if (node.dataset.spots === String(match.spots_left)) return;
                node.dataset.spots = String(match.spots_left);
                const spot = node.querySelector('.open-match-spots');
                spot.textContent = seats(match.spots_left);
                node.querySelector('.open-match-players').textContent = `${match.players_present + match.joined} din ${match.players_total} jucători`;
                spot.animate?.([{ transform: 'scale(1.18)', background: '#ca8a04' }, { transform: 'scale(1)' }], { duration: 900, easing: 'ease-out' });
            });
        }
        async function joinMatch(match, target, status) {
            if (!state.user) { status.style.color = '#fbbf24'; status.textContent = 'Intră în cont ca să participi.'; closeAll(); askLogin(); return; }
            const question = `Intri în meciul de ${match.sport} din ${when(match)}, la ${place(match)}?\n\n`
                + `Partea ta: ≈ ${money(match.price_per_player)}, plătită la teren.\n`
                + 'Dacă ieși cu mai puțin de 2 ore înainte de start, se numără ca neprezentare.';
            if (!confirm(question)) return;
            const result = await act(target, status, () => rpc('join_open_match', { p_match_id: match.id }), 'Te-ai înscris! Detalii în „Meciurile mele”.');
            if (result) { refreshAll(); window.dispatchEvent(new Event('spotivity:open-matches-changed')); }
        }
        const EMPTY = 'Nu sunt meciuri deschise acum. Ai o rezervare și îți lipsesc jucători? Deschide „Rezervări active” din profil și apasă „Caută jucători”.';
        const FAILED = 'Meciurile deschise nu au putut fi încărcate. Încearcă din nou mai târziu.';
        async function loadList() {
            const root = section(); if (!root) return;
            const strip = root.querySelector('[data-open-matches-list]'), empty = root.querySelector('[data-open-matches-empty]');
            const ticket = ++listRequest;
            strip.setAttribute('aria-busy', 'true');
            try {
                const list = await fetchMatches(document.getElementById('open-matches-sport')?.value || '');
                if (ticket !== listRequest) return;
                lastList = list;
                syncCards(strip, lastList, card);
                empty.hidden = lastList.length > 0;
                empty.textContent = EMPTY;
            } catch {
                if (ticket !== listRequest) return;
                // A failed background refresh keeps the cards already shown.
                if (strip.querySelector('.open-match-card')) return;
                strip.replaceChildren(); empty.hidden = false; empty.textContent = FAILED;
            } finally { if (ticket === listRequest) strip.setAttribute('aria-busy', 'false'); }
        }
        // "Găsește meci": the same list in a dialog, reachable from the three-line menu on every page.
        let findRequest = 0, findSport = null;
        async function loadFind() {
            const view = document.getElementById('modal-open-matches-find')?.spotivityDialog;
            if (!view) return;
            const list = view.body.querySelector('[data-open-matches-find-list]');
            const ticket = ++findRequest;
            list.setAttribute('aria-busy', 'true');
            try {
                const matches = await fetchMatches(findSport?.value || '');
                if (ticket !== findRequest) return;
                if (matches.length) syncCards(list, matches, match => { const node = card(match); node.style.maxWidth = 'none'; node.style.minWidth = '0'; return node; });
                else list.replaceChildren(el('p', '', EMPTY, 'margin:0;opacity:.85;'));
            } catch {
                if (ticket === findRequest && !list.querySelector('.open-match-card')) list.replaceChildren(el('p', '', FAILED, 'margin:0;color:#f87171;'));
            } finally { if (ticket === findRequest) list.setAttribute('aria-busy', 'false'); }
        }
        function openFind() {
            const view = dialog('modal-open-matches-find', 'Găsește meci');
            if (!view.body.querySelector('[data-open-matches-find-list]')) {
                const intro = el('p', '', 'Meciuri cu locuri libere. Intră cu contul tău și joacă; prețul se împarte la toți jucătorii și se plătește la teren.', 'margin:0;opacity:.9;');
                const tools = el('div', '', null, 'display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;');
                const label = el('label', '', 'Sport', 'display:flex;flex-direction:column;gap:4px;font-weight:600;');
                findSport = el('select', '', null, 'padding:8px;border-radius:8px;border:1px solid rgba(255,255,255,.25);background:rgba(0,0,0,.35);color:#fff;font:inherit;');
                for (const [value, text] of [['', 'Toate sporturile'], ['Fotbal', 'Fotbal'], ['Baschet', 'Baschet'], ['Tenis', 'Tenis'], ['Volei', 'Volei'], ['Tenis Picior', 'Tenis de picior']]) {
                    const option = el('option', '', text); option.value = value; findSport.append(option);
                }
                findSport.addEventListener('change', () => void loadFind());
                label.append(findSport);
                const mine = button('Meciurile mele', '', SECONDARY);
                mine.addEventListener('click', () => { view.close(); void openMine(); });
                tools.append(label, mine);
                const cityNote = el('p', 'open-matches-find-city', '', 'margin:0;font-size:.88em;opacity:.8;');
                const list = el('div', 'open-matches-list', null, 'display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px;');
                list.dataset.openMatchesFindList = '';
                view.body.append(intro, tools, cityNote, list);
            }
            const city = document.getElementById('filtru-oras-global');
            const cityName = city && city.value !== 'ALL' ? city.options[city.selectedIndex]?.textContent || city.value : '';
            view.body.querySelector('.open-matches-find-city').textContent = cityName ? `Orașul ales: ${cityName}. Îl schimbi din lista de orașe de pe pagina principală.` : 'Toate orașele.';
            view.open();
            void loadFind();
        }
        function refreshAll() {
            void loadList();
            if (document.getElementById('modal-open-matches-find')?.spotivityDialog?.isOpen()) void loadFind();
        }
        function schedule() {
            clearInterval(timer); timer = null;
            if (document.hidden) return;
            timer = setInterval(() => {
                if (document.hidden) return;
                if (section()) void loadList();
                if (document.getElementById('modal-open-matches-find')?.spotivityDialog?.isOpen()) void loadFind();
            }, LIVE_MS);
        }

        // ---------------------------------------------------------- create ("Caută jucători")
        function openCreate(bookingId, info = {}) {
            if (!state.user) { askLogin(); return; }
            const view = dialog('modal-open-match-create', 'Caută jucători');
            view.body.replaceChildren();
            const total = Number(info.total) || 0;
            view.body.append(el('p', '', `${info.sport || ''} · ${info.court || ''} · ${info.when || ''}`.replace(/^ · | · $/g, ''), 'margin:0;color:#d8b66a;font-weight:600;'),
                el('p', '', 'Meciul apare la „Găsește meci” (în meniu) și pe pagina principală, iar oricine are cont poate intra cu un clic. Prețul se împarte la numărul total de jucători și se plătește la teren.', 'margin:0;opacity:.9;'));
            const form = el('form', 'open-match-form', null, 'display:flex;flex-direction:column;gap:10px;');
            const field = (labelText, input) => { const label = el('label', '', labelText, 'display:flex;flex-direction:column;gap:4px;font-weight:600;'); label.append(input); return label; };
            const INPUT = 'padding:10px;border-radius:8px;border:1px solid rgba(255,255,255,.25);background:rgba(0,0,0,.35);color:#fff;font:inherit;';
            const present = el('input', '', null, INPUT); Object.assign(present, { type: 'number', min: 1, max: 29, value: 1, required: true, inputMode: 'numeric' });
            const wanted = el('input', '', null, INPUT); Object.assign(wanted, { type: 'number', min: 2, max: 30, value: 10, required: true, inputMode: 'numeric' });
            const level = el('select', '', null, INPUT);
            for (const [value, text] of Object.entries(LEVEL)) { const option = el('option', '', text); option.value = value; level.append(option); }
            const note = el('textarea', '', null, INPUT + 'min-height:70px;resize:vertical;'); note.maxLength = 300; note.placeholder = 'Opțional, de exemplu: aduceți tricou alb și negru.';
            const preview = el('p', 'open-match-preview', '', 'margin:0;font-weight:600;color:#4ade80;'); preview.setAttribute('aria-live', 'polite');
            const update = () => {
                const p = Number(present.value), t = Number(wanted.value);
                if (!Number.isInteger(p) || !Number.isInteger(t) || p < 1 || t < 2 || t > 30 || p >= t) { preview.style.color = '#f87171'; preview.textContent = 'Totalul trebuie să fie mai mare decât numărul celor care sunteți deja (maxim 30).'; return; }
                preview.style.color = '#4ade80';
                preview.textContent = `Mai trebuie ${t - p} ${t - p === 1 ? 'jucător' : 'jucători'}${total ? ` · ≈ ${money(total / t)} de persoană` : ''}`;
            };
            present.addEventListener('input', update); wanted.addEventListener('input', update); update();
            const submit = button('Deschide meciul', 'open-match-submit', PRIMARY); submit.type = 'submit';
            form.append(field('Câți sunteți deja (inclusiv tu)', present), field('Câți jucători în total', wanted), field('Nivel', level), field('Notă pentru jucători', note), preview, submit,
                el('p', '', RULE, 'margin:0;font-size:.85em;opacity:.8;'));
            form.addEventListener('submit', async event => {
                event.preventDefault();
                const result = await act(submit, view.status, () => rpc('create_open_match', {
                    p_booking_id: bookingId, p_players_present: Number(present.value), p_players_total: Number(wanted.value),
                    p_level: level.value, p_note: note.value.trim() || null
                }), 'Meciul este publicat! Apare la „Găsește meci”, pe pagina principală și în „Meciurile mele”.');
                if (result) {
                    form.querySelectorAll('input,select,textarea,button').forEach(node => { node.disabled = true; });
                    const next = el('div', '', null, 'display:flex;gap:8px;flex-wrap:wrap;');
                    const find = button('Vezi meciul la „Găsește meci”', '', PRIMARY);
                    find.addEventListener('click', () => { view.close(); openFind(); });
                    const mine = button('Vezi „Meciurile mele”', '', SECONDARY);
                    mine.addEventListener('click', () => { view.close(); void openMine(); });
                    next.append(find, mine); view.body.append(next);
                    refreshAll(); window.dispatchEvent(new Event('spotivity:open-matches-changed'));
                }
            });
            view.body.append(form);
            view.open(); present.focus();
        }

        // ---------------------------------------------------------- chat (055)
        // Only the organizer and the players still in the match; the database decides
        // (open_match_chat*). Messages are re-read every 5 seconds while the chat is open.
        const CHAT_MS = 5000;
        let chatTimer = null, chatRequest = 0, chatUnread = new Map();
        const isMember = match => Boolean(match.is_organizer || match.my_status === 'joined');
        async function loadChatUnread() {
            if (!state.user) { chatUnread = new Map(); return chatUnread; }
            try { chatUnread = new Map((await rpc('my_open_match_chats') || []).map(item => [item.match_id, item])); }
            catch { /* the previous counts stay */ }
            return chatUnread;
        }
        function chatLabel(matchId) {
            const count = chatUnread.get(matchId)?.unread || 0;
            return count ? `💬 Chat meci (${count > 99 ? '99+' : count} ${count === 1 ? 'nou' : 'noi'})` : '💬 Chat meci';
        }
        function chatButton(match) {
            const node = button(chatLabel(match.id), 'open-match-chat-open', BTN + 'background:#7c3aed;');
            node.dataset.chatMatch = match.id;
            node.addEventListener('click', () => openChat(match));
            return node;
        }
        const clock = iso => {
            const date = new Date(iso);
            if (!Number.isFinite(date.getTime())) return '';
            const sameDay = date.toDateString() === new Date().toDateString();
            return new Intl.DateTimeFormat('ro-RO', sameDay ? { timeStyle: 'short', timeZone: 'Europe/Bucharest' } : { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Bucharest' }).format(date);
        };
        function messageRow(message, view, refresh) {
            const row = el('li', 'open-match-chat-message', null, `display:flex;flex-direction:column;gap:2px;max-width:85%;padding:8px 10px;border-radius:10px;${message.is_me ? 'align-self:flex-end;background:#14532d;' : 'align-self:flex-start;background:rgba(255,255,255,.08);'}`);
            row.dataset.messageId = message.id;
            const meta = el('span', 'open-match-chat-meta', `${message.is_me ? 'Tu' : message.author_name}${message.is_organizer ? ' · organizator' : ''} · ${clock(message.created_at)}`, 'font-size:.78em;opacity:.75;');
            const text = message.deleted ? el('span', 'open-match-chat-text', 'Mesaj șters', 'font-style:italic;opacity:.65;')
                : el('span', 'open-match-chat-text', message.body, 'white-space:pre-wrap;overflow-wrap:anywhere;');
            row.append(meta, text);
            const tools = el('span', '', null, 'display:flex;gap:10px;font-size:.78em;');
            const LINK = 'background:none;border:none;padding:0;color:#cbd5e1;text-decoration:underline;cursor:pointer;font:inherit;';
            if (message.can_delete) {
                const remove = button('Șterge', 'open-match-chat-delete', LINK);
                remove.addEventListener('click', async () => {
                    if (!confirm('Ștergi mesajul? Textul dispare pentru toți.')) return;
                    if (await act(remove, view.status, () => rpc('delete_open_match_message', { p_message_id: message.id }), 'Mesajul a fost șters.')) await refresh(true);
                });
                tools.append(remove);
            }
            if (message.can_report) {
                const report = button('Raportează', 'open-match-chat-report', LINK);
                report.addEventListener('click', async () => {
                    const reason = prompt('De ce raportezi mesajul? (opțional, cel mult 300 de caractere)', '');
                    if (reason === null) return;
                    if (await act(report, view.status, () => rpc('report_open_match_message', { p_message_id: message.id, p_reason: reason.trim().slice(0, 300) || null }), 'Mulțumim! Echipa Spotivity verifică mesajul.')) await refresh(true);
                });
                tools.append(report);
            }
            if (tools.childElementCount) row.append(tools);
            return row;
        }
        function openChat(match) {
            if (!state.user) { askLogin(); return; }
            const view = dialog('modal-open-match-chat', 'Chat meci');
            const owner = state.user.id, ticket = ++chatRequest;
            let signature = '', lastRead = '';
            const members = el('p', 'open-match-chat-members', '', 'margin:0;font-size:.88em;opacity:.85;');
            const list = el('ul', 'open-match-chat-list', null, 'list-style:none;margin:0;padding:10px;display:flex;flex-direction:column;gap:8px;min-height:220px;max-height:45vh;overflow-y:auto;background:rgba(0,0,0,.25);border-radius:12px;');
            list.setAttribute('aria-live', 'polite'); list.setAttribute('aria-label', 'Mesaje');
            const form = el('form', 'open-match-chat-form', null, 'display:flex;flex-direction:column;gap:6px;');
            const input = el('textarea', 'open-match-chat-input', null, 'padding:10px;border-radius:8px;border:1px solid rgba(255,255,255,.25);background:rgba(0,0,0,.35);color:#fff;font:inherit;min-height:60px;resize:vertical;');
            input.maxLength = 500; input.placeholder = 'Scrie un mesaj… (Enter trimite, Shift+Enter rând nou)'; input.setAttribute('aria-label', 'Mesaj');
            const row = el('div', '', null, 'display:flex;gap:8px;align-items:center;justify-content:space-between;');
            const counter = el('span', '', '0/500', 'font-size:.8em;opacity:.7;');
            const send = button('Trimite', 'open-match-chat-send', PRIMARY); send.type = 'submit';
            row.append(counter, send); form.append(input, row);
            const closedNote = el('p', 'open-match-chat-closed', '', 'margin:0;color:#fbbf24;'); closedNote.hidden = true;
            const privacy = el('p', '', 'Chatul e doar pentru organizator și jucătorii înscriși. Nu scrie date personale (telefon, adresă). Mesajele se șterg la 30 de zile după meci.', 'margin:0;font-size:.8em;opacity:.7;');
            view.body.replaceChildren(el('p', '', `${SPORT_ICON[match.sport] || '🏅'} ${match.sport} · ${when(match)} · ${place(match)}`, 'margin:0;color:#d8b66a;font-weight:600;'),
                members, list, closedNote, form, privacy);
            input.addEventListener('input', () => { counter.textContent = `${input.value.length}/500`; });
            input.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); form.requestSubmit(); } });
            const stale = () => ticket !== chatRequest || state.user?.id !== owner;
            const stop = () => { clearInterval(chatTimer); chatTimer = null; };
            async function refresh(force = false) {
                if (stale()) return;
                if (!view.isOpen()) { stop(); return; }
                try {
                    const data = await rpc('open_match_chat', { p_match_id: match.id });
                    if (stale()) return;
                    members.textContent = `În chat: ${(data.members || []).map((name, index) => index === 0 ? `${name} (organizator)` : name).join(', ')}`;
                    closedNote.hidden = data.can_write; closedNote.textContent = data.can_write ? '' : 'Meciul s-a încheiat sau a fost anulat: chatul se poate doar citi, încă 48 de ore.';
                    form.hidden = !data.can_write;
                    const next = JSON.stringify(data.messages.map(item => [item.id, item.deleted, item.can_delete, item.can_report]));
                    if (force || next !== signature) {
                        const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
                        signature = next;
                        list.replaceChildren(...(data.messages.length ? data.messages.map(item => messageRow(item, view, refresh))
                            : [el('li', '', 'Încă nu sunt mesaje. Salută echipa și stabiliți detaliile (echipament, sosire).', 'opacity:.75;align-self:center;text-align:center;')]));
                        if (atBottom || force) list.scrollTop = list.scrollHeight;
                    }
                    // Mark as read only when someone else wrote after the last mark (one POST, not one per poll).
                    const newest = [...data.messages].reverse().find(item => !item.is_me)?.created_at || '';
                    if (newest && !document.hidden && newest > (lastRead || data.last_read_at || '')) {
                        lastRead = newest;
                        await rpc('mark_open_match_chat_read', { p_match_id: match.id }).catch(() => {});
                        const info = chatUnread.get(match.id); if (info) info.unread = 0;
                        document.querySelectorAll(`.open-match-chat-open[data-chat-match="${CSS.escape(String(match.id))}"]`).forEach(node => { node.textContent = chatLabel(match.id); });
                    }
                } catch (error) {
                    if (stale()) return;
                    view.status.style.color = '#f87171'; view.status.textContent = errorText(error);
                    if (/open_match_chat_(forbidden|closed)|open_match_sign_in/.test(String(error?.message || ''))) { form.hidden = true; stop(); }
                }
            }
            // Enter calls requestSubmit(), which ignores the disabled "Trimite" button:
            // without this flag a fast double Enter sent the same message twice.
            let sending = false;
            form.addEventListener('submit', async event => {
                event.preventDefault();
                if (sending) return;
                const text = input.value.trim();
                if (!text) { input.focus(); return; }
                sending = true;
                try {
                    const sent = await act(send, view.status, () => rpc('send_open_match_message', { p_match_id: match.id, p_body: text }), '');
                    if (sent) {
                        // Keep anything typed while the message was on its way.
                        input.value = input.value.trim() === text ? '' : input.value;
                        counter.textContent = `${input.value.length}/500`; view.status.textContent = '';
                        await refresh(true); input.focus();
                    }
                } finally { sending = false; }
            });
            stop();
            view.open();
            input.focus();
            void refresh(true);
            chatTimer = setInterval(() => { if (!document.hidden) void refresh(); }, CHAT_MS);
        }

        // ---------------------------------------------------------- "Meciurile mele"
        function detailsButton(match) {
            const details = button('Detalii teren', 'open-match-details', SECONDARY);
            details.addEventListener('click', () => openDetails(match));
            return details;
        }
        function standingBox(standing) {
            const box = el('div', 'open-match-standing', null, CARD);
            if (!standing) return box;
            if (standing.permanent) {
                box.style.borderColor = '#ef4444';
                box.append(el('strong', '', '⛔ Nu mai poți intra și nu mai poți organiza meciuri deschise (interdicție permanentă).', 'color:#f87171;'));
            } else if (standing.banned_until) {
                box.style.borderColor = '#f59e0b';
                box.append(el('strong', '', `⏳ Nu poți intra în meciuri deschise până la ${dateTime(standing.banned_until)}.`, 'color:#fbbf24;'));
            } else {
                box.append(el('strong', '', `Neprezentări: ${standing.strikes} din 3${standing.tier >= 1 ? ' (după primul ban)' : ''}`));
            }
            box.append(el('p', '', RULE, 'margin:6px 0 0;font-size:.88em;opacity:.85;'));
            return box;
        }
        function heading(text) { return el('h3', 'open-match-heading', text, 'margin:10px 0 0;color:#d8b66a;'); }
        function matchHeader(match) {
            const box = el('div', '', null, 'display:flex;flex-direction:column;gap:3px;');
            const label = STATUS[match.status] || match.status;
            box.append(el('strong', '', `${SPORT_ICON[match.sport] || '🏅'} ${match.sport} · ${when(match)}`),
                el('span', '', `${place(match)}${match.city ? ` · ${match.city}` : ''}`, 'opacity:.9;'),
                el('span', '', `${label} · ${match.players_present + match.joined} din ${match.players_total} jucători · ≈ ${money(match.price_per_player)} de persoană`, `color:${match.status === 'cancelled' ? '#f87171' : '#d8b66a'};`));
            if (match.note) box.append(el('span', '', `„${match.note}”`, 'font-style:italic;opacity:.85;overflow-wrap:anywhere;'));
            return box;
        }
        function editor(match, view, reload) {
            const form = el('form', '', null, 'display:none;flex-direction:column;gap:8px;margin-top:8px;');
            const INPUT = 'padding:8px;border-radius:8px;border:1px solid rgba(255,255,255,.25);background:rgba(0,0,0,.35);color:#fff;font:inherit;';
            const present = el('input', '', null, INPUT); Object.assign(present, { type: 'number', min: 1, max: 29, value: match.players_present });
            const wanted = el('input', '', null, INPUT); Object.assign(wanted, { type: 'number', min: 2, max: 30, value: match.players_total });
            const level = el('select', '', null, INPUT);
            for (const [value, text] of Object.entries(LEVEL)) { const option = el('option', '', text); option.value = value; option.selected = value === match.level; level.append(option); }
            const note = el('textarea', '', null, INPUT); note.maxLength = 300; note.value = match.note || '';
            const label = (text, input) => { const node = el('label', '', text, 'display:flex;flex-direction:column;gap:3px;'); node.append(input); return node; };
            const save = button('Salvează', '', PRIMARY); save.type = 'submit';
            form.append(label('Câți sunteți (fără jucătorii înscriși din aplicație)', present), label('Total jucători', wanted), label('Nivel', level), label('Notă', note), save);
            form.addEventListener('submit', async event => {
                event.preventDefault();
                const done = await act(save, view.status, () => rpc('update_open_match', { p_match_id: match.id, p_players_present: Number(present.value), p_players_total: Number(wanted.value), p_level: level.value, p_note: note.value.trim() || null }), 'Meciul a fost actualizat.');
                if (done) await reload();
            });
            return form;
        }
        function organizedCard(match, view, reload) {
            const node = el('article', 'open-match-mine', null, CARD + 'display:flex;flex-direction:column;gap:8px;');
            node.append(matchHeader(match));
            if (chatUnread.has(match.id)) node.append(chatButton(match));
            const live = match.status === 'open' || match.status === 'full';
            const list = el('ul', '', null, 'list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;');
            const players = match.players.filter(player => player.status === 'joined' || player.absent);
            if (!players.length) list.append(el('li', '', 'Încă nu s-a înscris nimeni din aplicație.', 'opacity:.8;'));
            for (const player of players) {
                const row = el('li', '', null, 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;');
                row.append(el('span', '', `👤 ${player.name}`, 'flex:1 1 auto;'));
                if (player.absent) row.append(el('span', '', 'Nu s-a prezentat', 'color:#f87171;font-weight:600;'));
                if (live && player.status === 'joined') {
                    const remove = button('Scoate', '', SECONDARY);
                    remove.addEventListener('click', async () => {
                        if (!confirm(`Îl scoți pe ${player.name} din meci? Nu va fi penalizat, dar nu va mai putea reintra.`)) return;
                        if (await act(remove, view.status, () => rpc('remove_open_match_player', { p_match_id: match.id, p_user_id: player.user_id }), 'Jucătorul a fost scos.')) await reload();
                    });
                    row.append(remove);
                }
                if (match.can_mark && player.status === 'joined') {
                    const mark = button(player.absent ? 'Retrage marcajul' : 'Nu s-a prezentat', '', player.absent ? SECONDARY : DANGER);
                    mark.addEventListener('click', async () => {
                        const absent = !player.absent;
                        if (absent && !confirm(`Confirmi că ${player.name} nu s-a prezentat? Marcajul îi afectează accesul la meciurile deschise și îl poate contesta.`)) return;
                        if (await act(mark, view.status, () => rpc('set_open_match_no_show', { p_match_id: match.id, p_user_id: player.user_id, p_absent: absent }), absent ? 'Neprezentare înregistrată.' : 'Marcajul a fost retras.')) await reload();
                    });
                    row.append(mark);
                }
                list.append(row);
            }
            node.append(el('span', '', 'Jucători înscriși din aplicație:', 'font-weight:600;'), list);
            if (match.can_mark) node.append(el('p', '', 'Poți marca neprezentările în primele 48 de ore după meci.', 'margin:0;font-size:.88em;opacity:.85;'));
            const venueActions = el('div', '', null, 'display:flex;gap:8px;flex-wrap:wrap;');
            venueActions.append(detailsButton(match));
            node.append(venueActions);
            if (live) {
                const actions = el('div', '', null, 'display:flex;gap:8px;flex-wrap:wrap;');
                const edit = button('Modifică', '', SECONDARY), cancel = button('Închide meciul', '', DANGER);
                const form = editor(match, view, reload);
                edit.addEventListener('click', () => { form.style.display = form.style.display === 'none' ? 'flex' : 'none'; });
                cancel.addEventListener('click', async () => {
                    if (!confirm('Închizi meciul? Jucătorii înscriși vor fi anunțați. Rezervarea ta rămâne activă.')) return;
                    if (await act(cancel, view.status, () => rpc('cancel_open_match', { p_match_id: match.id }), 'Meciul a fost închis.')) { await reload(); refreshAll(); }
                });
                actions.append(edit, cancel); node.append(actions, form);
            }
            return node;
        }
        function joinedCard(match, view, reload) {
            const node = el('article', 'open-match-mine', null, CARD + 'display:flex;flex-direction:column;gap:8px;');
            node.append(matchHeader(match), el('span', '', `Organizator: ${match.organizer_name}`));
            if (match.my_status === 'joined' && chatUnread.has(match.id)) node.append(chatButton(match));
            if (match.players.length) node.append(el('span', '', `Jucători înscriși: ${match.players.join(', ')}`, 'opacity:.9;'));
            const mine = { joined: 'Ești înscris', left: 'Ai ieșit din meci', removed: 'Organizatorul te-a scos din meci (fără penalizare)' }[match.my_status];
            if (mine) node.append(el('span', '', mine, `color:${match.my_status === 'joined' ? '#4ade80' : '#fbbf24'};font-weight:600;`));
            const actions = el('div', '', null, 'display:flex;gap:8px;flex-wrap:wrap;');
            actions.append(detailsButton(match));
            const map = mapLink(match, '📍 Vezi locația');
            if (map) actions.append(map);
            if (match.my_status === 'joined' && ['open', 'full', 'cancelled'].includes(match.status)) {
                const leave = button(match.status === 'cancelled' ? 'Scoate din listă' : 'Ies din meci', '', match.leave_is_late && match.status !== 'cancelled' ? WARN : SECONDARY);
                leave.addEventListener('click', async () => {
                    const late = match.leave_is_late && match.status !== 'cancelled';
                    if (!confirm(late ? 'Meciul începe în mai puțin de 2 ore. Dacă ieși acum, se numără ca NEPREZENTARE. Ieși totuși?' : 'Ieși din meci? Locul tău devine liber pentru alți jucători.')) return;
                    if (await act(leave, view.status, () => rpc('leave_open_match', { p_match_id: match.id }), late ? 'Ai ieșit din meci. Ieșirea s-a înregistrat ca neprezentare.' : 'Ai ieșit din meci.')) { await reload(); refreshAll(); }
                });
                actions.append(leave);
            }
            if (match.can_report && !match.reported) {
                const report = button('Organizatorul nu a venit', '', DANGER);
                report.addEventListener('click', async () => {
                    if (!confirm('Raportezi că organizatorul nu s-a prezentat? Se înregistrează când confirmă 2 jucători (sau singurul jucător înscris).')) return;
                    if (await act(report, view.status, () => rpc('report_open_match_organizer', { p_match_id: match.id }), 'Raportul a fost trimis.')) await reload();
                });
                actions.append(report);
            } else if (match.reported) actions.append(el('span', '', 'Ai raportat absența organizatorului.', 'opacity:.85;'));
            if (actions.childElementCount) node.append(actions);
            return node;
        }
        function noShowCard(item, view, reload) {
            const node = el('article', 'open-match-no-show', null, CARD + 'display:flex;flex-direction:column;gap:6px;');
            node.append(el('strong', '', `${NO_SHOW_KIND[item.kind] || item.kind} · ${item.sport} · ${item.court_name}`),
                el('span', '', `Meciul din ${dateTime(item.starts_at)} · ${NO_SHOW_STATUS[item.status] || item.status}${item.resolved && item.status === 'active' ? ' (contestație respinsă)' : ''}`, 'opacity:.9;'));
            if (item.contest_text) node.append(el('span', '', `Contestația ta: „${item.contest_text}”`, 'font-style:italic;opacity:.85;overflow-wrap:anywhere;'));
            if (item.resolution_note) node.append(el('span', '', `Răspuns: ${item.resolution_note}`, 'overflow-wrap:anywhere;'));
            if (item.can_contest) {
                const open = button('Contestă', '', SECONDARY);
                const form = el('form', '', null, 'display:none;flex-direction:column;gap:6px;');
                const text = el('textarea', '', null, 'padding:8px;border-radius:8px;border:1px solid rgba(255,255,255,.25);background:rgba(0,0,0,.35);color:#fff;font:inherit;min-height:70px;');
                text.maxLength = 500; text.minLength = 10; text.required = true; text.placeholder = 'Explică ce s-a întâmplat (10–500 de caractere).';
                const send = button('Trimite contestația', '', PRIMARY); send.type = 'submit';
                form.append(text, send);
                open.addEventListener('click', () => { form.style.display = form.style.display === 'none' ? 'flex' : 'none'; text.focus(); });
                form.addEventListener('submit', async event => {
                    event.preventDefault();
                    if (await act(send, view.status, () => rpc('contest_open_match_no_show', { p_no_show_id: item.id, p_text: text.value.trim() }), 'Contestația a fost trimisă. O verificăm cât mai repede.')) await reload();
                });
                node.append(open, form);
            }
            return node;
        }
        async function openMine() {
            if (!state.user) { askLogin(); return; }
            const view = dialog('modal-open-matches', 'Meciurile mele');
            const owner = state.user.id;
            const reload = async () => {
                const ticket = ++mineRequest;
                try {
                    const [mine, standing] = await Promise.all([rpc('my_open_matches'), rpc('my_open_match_standing'), loadChatUnread()]);
                    if (ticket !== mineRequest || state.user?.id !== owner) return;
                    await loadVenues([...mine.organized, ...mine.joined]);
                    if (ticket !== mineRequest || state.user?.id !== owner) return;
                    view.body.replaceChildren(standingBox(standing),
                        heading('Meciuri organizate de tine'),
                        ...(mine.organized.length ? mine.organized.map(match => organizedCard(match, view, reload)) : [el('p', '', 'Nu ai meciuri deschise. Din „Rezervări active” poți apăsa „Caută jucători”.', 'margin:0;opacity:.85;')]),
                        heading('Meciuri la care participi'),
                        ...(mine.joined.length ? mine.joined.map(match => joinedCard(match, view, reload)) : [el('p', '', 'Încă nu ai intrat în niciun meci. Le găsești în meniu, la „Găsește meci”, sau pe pagina principală.', 'margin:0;opacity:.85;')]),
                        ...(standing.no_shows.length ? [heading('Neprezentările tale'), ...standing.no_shows.map(item => noShowCard(item, view, reload))] : []));
                } catch (error) {
                    if (ticket === mineRequest) { view.status.style.color = '#f87171'; view.status.textContent = errorText(error); }
                }
            };
            view.body.replaceChildren(el('p', '', 'Se încarcă…'));
            view.open();
            await reload();
        }

        // ---------------------------------------------------------- mount
        function mount() {
            if (mounted) return;
            mounted = true;
            const root = section();
            if (root) {
                const sport = document.getElementById('open-matches-sport');
                sport?.addEventListener('change', () => void loadList());
                document.getElementById('btn-open-matches-mine')?.addEventListener('click', () => void openMine());
                document.getElementById('filtru-oras-global')?.addEventListener('change', () => void loadList());
                window.addEventListener('spotivity:profile-user', () => void loadList());
                void loadList();
            }
            document.addEventListener('visibilitychange', () => { schedule(); if (!document.hidden) refreshAll(); });
            schedule();
            document.querySelectorAll('[data-open-matches-find]').forEach(target => target.addEventListener('click', () => openFind()));
            document.getElementById('btn-meciurile-mele')?.addEventListener('click', () => {
                const profile = document.getElementById('modal-profil'); if (profile) profile.style.display = 'none';
                void openMine();
            });
            // A different (or no) account never sees the previous account's dialogs.
            let identity = state.user?.id || null;
            window.addEventListener('spotivity:profile-user', () => {
                if ((state.user?.id || null) === identity) return;
                identity = state.user?.id || null; mineRequest++;
                chatUnread = new Map(); chatRequest++; clearInterval(chatTimer); chatTimer = null;
                for (const id of ['modal-open-matches', 'modal-open-match-create', 'modal-open-match-details', 'modal-open-match-chat']) {
                    const view = document.getElementById(id)?.spotivityDialog;
                    if (view) { view.body.replaceChildren(); view.close(); }
                }
                // "Meciul tău" / "Ești înscris" labels belong to the account: reload them.
                if (document.getElementById('modal-open-matches-find')?.spotivityDialog?.isOpen()) void loadFind();
            });
        }
        window.openSpotivityOpenMatches = openMine;
        window.SpotivityOpenMatches = { openCreate, openMine, openFind, openChat, reload: loadList };
        return { mount, openMine, openCreate, openFind, openChat, reload: loadList };
    };
})();
