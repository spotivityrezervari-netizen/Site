/* admin-mfa.js — two-step verification (TOTP) for administrators.
 * The server decides: get_admin_access() reports the MFA state and grants no
 * administration scope without an aal2 session when MFA applies. This module
 * only guides the administrator through Supabase Auth MFA (enroll/verify).
 * Codes and secrets never leave Supabase Auth; nothing is stored here. */
(() => {
    'use strict';
    const CODE = /^\d{6}$/;
    let dialog = null;
    let dismissedFor = null;
    let autoPromptedFor = null;
    let currentUser = null;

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

    function profileButton(show) {
        let button = document.getElementById('btn-admin-mfa');
        if (!button && show) {
            const anchor = document.getElementById('btn-administreaza-baza');
            if (!anchor) return;
            button = el('button', { type: 'button', id: 'btn-admin-mfa', class: 'btn-cont admin-mfa-profile-button', text: 'Administrare: verificare în doi pași' });
            button.addEventListener('click', () => { dismissedFor = null; open(); });
            anchor.after(button);
        }
        if (button) button.hidden = !show;
    }

    function close() {
        if (!dialog) return;
        const { modal, previous, keyboard } = dialog;
        document.removeEventListener('keydown', keyboard, true);
        modal.remove();
        dialog = null;
        window.syncSpotivityModalScroll?.();
        if (previous?.isConnected) previous.focus({ preventScroll: true });
    }

    function shell(title) {
        close();
        const previous = document.activeElement;
        const modal = el('div', { id: 'modal-admin-mfa', class: 'modal workflow-modal admin-mfa-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'admin-mfa-title' });
        modal.style.display = 'flex';
        const panel = el('div', { class: 'modal-continut workflow-panel admin-mfa-panel' });
        const closeButton = el('button', { type: 'button', class: 'buton-inchidere workflow-close', 'aria-label': 'Închide', text: '×' });
        const heading = el('h2', { id: 'admin-mfa-title', class: 'titlu-modal', text: title });
        const body = el('div', { class: 'admin-mfa-body' });
        const status = el('p', { class: 'workflow-status admin-mfa-status', role: 'status', 'aria-live': 'polite' });
        const actions = el('div', { class: 'workflow-actions' });
        panel.append(closeButton, heading, body, status, actions);
        modal.append(panel);
        document.body.append(modal);
        const keyboard = event => {
            if (event.key === 'Escape') { event.stopImmediatePropagation(); dismiss(); }
            if (event.key !== 'Tab') return;
            const controls = [...panel.querySelectorAll('button,a[href],input')].filter(node => !node.disabled && !node.hidden && node.getClientRects().length);
            if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls.at(-1)?.focus(); }
            else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); controls[0]?.focus(); }
        };
        closeButton.addEventListener('click', dismiss);
        document.addEventListener('keydown', keyboard, true);
        dialog = { modal, panel, body, status, actions, previous, keyboard };
        window.syncSpotivityModalScroll?.();
        return dialog;
    }

    function dismiss() {
        dismissedFor = currentUser;
        close();
        profileButton(!!currentUser);
    }

    function codeInput() {
        const input = el('input', {
            type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6', pattern: '[0-9]{6}',
            id: 'admin-mfa-code', class: 'admin-mfa-code', 'aria-label': 'Codul de 6 cifre', placeholder: '000000'
        });
        input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, 6); });
        return el('div', { class: 'grup-input' }, [el('label', { for: 'admin-mfa-code', text: 'Codul de 6 cifre din aplicație' }), input]);
    }

    function qrSource(value) {
        if (typeof value !== 'string') return '';
        if (/^data:image\/svg\+xml[;,]/.test(value)) return value;
        if (/^\s*<svg[\s>]/.test(value)) return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(value);
        return '';
    }

    async function verified(view) {
        // Realtime keeps the token it was given; hand it the new aal2 token so
        // administrator chat keeps receiving messages.
        try {
            const { data } = await db.auth.getSession();
            if (data?.session?.access_token) await db.realtime?.setAuth?.(data.session.access_token);
        } catch { /* The next token refresh updates Realtime as well. */ }
        view.status.textContent = 'Verificare reușită.';
        dismissedFor = null;
        close();
        profileButton(false);
        await window.refreshSpotivityAdminAccess?.({ force: true });
        window.dispatchEvent(new CustomEvent('spotivity:admin-mfa-verified'));
    }

    function submitButton(view, label, handler) {
        const button = el('button', { type: 'button', class: 'buton-rezervare', text: label });
        let busy = false;
        const run = async () => {
            if (busy) return;
            const input = view.body.querySelector('#admin-mfa-code');
            if (!CODE.test(input.value)) { view.status.textContent = 'Scrie cele 6 cifre afișate acum în aplicație.'; input.focus(); return; }
            busy = true; button.disabled = true; view.status.textContent = 'Se verifică…';
            try { await handler(input.value); }
            catch (error) {
                const message = String(error?.message || error?.code || '');
                view.status.textContent = /invalid|code|expired|verify/i.test(message)
                    ? 'Codul nu este corect sau a expirat. Așteaptă codul următor și încearcă din nou.'
                    : /rate|too many|429/i.test(message) ? 'Prea multe încercări. Așteaptă un minut.' : 'Verificarea nu a reușit. Încearcă din nou.';
                input.value = ''; input.focus();
            } finally { busy = false; if (button.isConnected) button.disabled = false; }
        };
        button.addEventListener('click', run);
        view.body.addEventListener('keydown', event => { if (event.key === 'Enter' && event.target.id === 'admin-mfa-code') { event.preventDefault(); run(); } });
        view.actions.append(button);
        return button;
    }

    function laterButton(view, label = 'Mai târziu') {
        const button = el('button', { type: 'button', class: 'workflow-secondary', text: label });
        button.addEventListener('click', dismiss);
        view.actions.append(button);
    }

    async function openChallenge(factor) {
        const view = shell('Cod de verificare');
        view.body.append(
            el('p', { text: 'Contul tău de administrator este protejat cu verificare în doi pași. Deschide aplicația de autentificare și scrie codul pentru Spotivity.' }),
            codeInput());
        submitButton(view, 'Confirmă', async code => {
            const { error } = await db.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
            if (error) throw error;
            await verified(view);
        });
        laterButton(view, 'Anulează');
        view.body.querySelector('#admin-mfa-code').focus();
    }

    async function openEnrollment() {
        const view = shell('Activează verificarea în doi pași');
        view.status.textContent = 'Se pregătește codul QR…';
        laterButton(view);
        // A started but unfinished setup blocks a new one with the same name.
        try {
            const { data } = await db.auth.mfa.listFactors();
            for (const factor of (data?.all || []).filter(item => item.factor_type === 'totp' && item.status !== 'verified'))
                await db.auth.mfa.unenroll({ factorId: factor.id });
        } catch { /* Enrollment below reports any real problem. */ }
        if (dialog !== view) return;
        const { data, error } = await db.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Spotivity ${new Date().toISOString().slice(0, 10)}` });
        if (dialog !== view) return;
        const src = qrSource(data?.totp?.qr_code);
        if (error || !data?.id || !src) {
            view.status.textContent = 'Codul QR nu a putut fi creat. Închide fereastra și încearcă din nou.';
            return;
        }
        const secret = String(data.totp.secret || '');
        const image = el('img', { src, alt: 'Cod QR pentru aplicația de autentificare', class: 'admin-mfa-qr', width: '200', height: '200' });
        const steps = el('ol', { class: 'admin-mfa-steps' }, [
            el('li', { text: 'Instalează pe telefon o aplicație de autentificare: Google Authenticator, Microsoft Authenticator sau alta.' }),
            el('li', { text: 'În aplicație, alege „Adaugă cont” și scanează codul QR de mai jos.' }),
            el('li', { text: 'Scrie codul de 6 cifre afișat de aplicație.' }),
        ]);
        const manual = el('p', { class: 'admin-mfa-secret' }, [
            el('span', { text: 'Nu poți scana? Introdu manual cheia: ' }),
            el('code', { text: secret.replace(/(.{4})/g, '$1 ').trim() })]);
        view.body.append(
            el('p', { text: 'Pentru siguranța bazelor sportive și a datelor clienților, conturile de administrator folosesc un cod de pe telefon pe lângă parolă.' }),
            steps, image, manual, codeInput(),
            el('p', { class: 'admin-mfa-note', text: 'Păstrează aplicația pe telefon. Dacă îl pierzi, superadminul îți poate reseta verificarea.' }));
        view.status.textContent = '';
        view.actions.replaceChildren();
        submitButton(view, 'Activează', async code => {
            const { error: verifyError } = await db.auth.mfa.challengeAndVerify({ factorId: data.id, code });
            if (verifyError) throw verifyError;
            await verified(view);
        });
        laterButton(view);
    }

    async function open() {
        if (!currentUser || dialog) return;
        const user = currentUser;
        try {
            const [{ data: level }, { data: factors }] = await Promise.all([
                db.auth.mfa.getAuthenticatorAssuranceLevel(), db.auth.mfa.listFactors()]);
            if (user !== currentUser || dialog) return;
            if (level?.currentLevel === 'aal2') { await window.refreshSpotivityAdminAccess?.({ force: true }); return; }
            const factor = (factors?.totp || []).find(item => item.status === 'verified');
            if (factor) await openChallenge(factor);
            else await openEnrollment();
        } catch {
            if (user !== currentUser) return;
            const view = shell('Verificare în doi pași');
            view.status.textContent = 'Verificarea nu poate fi pornită momentan. Reîncarcă pagina și încearcă din nou.';
            laterButton(view, 'Închide');
        }
    }

    /** Called with get_admin_access().mfa. True when administration may open. */
    function gate(mfa, { userId, interactive = false } = {}) {
        if (userId !== currentUser) { currentUser = userId || null; dismissedFor = null; autoPromptedFor = null; }
        if (!mfa || typeof mfa !== 'object') { profileButton(false); return true; }
        if (mfa.level === 'aal2') { profileButton(false); return true; }
        // Every administrator must enroll; the server additionally refuses
        // administration rights whenever MFA applies and the session is aal1.
        profileButton(true);
        const allowed = interactive || (autoPromptedFor !== currentUser && dismissedFor !== currentUser);
        if (allowed && !dialog) {
            autoPromptedFor = currentUser;
            setTimeout(open, 0);
        }
        return false;
    }

    window.spotivityAdminMfa = { gate, open: () => { dismissedFor = null; return open(); } };

    document.addEventListener('DOMContentLoaded', () => {
        db.auth.onAuthStateChange((event, session) => {
            const next = session?.user?.id || null;
            if (event === 'SIGNED_OUT' || next !== currentUser) {
                close();
                profileButton(false);
                currentUser = next; dismissedFor = null; autoPromptedFor = null;
            }
        });
    });
})();
