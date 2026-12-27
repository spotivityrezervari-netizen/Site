/* admin-invitation-accept.js — opens an administrator invitation link
 * (https://spotivity.ro/#admin-invite=<token>). The token is a one-time
 * capability; the server also requires the invited, confirmed email of the
 * signed-in account. The token is removed from the address bar at once and
 * kept only until it is used (at most 72 hours), so it survives signing up,
 * confirming the email or a Google sign-in redirect. */
(() => {
    'use strict';
    const KEY = 'spotivity.admin-invite';
    const TOKEN = /^[A-Za-z0-9_-]{43}$/;
    const MAX_AGE = 72 * 60 * 60 * 1000;
    let dialog = null;
    let busy = false;

    function save(token) {
        try { localStorage.setItem(KEY, JSON.stringify({ token, savedAt: Date.now() })); } catch { /* Kept in memory below. */ }
        memory = token;
    }
    function forget() {
        memory = null;
        try { localStorage.removeItem(KEY); } catch { /* Nothing stored. */ }
    }
    function stored() {
        if (memory) return memory;
        try {
            const value = JSON.parse(localStorage.getItem(KEY) || 'null');
            if (value && TOKEN.test(value.token) && Date.now() - value.savedAt >= 0 && Date.now() - value.savedAt < MAX_AGE) return value.token;
            localStorage.removeItem(KEY);
        } catch { /* Storage blocked or corrupt. */ }
        return null;
    }
    let memory = null;
    (() => {
        const url = new URL(location.href);
        const params = new URLSearchParams(url.hash.slice(1));
        if (!params.has('admin-invite')) return;
        const token = params.get('admin-invite');
        params.delete('admin-invite');
        url.hash = params.toString();
        history.replaceState(history.state, '', url.pathname + url.search + url.hash);
        if (TOKEN.test(token || '')) save(token);
    })();

    const el = (tag, props = {}, children = []) => {
        const node = document.createElement(tag);
        for (const [key, value] of Object.entries(props)) {
            if (key === 'class') node.className = value;
            else if (key === 'text') node.textContent = value;
            else node.setAttribute(key, value);
        }
        node.append(...children);
        return node;
    };
    function close() {
        if (!dialog) return;
        document.removeEventListener('keydown', dialog.keyboard, true);
        dialog.modal.remove(); dialog = null;
        window.syncSpotivityModalScroll?.();
    }
    function shell() {
        close();
        const modal = el('div', { id: 'modal-admin-invitation', class: 'modal workflow-modal admin-invitation-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'admin-invitation-title' });
        modal.style.display = 'flex';
        const panel = el('div', { class: 'modal-continut workflow-panel' });
        const closeButton = el('button', { type: 'button', class: 'buton-inchidere workflow-close', 'aria-label': 'Închide', text: '×' });
        const heading = el('h2', { id: 'admin-invitation-title', class: 'titlu-modal', text: 'Invitație de administrator' });
        const body = el('div', { class: 'admin-invitation-body' });
        const status = el('p', { class: 'workflow-status', role: 'status', 'aria-live': 'polite' });
        const actions = el('div', { class: 'workflow-actions' });
        panel.append(closeButton, heading, body, status, actions); modal.append(panel); document.body.append(modal);
        const keyboard = event => { if (event.key === 'Escape') { event.stopImmediatePropagation(); close(); } };
        closeButton.addEventListener('click', close);
        document.addEventListener('keydown', keyboard, true);
        dialog = { modal, body, status, actions, keyboard };
        window.syncSpotivityModalScroll?.();
        return dialog;
    }
    function action(view, label, handler, primary = false) {
        const button = el('button', { type: 'button', class: primary ? 'buton-rezervare' : 'workflow-secondary', text: label });
        button.addEventListener('click', async () => {
            if (button.disabled) return; button.disabled = true;
            try { await handler(); } finally { if (button.isConnected) button.disabled = false; }
        });
        view.actions.append(button);
        return button;
    }
    function finished(message) {
        forget();
        const view = shell();
        view.status.textContent = message;
        action(view, 'Închide', close, true);
    }
    const expiry = value => {
        const date = new Date(value);
        return Number.isFinite(date.getTime()) ? date.toLocaleString('ro-RO', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Bucharest' }) : '';
    };

    async function accept(token, view) {
        view.status.textContent = 'Se confirmă invitația…';
        const { data, error } = await db.rpc('accept_admin_invitation', { p_token: token });
        if (!error && data?.accepted) {
            forget();
            close();
            const done = shell();
            done.body.append(el('p', { text: 'Invitația a fost acceptată. Ultimul pas: activează verificarea în doi pași, obligatorie pentru administratori.' }));
            action(done, 'Continuă', async () => { close(); await window.refreshSpotivityAdminAccess?.({ force: true }); }, true);
            return;
        }
        const message = String(error?.message || '');
        if (/email_mismatch/.test(message)) {
            view.status.textContent = `Ești conectat cu altă adresă. Invitația este pentru ${error.details || 'altă adresă'}. Deconectează-te și intră cu adresa invitată.`;
            view.actions.replaceChildren();
            action(view, 'Deconectare', async () => { await db.auth.signOut(); await show(); }, true);
            action(view, 'Închide', close);
        } else if (/email_unconfirmed/.test(message)) {
            view.status.textContent = 'Confirmă mai întâi adresa de email (verifică inboxul), apoi deschide din nou această pagină.';
        } else if (/invitation_expired/.test(message)) {
            finished('Invitația a expirat. Cere superadminului o invitație nouă.');
        } else if (/invitation_invalid|invitation_courts_missing/.test(message)) {
            finished('Invitația nu mai este valabilă (a fost deja folosită, anulată sau înlocuită). Cere superadminului o invitație nouă.');
        } else {
            view.status.textContent = 'Invitația nu a putut fi confirmată momentan. Încearcă din nou.';
        }
    }

    // Opens the usual sign-in window; for Google, presses its button once it is ready.
    function openSignIn(google) {
        close();
        const auth = document.getElementById('modal-auth');
        if (!auth) return;
        auth.style.display = 'flex';
        window.syncSpotivityModalScroll?.();
        if (!google) { auth.querySelector('input')?.focus(); return; }
        const started = Date.now();
        const press = () => {
            if (auth.style.display !== 'flex') return;
            const button = document.getElementById('btn-google-login');
            if (button && !button.disabled && !button.closest('[hidden]')) button.click();
            else if (Date.now() - started < 6000) setTimeout(press, 150);
        };
        press();
    }

    async function show() {
        const token = stored();
        if (!token || busy) return;
        busy = true;
        try {
            const [{ data: preview, error }, { data: sessionData }] = await Promise.all([
                db.rpc('preview_admin_invitation', { p_token: token }), db.auth.getSession()]);
            if (error || !preview) {
                const view = shell();
                view.status.textContent = 'Invitația nu poate fi verificată momentan. Reîncarcă pagina pentru a încerca din nou.';
                action(view, 'Închide', close, true);
                return;
            }
            if (preview.status === 'expired') return finished('Invitația a expirat. Cere superadminului o invitație nouă.');
            if (preview.status === 'accepted') return finished('Invitația a fost deja acceptată. Intră în cont cu adresa invitată pentru a administra terenurile.');
            if (preview.status !== 'pending') return finished('Linkul nu mai este valabil. Cere superadminului o invitație nouă.');
            const view = shell();
            const courts = Array.isArray(preview.courts) ? preview.courts : [];
            view.body.append(
                el('p', { text: preview.base_name
                    ? `Ai fost invitat să administrezi baza „${preview.base_name}” pe Spotivity: toate terenurile ei, inclusiv cele adăugate ulterior.`
                    : 'Ai fost invitat să administrezi pe Spotivity:' }),
                el('ul', { class: 'admin-invitation-courts' }, courts.map(name => el('li', { text: String(name) }))),
                el('p', { text: `Invitația este pentru adresa ${preview.email_hint || ''} și expiră pe ${expiry(preview.expires_at)}.` }));
            const session = sessionData?.session;
            if (session?.user) {
                view.body.append(el('p', { class: 'admin-invitation-account', text: `Ești conectat ca ${session.user.email}.` }));
                action(view, 'Acceptă invitația', () => accept(token, view), true);
                action(view, 'Nu acum', () => { forget(); close(); });
            } else {
                view.body.append(el('ol', { class: 'admin-mfa-steps' }, [
                    el('li', { text: 'Intră cu adresa invitată. Cu Google este cel mai rapid: nu alegi parolă și nu confirmi emailul.' }),
                    el('li', { text: 'Apasă „Acceptă invitația”.' }),
                    el('li', { text: 'Activează verificarea în doi pași cu o aplicație de autentificare de pe telefon.' })]));
                action(view, 'Continuă cu Google', () => { openSignIn(true); }, true);
                action(view, 'Cu email și parolă', () => { openSignIn(false); });
                action(view, 'Nu acum', () => { forget(); close(); });
            }
        } finally { busy = false; }
    }

    document.addEventListener('DOMContentLoaded', () => {
        if (typeof db === 'undefined') return;
        setTimeout(show, 0);
        db.auth.onAuthStateChange(event => {
            if (event === 'SIGNED_IN' && stored() && !dialog) setTimeout(show, 0);
        });
    });
})();
