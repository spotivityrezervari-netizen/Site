/* Superadmin review of open matches: no-show contests and bans (054), reported chat messages (055). SQL authorizes every call. */
(() => {
    'use strict';
    const element = (tag, className, text) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = text;
        return node;
    };
    const date = value => {
        const parsed = new Date(value);
        return value && Number.isFinite(parsed.getTime())
            ? new Intl.DateTimeFormat('ro-RO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Bucharest' }).format(parsed)
            : '—';
    };
    const KIND = { no_show: 'Neprezentare (marcată de organizator)', late_leave: 'Ieșire cu mai puțin de 2 ore înainte', organizer_no_show: 'Organizator absent (raportat de jucători)' };
    const STATUS = { contested: 'Contestată', active: 'Se numără', annulled: 'Anulată' };
    const standingText = s => !s ? '' : s.permanent ? 'Interdicție permanentă'
        : s.banned_until ? `Ban până la ${date(s.banned_until)}` : `${s.strikes} din 3 neprezentări${s.tier >= 1 ? ' (după primul ban)' : ''}`;
    window.createOpenMatchReview = function(db) {
        const workspace = document.getElementById('base-admin-workspace');
        const tools = workspace?.querySelector('.base-admin-tools');
        if (!tools || document.getElementById('btn-open-match-review')) return null;
        let role = null, request = 0, previousFocus = null;
        const button = element('button', 'card-sport admin-menu-card admin-comun');
        button.id = 'btn-open-match-review'; button.type = 'button'; button.hidden = true; button.style.display = 'none';
        button.append(element('h2', '', 'Meciuri deschise'), element('span', 'admin-card-detail', 'Contestații, interdicții, mesaje raportate'));
        tools.append(button);
        const modal = element('div', 'modal late-cancellation-modal');
        modal.id = 'modal-open-match-review'; modal.style.display = 'none';
        modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true'); modal.setAttribute('aria-labelledby', 'open-match-review-title');
        const panel = element('section', 'modal-continut late-cancellation-panel'); panel.tabIndex = -1;
        const header = element('div', 'late-cancellation-heading');
        const title = element('h2', '', 'Meciuri deschise · neprezentări'); title.id = 'open-match-review-title';
        const closeButton = element('button', 'late-cancellation-close', 'Închide'); closeButton.type = 'button';
        header.append(title, closeButton);
        const intro = element('p', 'late-cancellation-intro', 'Neprezentările de la meciurile deschise sunt separate de rezervări: un ban oprește doar intrarea în meciuri deschise. 3 neprezentări în 6 luni → 14 zile fără meciuri deschise; încă 3 → interdicție permanentă. Acceptarea unei contestații șterge neprezentarea și recalculează banul. Ridicarea banului pornește contorul de la 0.');
        const filter = element('select', 'btn-cont');
        for (const [value, text] of [['contested', 'Contestații deschise'], ['active', 'Neprezentări care se numără'], ['annulled', 'Anulate'], ['all', 'Toate']]) {
            const option = element('option', '', text); option.value = value; filter.append(option);
        }
        filter.setAttribute('aria-label', 'Ce neprezentări afișez');
        const refresh = element('button', 'btn-cont late-cancellation-refresh', 'Reîncarcă'); refresh.type = 'button';
        const actions = element('div', 'late-cancellation-actions'); actions.append(filter, refresh);
        const status = element('p', 'late-cancellation-status'); status.setAttribute('role', 'status');
        const list = element('div', 'late-cancellation-list');
        const bansTitle = element('h3', 'late-restriction-heading', 'Jucători cu neprezentări sau ban');
        const bans = element('div', 'late-cancellation-list');
        const reportsTitle = element('h3', 'late-restriction-heading', 'Mesaje raportate din chatul meciurilor');
        const reports = element('div', 'late-cancellation-list');
        panel.append(header, intro, actions, status, list, bansTitle, bans, reportsTitle, reports); modal.append(panel); workspace.append(modal);

        function close(restore = true) {
            request++; modal.style.display = 'none'; list.replaceChildren(); bans.replaceChildren(); reports.replaceChildren(); status.textContent = '';
            window.syncSpotivityModalScroll?.();
            if (restore && previousFocus?.isConnected) previousFocus.focus();
        }
        function clear() { role = null; close(false); button.hidden = true; button.style.display = 'none'; }
        async function call(name, args) {
            const { data, error } = await db.rpc(name, args);
            if (error) throw error;
            return data;
        }
        function noShowCard(item) {
            const card = element('article', 'late-cancellation-card');
            card.append(element('h3', '', `${item.name} · ${item.email || 'cont șters'}`),
                element('p', 'late-cancellation-contact', `${KIND[item.kind] || item.kind} · ${STATUS[item.status] || item.status}`),
                element('p', 'late-cancellation-contact', `${item.sport} · ${item.court_name} · meciul din ${date(item.starts_at)}`),
                element('p', 'late-cancellation-contact', `Marcat de: ${item.marked_by} · ${date(item.created_at)}`),
                element('p', 'late-cancellation-contact', `Situația jucătorului: ${standingText(item.standing)}`));
            if (item.contest_text) card.append(element('blockquote', '', `„${item.contest_text}” (${date(item.contested_at)})`));
            if (item.resolution_note) card.append(element('p', 'late-cancellation-contact', `Răspuns: ${item.resolution_note}`));
            if (item.status === 'contested') {
                const note = element('input', ''); note.type = 'text'; note.maxLength = 500; note.placeholder = 'Răspuns pentru jucător (opțional)';
                note.setAttribute('aria-label', 'Răspuns pentru jucător');
                const accept = element('button', 'btn-cont', 'Acceptă (șterge neprezentarea)'); accept.type = 'button';
                const reject = element('button', 'btn-cont', 'Respinge'); reject.type = 'button';
                const decide = async (value, target) => {
                    if (!confirm(value ? 'Accepți contestația? Neprezentarea se șterge și banul se recalculează.' : 'Respingi contestația? Neprezentarea rămâne și nu mai poate fi contestată.')) return;
                    target.disabled = true;
                    try { await call('admin_resolve_open_match_contest', { p_no_show_id: item.id, p_accept: value, p_note: note.value.trim() || null }); status.textContent = 'Decizia a fost salvată.'; await load(); }
                    catch { status.textContent = 'Decizia nu a putut fi salvată. Reîncarcă și încearcă din nou.'; target.disabled = false; }
                };
                accept.addEventListener('click', () => decide(true, accept)); reject.addEventListener('click', () => decide(false, reject));
                const row = element('div', 'late-cancellation-actions'); row.append(note, accept, reject); card.append(row);
            }
            return card;
        }
        function banCard(item) {
            const card = element('article', 'late-cancellation-card');
            card.append(element('h3', '', `${item.name} · ${item.email || 'cont șters'}`), element('p', 'late-cancellation-contact', standingText(item.standing)));
            const lift = element('button', 'btn-cont', item.standing?.can_join ? 'Resetează contorul' : 'Ridică banul'); lift.type = 'button';
            lift.addEventListener('click', async () => {
                const reason = prompt('Motivul ridicării (opțional, rămâne în istoric):', '');
                if (reason === null) return;
                lift.disabled = true;
                try { await call('admin_pardon_open_match_ban', { p_user_id: item.user_id, p_note: reason.trim() || null }); status.textContent = 'Contorul a fost resetat.'; await load(); }
                catch { status.textContent = 'Acțiunea nu a reușit. Reîncarcă și încearcă din nou.'; lift.disabled = false; }
            });
            card.append(lift);
            return card;
        }
        function reportCard(item) {
            const card = element('article', 'late-cancellation-card');
            card.append(element('h3', '', `${item.author_name} · ${item.author_email || 'cont șters'}`),
                element('p', 'late-cancellation-contact', `${item.sport} · ${item.court_name} · meciul din ${date(item.starts_at)}`),
                element('p', 'late-cancellation-contact', `Scris: ${date(item.created_at)} · raportat de ${item.reports} ${item.reports === 1 ? 'persoană' : 'persoane'} (prima dată ${date(item.reported_at)})`),
                element('blockquote', '', item.deleted ? '(mesajul a fost deja șters)' : `„${item.body}”`));
            if (item.reasons?.length) card.append(element('p', 'late-cancellation-contact', `Motive: ${item.reasons.join(' · ')}`));
            const remove = element('button', 'btn-cont', 'Șterge mesajul'); remove.type = 'button';
            const keep = element('button', 'btn-cont', 'Păstrează (fără problemă)'); keep.type = 'button';
            const decide = async (value, target) => {
                if (!confirm(value ? 'Ștergi mesajul? Textul dispare pentru toți participanții.' : 'Păstrezi mesajul și închizi raportarea?')) return;
                target.disabled = true;
                try { await call('admin_resolve_open_match_message_report', { p_message_id: item.message_id, p_remove: value }); status.textContent = 'Decizia a fost salvată.'; await load(); }
                catch { status.textContent = 'Decizia nu a putut fi salvată. Reîncarcă și încearcă din nou.'; target.disabled = false; }
            };
            remove.addEventListener('click', () => decide(true, remove)); keep.addEventListener('click', () => decide(false, keep));
            const row = element('div', 'late-cancellation-actions'); row.append(remove, keep); card.append(row);
            return card;
        }
        async function load() {
            if (!role?.isSuper) return;
            const ticket = ++request; refresh.disabled = true; status.textContent = 'Se încarcă…';
            try {
                const [items, banned] = await Promise.all([call('admin_list_open_match_no_shows', { p_status: filter.value }), call('admin_list_open_match_bans')]);
                if (ticket !== request) return;
                list.replaceChildren(...(items.length ? items.map(noShowCard) : [element('p', 'late-cancellation-intro', 'Nimic de afișat pentru acest filtru.')]));
                bans.replaceChildren(...(banned.length ? banned.map(banCard) : [element('p', 'late-cancellation-intro', 'Niciun jucător cu neprezentări.')]));
                // Chat reports (055) load on their own: the rest of the panel works before 055 is applied.
                try {
                    const reported = await call('admin_list_open_match_message_reports', {});
                    if (ticket !== request) return;
                    reports.replaceChildren(...(reported.length ? reported.map(reportCard) : [element('p', 'late-cancellation-intro', 'Niciun mesaj raportat.')]));
                } catch { if (ticket === request) reports.replaceChildren(element('p', 'late-cancellation-intro', 'Mesajele raportate nu au putut fi încărcate.')); }
                status.textContent = '';
            } catch {
                if (ticket === request) status.textContent = 'Lista nu a putut fi încărcată. Este necesară sesiunea de superadmin cu verificare în doi pași.';
            } finally { if (ticket === request) refresh.disabled = false; }
        }
        function open() {
            if (!role?.isSuper) return;
            previousFocus = document.activeElement; modal.style.display = 'flex'; window.syncSpotivityModalScroll?.();
            panel.focus({ preventScroll: true }); void load();
        }
        button.addEventListener('click', open); refresh.addEventListener('click', load); filter.addEventListener('change', load);
        closeButton.addEventListener('click', () => close());
        modal.addEventListener('click', event => { if (event.target === modal) close(); });
        modal.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); close(); } });
        window.addEventListener('spotivity:admin-role', event => {
            clear();
            if (event.detail?.isSuper === true && event.detail.userId) { role = { isSuper: true, userId: event.detail.userId }; button.hidden = false; button.style.display = 'flex'; }
        });
        window.addEventListener('spotivity:admin-clear', clear);
        return { open, close, clear };
    };
    const start = () => { if (typeof db !== 'undefined') window.createOpenMatchReview(db); };
    if (document.getElementById('base-admin-workspace')) start();
    else document.addEventListener('DOMContentLoaded', start);
})();
