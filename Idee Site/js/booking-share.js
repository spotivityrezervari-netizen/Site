// Shared booking page (rezervare/?cod=...). Reads one booking through the public
// get_booking_share RPC (migration 057). The token is a 256-bit random value; the
// database returns only the court, time, price and, if the booker chose so, their
// name and phone. Every value is written as text; links pass the shared URL helper.
(() => {
    'use strict';
    const $ = id => document.getElementById(id);
    const TOKEN = /^[0-9a-f]{64}$/;
    const token = new URL(window.location.href).searchParams.get('cod') || '';
    const home = () => (typeof window.siteHomeUrl === 'function' ? window.siteHomeUrl() : new URL('../', window.location.href).href);

    // People open this page from WhatsApp or SMS, so there is no page behind it.
    // "Back" goes to the Spotivity homepage instead of leaving the site.
    function keepBackOnSite() {
        if (history.state?.spotivityShare) return; // reload: the home entry is already behind it
        const here = window.location.href;
        try {
            history.replaceState({ spotivityShareHome: true }, '', home());
            history.pushState({ spotivityShare: true }, '', here);
        } catch (_) { /* Older browsers keep their normal back button. */ }
    }
    window.addEventListener('popstate', event => {
        if (!event.state?.spotivityShare) window.location.replace(home());
    });

    function status(text) { $('share-status').textContent = text; $('share-status').hidden = !text; }
    function failure(text, retry = false) {
        $('share-rezervare').hidden = true;
        status(text);
        $('share-eroare-actiuni').hidden = false;
        $('share-reincearca').hidden = !retry;
    }

    const lei = value => `${Number(value).toLocaleString('ro-RO', { maximumFractionDigits: 2 })} lei`;
    function longDay(day) {
        const date = new Date(`${day}T12:00:00Z`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(date.getTime())) return day;
        const text = date.toLocaleDateString('ro-RO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
        return text.charAt(0).toUpperCase() + text.slice(1);
    }
    function interval(hours) {
        const valid = (hours || []).filter(hour => /^\d{2}:00$/.test(hour)).sort();
        if (!valid.length) return '';
        const end = `${String(Number(valid[valid.length - 1].slice(0, 2)) + 1).padStart(2, '0')}:00`;
        return `${valid[0]}–${end} (${valid.length === 1 ? 'o oră' : `${valid.length} ore`})`;
    }
    // wa.me needs the number in international form, without "+" or spaces.
    function whatsappNumber(phone) {
        let digits = String(phone || '').replace(/\D/g, '');
        if (/^0\d{9}$/.test(digits)) digits = `4${digits}`; // Romanian 07xx xxx xxx
        else if (digits.startsWith('00')) digits = digits.slice(2);
        return /^[1-9]\d{7,14}$/.test(digits) ? digits : '';
    }
    function appLink(kind, id) {
        if (!/^[0-9a-f-]{1,36}$/i.test(String(id || ''))) return '';
        const url = new URL(home()); url.searchParams.set(kind, String(id));
        return url.href;
    }

    async function background(sport) {
        try {
            await Promise.race([window.spotivitySportAppearanceReady, new Promise(resolve => setTimeout(resolve, 3000))]);
            const appearance = window.getSportAppearance?.(sport);
            const source = window.appAssetUrl?.(window.getSportBackgroundSource?.(sport, appearance?.fundal_url) || appearance?.fundal_url);
            if (!source) return;
            $('share-fundal').style.backgroundImage = `url(${JSON.stringify(new URL(source, home()).href)})`;
            $('share-fundal').classList.add('share-fundal-gata');
        } catch (_) { /* The page stays readable on its plain background. */ }
    }

    function render(share) {
        if (share.status === 'expirata') {
            failure('Linkul a expirat: rezervarea a avut loc acum mai mult de 30 de zile.');
            return;
        }
        const hours = interval(share.hours);
        $('share-teren').textContent = share.court_name || 'Teren';
        $('share-sport').textContent = [share.sport, share.city].filter(Boolean).join(' · ');
        if (share.base_name) {
            const base = $('share-baza'); base.hidden = false; base.textContent = '';
            const link = appLink('baza', share.base_id);
            if (link) {
                const anchor = document.createElement('a'); anchor.href = link; anchor.textContent = share.base_name;
                base.append('la ', anchor);
            } else base.textContent = `la ${share.base_name}`;
        }
        $('share-data').textContent = longDay(share.day);
        $('share-ora').textContent = hours;
        const state = $('share-stare');
        state.hidden = share.status === 'activa';
        state.textContent = share.status === 'anulata' ? 'Rezervarea a fost anulată.'
            : share.status === 'incheiata' ? 'Rezervarea s-a încheiat.' : '';
        state.dataset.stare = share.status || '';
        const hasPrice = typeof share.total === 'number' || (typeof share.total === 'string' && share.total !== '');
        $('share-pret-rand').hidden = !hasPrice;
        if (hasPrice) {
            const note = document.createElement('span'); note.className = 'share-nota'; note.textContent = 'Se plătește la teren';
            $('share-pret').replaceChildren(`${lei(share.total)}${share.with_ball ? ', cu minge' : ''}`, note);
        }

        const location = window.safeUrl?.(share.location) || '';
        $('share-locatie-rand').hidden = !location;
        if (location) $('share-locatie').href = location;

        const photo = window.safeUrl?.(share.photo) || '';
        if (photo) {
            const image = $('share-poza');
            image.src = window.spotivityPhotoUrl?.(photo, 960) || photo;
            image.alt = `Terenul ${share.court_name || ''}`.trim();
            image.hidden = false;
            image.addEventListener('error', () => { image.hidden = true; }, { once: true });
        }

        const contact = $('share-contact');
        contact.hidden = !(share.contact_name || share.contact_phone);
        if (!contact.hidden) {
            $('share-contact-nume').textContent = share.contact_name || '';
            const phone = String(share.contact_phone || '').trim();
            const dial = phone.replace(/[^\d+]/g, '');
            const call = $('share-suna');
            call.hidden = !/^\+?\d{7,15}$/.test(dial);
            if (!call.hidden) { call.href = `tel:${dial}`; call.textContent = `Sună: ${phone}`; }
            const wa = whatsappNumber(phone);
            $('share-whatsapp').hidden = !wa;
            if (wa) $('share-whatsapp').href = `https://wa.me/${wa}`;
        }

        const court = appLink('teren', share.court_id);
        $('share-vezi-teren').hidden = !court;
        if (court) $('share-vezi-teren').href = court;
        for (const link of [$('share-acasa'), $('share-spre-site'), ...document.querySelectorAll('#share-eroare-actiuni a')]) link.href = home();

        const day = /^\d{4}-\d{2}-\d{2}$/.test(share.day || '') ? `${share.day.slice(8, 10)}.${share.day.slice(5, 7)}` : '';
        document.title = `${share.court_name || 'Rezervare'}${day ? ` · ${day}` : ''}${hours ? `, ${hours.split(' ')[0]}` : ''} | Spotivity`;
        status('');
        $('share-eroare-actiuni').hidden = true;
        $('share-rezervare').hidden = false;
        void background(share.sport);
    }

    async function load() {
        if (!TOKEN.test(token)) { failure('Linkul nu este valid. Cere-i persoanei care l-a trimis să-l trimită din nou.'); return; }
        status('Se încarcă rezervarea…');
        $('share-eroare-actiuni').hidden = true;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10000);
        try {
            const response = await fetch(`${supabaseUrl}/rest/v1/rpc/get_booking_share`, {
                method: 'POST', signal: controller.signal, referrerPolicy: 'no-referrer', cache: 'no-store',
                headers: { 'Content-Type': 'application/json', apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}` },
                body: JSON.stringify({ p_token: token })
            });
            if (!response.ok) throw new Error(String(response.status));
            const share = await response.json();
            if (!share || typeof share !== 'object' || typeof share.status !== 'string') {
                failure('Linkul nu este valid sau rezervarea nu mai există.');
                return;
            }
            render(share);
        } catch (_) {
            failure('Nu am putut încărca rezervarea. Verifică internetul și încearcă din nou.', true);
        } finally { clearTimeout(timer); }
    }

    function start() {
        keepBackOnSite();
        $('share-reincearca').addEventListener('click', () => { void load(); });
        void load();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
})();
