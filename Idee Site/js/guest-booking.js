// Reservations use one server transaction for all consecutive hourly slots.
// Contact details and cancellation secrets stay in memory, never in storage.
(() => {
    'use strict';
    const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
    const pendingOwn = new Map();
    let guestAttempt = null;
    let guestDialog = null;
    let cancelLink = null;
    const initial = new URL(window.location.href);
    const fragment = new URLSearchParams(initial.hash.slice(1));
    if (fragment.has('anulare-rezervare') || fragment.has('rezervare')) {
        cancelLink = { booking_id: fragment.get('anulare-rezervare') || fragment.get('rezervare'), token: fragment.get('token'), viewOnly: !fragment.has('anulare-rezervare') };
        fragment.delete('anulare-rezervare');
        fragment.delete('rezervare');
        fragment.delete('token');
        initial.hash = fragment.toString();
        window.history.replaceState(window.history.state, '', initial.pathname + initial.search + initial.hash);
    }

    class WorkflowError extends Error {
        constructor(message, code, unknown = false, retryable = false) {
            super(message); this.code = code; this.unknown = unknown; this.retryable = retryable;
        }
    }
    const errors = {
        booking_limit: 'Ai deja o rezervare la acest sport în ziua aleasă, indiferent de teren sau oraș. Poți selecta mai multe ore consecutive într-o singură rezervare.',
        slot_unavailable: 'Una dintre ore nu mai este disponibilă. Alege alte ore.',
        invalid_hours: 'Selectează numai ore consecutive, pe același teren.',
        price_changed: 'Prețul terenului s-a modificat. Verifică noul total și confirmă din nou rezervarea.',
        invalid_quote: 'Prețul nu poate fi confirmat. Revino la ore și reîncarcă terenul.',
        invalid_contact: 'Verifică numele, adresa de email și numărul de telefon.',
        invalid_token: 'Linkul de anulare este invalid sau a expirat.',
        booking_ended: 'O rezervare finalizată nu mai poate fi anulată.',
        forbidden: 'Nu ai permisiunea să modifici această rezervare.',
        unauthorized: 'Sesiunea a expirat. Conectează-te din nou.',
        rate_limit: 'Ai trimis prea multe cereri. Încearcă din nou puțin mai târziu.',
        service_unavailable: 'Serviciul de rezervări nu este disponibil momentan. Încearcă din nou.',
        guest_unavailable: 'Rezervarea fără cont nu este disponibilă până la activarea emailurilor de confirmare. Nu a fost creată nicio rezervare. Poți rezerva dintr-un cont sau poți contacta baza.'
    };
    const localizedErrors = {
        booking_restricted: {
            ro: 'Nu poți face rezervări la acest teren cât timp restricția este activă. Contactează administratorul terenului pentru detalii.',
            hu: 'Amíg a korlátozás érvényes, ezen a pályán nem foglalhatsz. A részletekért fordulj a pálya adminisztrátorához.',
            en: 'You cannot book this court while the restriction is active. Contact the court administrator for details.'
        }
    };
    errors.completed_booking = errors.booking_ended;
    errors.invalid_cancellation = errors.invalid_token;
    errors.unauthenticated = errors.unauthorized;
    async function post(payload, token) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 25000);
        try {
            const response = await fetch(`${supabaseUrl}/functions/v1/booking-workflow`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', apikey: supabaseKey,
                    ...(token ? { Authorization: `Bearer ${token}` } : {}) },
                body: JSON.stringify(payload), signal: controller.signal, referrerPolicy: 'no-referrer'
            });
            let data = null;
            try { data = await response.json(); } catch (_) { /* A lost acknowledgement is retryable with the same request UUID. */ }
            if (!response.ok || !data || data.error) {
                const code = typeof data?.code === 'string' ? data.code : 'service_unavailable';
                const unknown = (response.status >= 500 || !data) && code !== 'guest_unavailable';
                const message = localizedErrors[code]?.[window.lang] || localizedErrors[code]?.ro || errors[code]
                    || 'Cererea nu a putut fi finalizată. Verifică datele și încearcă din nou.';
                throw new WorkflowError(message, code, unknown, response.status >= 500 || response.status === 429 || (response.ok && !data));
            }
            if (!UUID.test(String(data.booking_id || ''))) {
                throw new WorkflowError('Răspunsul nu confirmă rezervarea. Apasă din nou pentru a verifica aceeași cerere, fără a crea o dublură.', 'unknown_response', true, true);
            }
            return data;
        } catch (error) {
            if (error instanceof WorkflowError) throw error;
            throw new WorkflowError('Nu am putut confirma răspunsul serverului. Apasă din nou pentru a verifica aceeași rezervare, fără a crea o dublură.', 'unknown_response', true, true);
        } finally { clearTimeout(timer); }
    }
    // Share links (migration 057): two random tokens per booking attempt, one for a
    // link without contact details and one with them. Only their SHA-256 digests are
    // sent; the tokens stay in memory and end up only in the link the person sends.
    const hex = bytes => Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, '0')).join('');
    async function shareKeys() {
        try {
            const token = () => hex(crypto.getRandomValues(new Uint8Array(32)));
            const digest = async value => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
            const tokens = { plain: token(), contact: token() };
            return { tokens, hashes: { plain: await digest(tokens.plain), contact: await digest(tokens.contact) } };
        } catch (_) { return null; } // No Web Crypto: the confirmation links to the court page instead.
    }
    function withShare(result, keys) {
        if (result && keys && result.share_ready === true) result.share_tokens = { ...keys.tokens };
        return result;
    }
    function normalizeSelection(selection) {
        const hours = [...new Set(selection.hours || [])].sort();
        if (!hours.length || hours.some((hour, i) => !/^\d{2}:00$/.test(hour)
            || (i > 0 && Number(hour.slice(0, 2)) !== Number(hours[i - 1].slice(0, 2)) + 1))) {
            throw new WorkflowError(errors.invalid_hours, 'invalid_hours');
        }
        const total = selection.expected_total;
        if (typeof total !== 'number' || !Number.isFinite(total) || !Number.isSafeInteger(Math.round(total * 100)) || total < 0
            || Math.abs(Math.round(total * 100) - total * 100) > 0.000001) {
            throw new WorkflowError(errors.invalid_quote, 'invalid_quote');
        }
        return { court_id: String(selection.court_id), day: String(selection.day), hours,
            with_ball: selection.with_ball === true, expected_total: total };
    }
    function summaryText(selection) {
        const hours = selection.hours || [];
        const end = hours.length ? `${String(Number(hours[hours.length - 1].slice(0, 2)) + 1).padStart(2, '0')}:00` : '';
        const day = /^\d{4}-\d{2}-\d{2}$/.test(selection.day || '')
            ? `${selection.day.slice(8, 10)}.${selection.day.slice(5, 7)}.${selection.day.slice(0, 4)}` : selection.day || '';
        return `${selection.court_name || selection.court || ''}${day ? ` · ${day}` : ''}${hours.length ? ` · ${hours[0]}–${end}` : ''}`.replace(/^ · /, '');
    }
    function mountDialog(id, title) {
        const previous = document.activeElement;
        const modal = document.createElement('div');
        modal.id = id; modal.className = 'modal workflow-modal'; modal.style.display = 'flex';
        modal.setAttribute('role', 'dialog'); modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-labelledby', `${id}-title`);
        const content = document.createElement('div'); content.className = 'modal-continut workflow-panel';
        const close = document.createElement('button'); close.type = 'button'; close.className = 'buton-inchidere workflow-close';
        close.setAttribute('aria-label', 'Închide'); close.textContent = '×';
        const heading = document.createElement('h2'); heading.id = `${id}-title`; heading.className = 'titlu-modal'; heading.textContent = title;
        content.append(close, heading); modal.append(content); document.body.append(modal); document.body.classList.add('fara-scroll');
        let dismiss = () => {};
        close.addEventListener('click', () => dismiss());
        const keyboard = event => {
            if (event.key === 'Escape') { event.stopImmediatePropagation(); dismiss(); }
            if (event.key !== 'Tab') return;
            const elements = [...content.querySelectorAll('button,input,a[href]')].filter(el => !el.disabled && !el.hidden && el.offsetParent !== null);
            if (!elements.length) return;
            if (event.shiftKey && document.activeElement === elements[0]) { event.preventDefault(); elements[elements.length - 1].focus(); }
            else if (!event.shiftKey && document.activeElement === elements[elements.length - 1]) { event.preventDefault(); elements[0].focus(); }
        };
        document.addEventListener('keydown', keyboard, true);
        return { modal, content, close,
            onDismiss(fn) { dismiss = fn; },
            remove() {
                document.removeEventListener('keydown', keyboard, true); modal.remove();
                if (![...document.querySelectorAll('.modal')].some(el => ['flex', 'block'].includes(el.style.display))) document.body.classList.remove('fara-scroll');
                if (previous?.isConnected) previous.focus();
            }
        };
    }
    function statusNode() {
        const status = document.createElement('p'); status.className = 'workflow-status'; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
        return status;
    }
    function attendanceWarning(id) {
        const warning = document.createElement('p'); warning.id = id; warning.className = 'workflow-attendance-warning';
        warning.setAttribute('data-i18n', 'neprezentari_avertisment');
        warning.textContent = window.dict?.[window.lang]?.neprezentari_avertisment || 'La mai mult de 3 neprezentări sau anulări târzii, riști închiderea contului.';
        return warning;
    }
    function notificationText(result) {
        return result.notification_status === 'submitted'
            ? 'Rezervarea este confirmată. Datele și linkul de anulare au fost trimise serviciului de email.'
            : result.notification_status === 'queued'
                ? 'Rezervarea este confirmată. Emailul cu datele și linkul de anulare este în curs de trimitere.'
                : 'Rezervarea este confirmată. Trimiterea emailului nu este configurată momentan. Contactează baza pentru anulare.';
    }
    // After a confirmed booking: the details, the email status and a way to send them
    // to friends. With share tokens (057) the link opens the booking page
    // (rezervare/?cod=...); without them it is the court's public page. The message
    // never carries the booking id or the cancellation token.
    let confirmationDialog = null;
    const SHARE_TOKEN = /^[0-9a-f]{64}$/;
    function shareLink(token) {
        if (!SHARE_TOKEN.test(token || '') || typeof window.siteHomeUrl !== 'function') return '';
        try {
            const url = new URL('rezervare/', window.siteHomeUrl());
            url.search = ''; url.hash = ''; url.searchParams.set('cod', token);
            return url.href;
        } catch (_) { return ''; }
    }
    function shareMessage(details, link) {
        const lines = [`Am rezervat pe Spotivity: ${summaryText(details)}.`];
        if (link) { lines.push(`Detalii, locația și prețul: ${link}`); return lines.join('\n'); }
        const courtUrl = window.safeUrl?.(details.court_url) || '';
        const location = window.safeUrl?.(details.location) || '';
        if (courtUrl) lines.push(`Terenul: ${courtUrl}`);
        if (location) lines.push(`Locația: ${location}`);
        return lines.join('\n');
    }
    function showConfirmation(result, details = {}) {
        confirmationDialog?.remove();
        const dialog = mountDialog('confirmare-rezervare', 'Rezervare confirmată');
        confirmationDialog = dialog;
        const summary = document.createElement('p'); summary.className = 'workflow-summary'; summary.id = 'confirmare-rezervare-detalii';
        const total = typeof details.total === 'number' && Number.isFinite(details.total) ? ` · Total: ${details.total.toLocaleString('ro-RO')} lei` : '';
        summary.textContent = `${summaryText(details)}${total}`;
        const email = document.createElement('p'); email.className = 'workflow-copy'; email.id = 'confirmare-rezervare-email';
        email.textContent = notificationText(result);
        const tokens = result?.share_tokens;
        const hasPage = !!(shareLink(tokens?.plain) && shareLink(tokens?.contact));
        const invite = document.createElement('p'); invite.className = 'workflow-copy';
        invite.textContent = hasPage ? 'Trimite linkul rezervării celor cu care joci. Ei văd terenul, locația, ora și prețul:'
            : 'Trimite detaliile și linkul terenului celor cu care joci:';
        // Contact details are shared only by an explicit choice, per message.
        const consent = document.createElement('label'); consent.className = 'workflow-copy'; consent.htmlFor = 'confirmare-rezervare-contact';
        const consentBox = document.createElement('input'); consentBox.type = 'checkbox'; consentBox.id = 'confirmare-rezervare-contact';
        consent.append(consentBox, ' Arată în link numele și telefonul meu, ca să mă poată suna');
        consent.hidden = !hasPage;
        const status = statusNode();
        const message = () => shareMessage(details, hasPage ? shareLink(consentBox.checked ? tokens.contact : tokens.plain) : '');
        const actions = document.createElement('div'); actions.className = 'workflow-actions';
        const button = (id, text, className, onclick) => {
            const node = document.createElement('button'); node.type = 'button'; node.id = id; node.className = className; node.textContent = text;
            node.addEventListener('click', onclick); return node;
        };
        const whatsapp = button('confirmare-rezervare-whatsapp', 'Trimite pe WhatsApp', 'workflow-secondary', () => {
            window.open(`https://wa.me/?text=${encodeURIComponent(message())}`, '_blank', 'noopener,noreferrer');
        });
        // "sms:?&body=" is read by both Android and iOS Messages.
        const sms = button('confirmare-rezervare-sms', 'Trimite prin mesaj (SMS)', 'workflow-secondary', () => {
            window.location.href = `sms:?&body=${encodeURIComponent(message())}`;
        });
        const copy = button('confirmare-rezervare-copiaza', 'Copiază mesajul', 'workflow-secondary', async () => {
            try {
                await navigator.clipboard.writeText(message());
                status.textContent = 'Mesajul a fost copiat. Îl poți lipi în orice aplicație.';
            } catch (_) {
                status.textContent = 'Nu am putut copia automat. Folosește butoanele WhatsApp sau SMS.';
            }
        });
        copy.hidden = !navigator.clipboard?.writeText;
        const done = button('confirmare-rezervare-gata', 'Gata', 'buton-rezervare', () => close());
        const close = () => { if (confirmationDialog === dialog) confirmationDialog = null; dialog.remove(); };
        dialog.onDismiss(close);
        actions.append(whatsapp, sms, copy, done);
        dialog.content.append(summary, email, invite, consent, status, actions);
        done.focus();
        return dialog;
    }
    function createGuest(selection, display = {}) {
        if (guestDialog) return Promise.resolve(null);
        const normalized = normalizeSelection(selection);
        if (!guestAttempt) guestAttempt = { selection: normalized, display: { ...display }, payload: null, uncertain: false };
        const attempt = guestAttempt;
        const dialog = mountDialog('modal-rezervare-vizitator', 'Rezervă fără cont');
        guestDialog = dialog;
        const summary = document.createElement('p'); summary.className = 'workflow-summary';
        summary.textContent = `${summaryText({ ...attempt.selection, ...attempt.display })} · Total: ${attempt.selection.expected_total.toLocaleString('ro-RO')} lei`;
        const intro = document.createElement('p'); intro.className = 'workflow-copy';
        intro.textContent = 'Nu se creează un cont. Primești pe email datele rezervării și un link pentru anulare.';
        const form = document.createElement('form'); form.className = 'workflow-form';
        for (const field of [
            ['contact_name', 'Nume și prenume', 'text', 'name', 120],
            ['email', 'Email', 'email', 'email', 254],
            ['phone', 'Număr de telefon', 'tel', 'tel', 50]
        ]) {
            const label = document.createElement('label'); label.htmlFor = `guest-${field[0]}`; label.textContent = field[1];
            const input = document.createElement('input'); input.id = `guest-${field[0]}`; input.name = field[0]; input.type = field[2];
            input.autocomplete = field[3]; input.maxLength = field[4]; input.required = true;
            if (field[0] === 'contact_name') input.minLength = 2;
            if (attempt.payload) input.value = attempt.payload[field[0]];
            form.append(label, input);
        }
        const policy = document.createElement('p'); policy.className = 'workflow-copy';
        policy.textContent = 'Poți avea o singură rezervare pe zi la același sport, în orice oraș. Aceasta poate include mai multe ore consecutive. Rezervările finalizate nu pot fi anulate.';
        const warning = attendanceWarning('guest-booking-attendance-warning');
        const status = statusNode();
        const actions = document.createElement('div'); actions.className = 'workflow-actions';
        const submit = document.createElement('button'); submit.type = 'submit'; submit.id = 'guest-booking-submit'; submit.className = 'buton-rezervare'; submit.textContent = attempt.payload ? 'Verifică aceeași rezervare' : 'Confirmă rezervarea';
        submit.setAttribute('aria-describedby', warning.id);
        const back = document.createElement('button'); back.type = 'button'; back.className = 'workflow-secondary'; back.textContent = 'Înapoi la ore';
        const signin = document.createElement('button'); signin.type = 'button'; signin.id = 'guest-booking-signin'; signin.className = 'workflow-secondary'; signin.textContent = 'Am deja cont';
        actions.append(submit, back, signin); form.append(policy, warning, status, actions); dialog.content.append(summary, intro, form);
        let busy = false;
        const freeze = () => {
            form.querySelectorAll('input').forEach(input => { input.disabled = !!attempt.payload || busy; });
            submit.disabled = busy; back.disabled = busy; dialog.close.disabled = busy;
            signin.hidden = attempt.uncertain; signin.disabled = busy;
        };
        if (attempt.payload) status.textContent = 'Verificăm rezervarea trimisă anterior, cu aceleași date și ore. Nu se creează o dublură.';
        freeze();
        return new Promise((resolve, reject) => {
            const finish = (result, error) => {
                dialog.remove(); guestDialog = null;
                // Contact details survive only an uncertain response, for an idempotent retry.
                if (result || !attempt.payload) guestAttempt = null;
                if (error) reject(error); else resolve(result);
            };
            dialog.onDismiss(() => { if (!busy) finish(null); }); back.onclick = () => { if (!busy) finish(null); };
            signin.onclick = () => {
                if (busy || attempt.uncertain) return;
                finish(null);
                window.dispatchEvent(new Event('spotivity:booking-signin'));
            };
            form.addEventListener('submit', async event => {
                event.preventDefault(); if (busy || !form.reportValidity()) return;
                if (!attempt.payload) {
                    const contact = Object.fromEntries(new FormData(form));
                    const phone = String(contact.phone || '').trim();
                    if (!/^\+?[0-9 ().-]+$/.test(phone) || phone.replace(/\D/g, '').length < 7 || phone.replace(/\D/g, '').length > 15) {
                        status.textContent = errors.invalid_contact; form.elements.phone.focus(); return;
                    }
                    busy = true; freeze(); // A second tap must not start a second request while the keys are made.
                    attempt.share = await shareKeys();
                    attempt.payload = { action: 'create_guest', request_id: crypto.randomUUID(), ...attempt.selection,
                        contact_name: String(contact.contact_name).trim(), email: String(contact.email).trim().toLowerCase(), phone,
                        ...(attempt.share ? { share_hashes: attempt.share.hashes } : {}) };
                }
                const priorUncertain = attempt.uncertain;
                busy = true; status.textContent = 'Se confirmă rezervarea…'; freeze();
                try {
                    const result = withShare(await post(attempt.payload), attempt.share);
                    busy = false; finish(result);
                } catch (error) {
                    busy = false;
                    // PRICE_CHANGED is returned only after ruling out an existing
                    // request UUID. Return to a fresh displayed quote; never retry it silently.
                    if (error.code === 'price_changed') {
                        attempt.payload = null; attempt.uncertain = false;
                        finish(null, error); return;
                    }
                    attempt.uncertain = priorUncertain || error.unknown;
                    if (!attempt.uncertain) attempt.payload = null;
                    const message = attempt.uncertain && error.code === 'guest_unavailable'
                        ? 'Serviciul de email nu este disponibil momentan. Încearcă din nou mai târziu.' : error.message;
                    status.textContent = attempt.uncertain
                        ? `${message} Păstrăm aceleași date pentru verificarea rezervării anterioare, fără a crea o dublură.` : message;
                    submit.textContent = attempt.uncertain ? 'Verifică aceeași rezervare' : 'Confirmă rezervarea'; freeze();
                }
            });
            setTimeout(() => (attempt.payload ? submit : form.elements.contact_name).focus(), 0);
        });
    }
    async function createOwn(selection, user) {
        const normalized = normalizeSelection(selection);
        const { data, error } = await db.auth.getSession();
        if (error || !user?.id || data?.session?.user?.id !== user.id || !data.session.access_token) throw new WorkflowError(errors.unauthorized, 'unauthorized');
        let pending = pendingOwn.get(user.id);
        if (pending && JSON.stringify(pending.selection) !== JSON.stringify(normalized)) {
            throw new WorkflowError('Răspunsul pentru rezervarea anterioară nu este confirmat. Selectează aceleași ore și apasă din nou pentru a o verifica.', 'pending_booking', true);
        }
        if (!pending) {
            const share = await shareKeys();
            pending = { selection: normalized, share, uncertain: false,
                payload: { action: 'create', request_id: crypto.randomUUID(), ...normalized, ...(share ? { share_hashes: share.hashes } : {}) } };
            pendingOwn.set(user.id, pending);
        }
        const priorUncertain = pending.uncertain;
        try {
            const result = withShare(await post(pending.payload, data.session.access_token), pending.share);
            pendingOwn.delete(user.id); return result;
        } catch (error) {
            pending.uncertain = error.code !== 'price_changed' && (priorUncertain || error.unknown);
            if (!pending.uncertain) pendingOwn.delete(user.id);
            throw error;
        }
    }
    async function cancelOwned(bookingId, userId) {
        const { data, error } = await db.auth.getSession();
        if (error || data?.session?.user?.id !== userId || !data.session.access_token) throw new WorkflowError(errors.unauthorized, 'unauthorized');
        return post({ action: 'cancel_owned', booking_id: bookingId }, data.session.access_token);
    }
    async function openCancellation() {
        if (!cancelLink) return;
        const link = cancelLink; cancelLink = null;
        const dialog = mountDialog('modal-anulare-rezervare-email', link.viewOnly ? 'Rezervarea ta' : 'Anulare rezervare');
        const status = statusNode(); const summary = document.createElement('p'); summary.className = 'workflow-summary';
        const warning = attendanceWarning('email-booking-attendance-warning'); warning.hidden = true;
        const actions = document.createElement('div'); actions.className = 'workflow-actions';
        const confirm = document.createElement('button'); confirm.type = 'button'; confirm.id = 'email-booking-cancel-confirm'; confirm.className = 'workflow-danger'; confirm.textContent = 'Confirmă anularea'; confirm.hidden = true;
        confirm.setAttribute('aria-describedby', warning.id);
        const retry = document.createElement('button'); retry.type = 'button'; retry.id = 'email-booking-preview-retry'; retry.className = 'workflow-secondary'; retry.textContent = 'Reîncearcă verificarea'; retry.hidden = true;
        const back = document.createElement('button'); back.type = 'button'; back.className = 'workflow-secondary'; back.textContent = 'Închide';
        actions.append(confirm, retry, back); dialog.content.append(summary, status, warning, actions);
        let busy = false, previewLoading = false;
        const close = () => { if (!busy) { link.token = ''; dialog.remove(); } };
        dialog.onDismiss(close); back.onclick = close;
        if (!UUID.test(link.booking_id || '') || !/^[0-9a-f]{64}$/i.test(link.token || '')) { status.textContent = errors.invalid_token; link.token = ''; return; }
        let preview = null;
        const loadPreview = async () => {
            if (busy || previewLoading || !link.token || !dialog.modal.isConnected) return;
            previewLoading = true; preview = null; retry.disabled = true;
            confirm.hidden = true; warning.hidden = true; status.textContent = 'Se verifică rezervarea…';
            try {
                const result = await post({ action: 'preview_cancel', ...link });
                if (!dialog.modal.isConnected) return;
                preview = result; retry.hidden = true;
                summary.textContent = `${summaryText(preview)} · Total: ${Number(preview.total).toLocaleString('ro-RO')} lei`;
                if (preview.state === 'anulata' || preview.state === 'cancelled') { status.textContent = 'Rezervarea este deja anulată.'; link.token = ''; }
                else if (preview.can_cancel === false || (preview.day && preview.hours?.length && window.bookingEnded?.(preview.day, preview.hours[preview.hours.length - 1]))) {
                    status.textContent = errors.booking_ended; link.token = '';
                } else { status.textContent = link.viewOnly
                    ? 'Rezervarea este confirmată. Dacă dorești anularea, apasă pe „Confirmă anularea”. Orele vor deveni disponibile din nou.'
                    : 'Vrei să anulezi această rezervare? Orele vor deveni disponibile din nou.'; warning.hidden = false; confirm.hidden = false; }
            } catch (error) {
                if (!dialog.modal.isConnected) return;
                const permanent = ['invalid_token', 'invalid_cancellation', 'forbidden', 'invalid_input', 'booking_ended', 'completed_booking'].includes(error.code);
                retry.hidden = !error.retryable || permanent;
                if (retry.hidden) link.token = '';
                status.textContent = error.message;
            } finally { previewLoading = false; retry.disabled = false; }
        };
        retry.onclick = loadPreview;
        confirm.onclick = async () => {
            if (busy || previewLoading || !link.token || !preview) return;
            busy = true; confirm.disabled = true; back.disabled = true; dialog.close.disabled = true; status.textContent = 'Se anulează…';
            try {
                await post({ action: 'cancel', ...link });
                status.textContent = 'Rezervarea a fost anulată pentru orele nefinalizate. Istoricul este păstrat.'; confirm.hidden = true; warning.hidden = true; link.token = '';
                window.dispatchEvent(new Event('spotivity:booking-cancelled'));
            } catch (error) { status.textContent = error.message; }
            finally { busy = false; confirm.disabled = false; back.disabled = false; dialog.close.disabled = false; }
        };
        await loadPreview();
        setTimeout(() => back.focus(), 0);
    }
    window.SpotivityBooking = Object.freeze({
        create(selection, { user, ...display } = {}) { return user?.id ? createOwn(selection, user) : createGuest(selection, display); },
        cancelOwned, normalizeSelection, notificationText, showConfirmation,
        pendingSelection(userId) {
            const pending = userId ? pendingOwn.get(userId) : guestAttempt?.payload && guestAttempt;
            return pending ? { ...pending.selection, hours: [...pending.selection.hours] } : null;
        }
    });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', openCancellation, { once: true });
    else openCancellation();
})();
