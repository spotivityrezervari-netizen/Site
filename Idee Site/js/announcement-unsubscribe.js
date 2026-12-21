// Unsubscribe page (dezabonare/?t=...): migration 061. The token is the account id plus a signature
// made with a secret that stays in the database, so the page needs no sign-in. Opening the page changes
// nothing (mail scanners open links on their own); the button does, and the same button undoes it.
(() => {
    'use strict';
    const $ = id => document.getElementById(id);
    const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[0-9a-f]{32}$/;
    const token = new URL(window.location.href).searchParams.get('t') || '';
    const TEXT = {
        subscribed: ['Dezabonare de la anunțuri', 'Nu vei mai primi emailurile cu noutăți de la Spotivity. Emailurile despre rezervările tale (confirmări, anulări, lista de așteptare) vin în continuare.', 'Dezabonează-mă'],
        unsubscribed: ['Te-ai dezabonat', 'Nu mai primești anunțuri de la Spotivity. Emailurile despre rezervările tale vin în continuare.', 'Abonează-mă din nou'],
        resubscribed: ['Te-ai abonat din nou', 'Primești din nou anunțurile Spotivity pe email.', 'Dezabonează-mă'],
    };
    let subscribed = true;
    let busy = false;

    function show(state) {
        const [title, text, action] = TEXT[state];
        $('dezabonare-titlu').textContent = title;
        $('dezabonare-text').textContent = text;
        $('dezabonare-buton').textContent = action;
        document.title = `${title} | Spotivity`;
    }
    function status(text) { $('dezabonare-status').textContent = text; $('dezabonare-status').hidden = !text; }

    async function change() {
        if (busy) return;
        busy = true;
        const button = $('dezabonare-buton');
        button.disabled = true;
        status(subscribed ? 'Se face dezabonarea…' : 'Se face abonarea…');
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10000);
        try {
            const response = await fetch(`${supabaseUrl}/rest/v1/rpc/announcement_unsubscribe`, {
                method: 'POST', signal: controller.signal, referrerPolicy: 'no-referrer', cache: 'no-store',
                headers: { 'Content-Type': 'application/json', apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` },
                body: JSON.stringify({ p_token: token, p_subscribed: !subscribed })
            });
            if (response.status === 400) { invalid(); return; }
            if (!response.ok) throw new Error(String(response.status));
            const result = await response.json();
            subscribed = result?.subscribed === true;
            show(subscribed ? 'resubscribed' : 'unsubscribed');
            status('');
            button.disabled = false;
        } catch (_) {
            status('Nu am putut salva alegerea. Verifică internetul și încearcă din nou.');
            button.disabled = false;
        } finally {
            clearTimeout(timer);
            busy = false;
        }
    }

    function invalid() {
        $('dezabonare-titlu').textContent = 'Linkul nu este valid';
        $('dezabonare-text').textContent = 'Deschide din nou linkul „Dezabonează-te” din emailul primit sau scrie-ne la suport@spotivity.ro și te dezabonăm noi.';
        $('dezabonare-buton').hidden = true;
        status('');
    }

    function start() {
        if (!TOKEN.test(token)) { invalid(); return; }
        $('dezabonare-buton').addEventListener('click', () => { void change(); });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
})();
