/* Clear welcome photos rotate automatically from right to left. The rotation stops on hover,
   on keyboard focus, with prefers-reduced-motion, and with the pause/play button (WCAG 2.2.2).
   The photo can also be slid by hand: finger, mouse drag or a sideways touchpad swipe. */
(() => {
    'use strict';
    function init() {
        const gallery = document.querySelector('[data-welcome-gallery]');
        if (!gallery) return;
        const image = gallery.querySelector('.welcome-cover');
        const front = gallery.querySelector('[data-photo-current]');
        const back = gallery.querySelector('[data-photo-next]');
        const frame = gallery.querySelector('.welcome-photo-frame');
        const backImage = back.querySelector('img');
        const buttons = [...gallery.querySelectorAll('[data-welcome-sport]')];
        const toggle = gallery.querySelector('[data-gallery-toggle]');
        const controls = gallery.querySelector('.welcome-gallery-controls');
        const photos = [
            { sport: 'Fotbal', slug: 'fotbal', file: 'BackgroundFootball.avif' },
            { sport: 'Baschet', slug: 'baschet', file: 'BackgroundBasketball.avif' },
            { sport: 'Tenis', slug: 'tenis', file: 'TenisFINAL.webp' },
            { sport: 'Volei', slug: 'volei', file: 'BackgroundVoleyball.avif' },
            { sport: 'Tenis Picior', slug: 'tenis-de-picior', file: 'BackgroundLavolei.avif' }
        ];
        const labels = {
            ro: { title: 'Fotografiile sporturilor', pause: 'Oprește schimbarea fotografiilor', play: 'Pornește schimbarea fotografiilor' },
            hu: { title: 'Sportfotók', pause: 'Képváltás szüneteltetése', play: 'Képváltás indítása' },
            en: { title: 'Sports photographs', pause: 'Pause photo rotation', play: 'Start photo rotation' }
        };
        const reduced = matchMedia('(prefers-reduced-motion: reduce)');
        // One complete cycle includes both the still photograph and its slide.
        const slideIntervalMs = 2500, transitionDurationMs = 600;
        const decodedImages = new Map();
        let current = 0, desired = 0, generation = 0, pending = 0, timer;
        let previewGeneration = 0, transition = null, outgoingTransition = null;
        let paused = false, hovered = false, keyFocus = false, visible = false, bookingFocused = false;
        let drag = null, dragged = false, wheelSum = 0, wheelLocked = false, wheelTimer;

        function syncCard(card, index) {
            const photo = photos[index];
            const text = window.dict?.[window.lang];
            const sport = text?.[photo.sport.toLowerCase()] || photo.sport;
            const reserve = text?.home_vezi_terenuri || 'Vezi terenurile';
            const link = card.querySelector('.welcome-photo-link');
            card.dataset.galleryIndex = String(index);
            link.dataset.sport = photo.sport;
            const route = window.SpotivityEntityPaths?.sportPath(photo.sport, window.lang) || `ro/sporturi/${photo.slug}/`;
            link.href = new URL(route, window.siteHomeUrl()).href;
            link.setAttribute('aria-label', `${reserve} — ${sport}`);
            link.querySelector('[data-slide-title]').textContent = sport;
            link.querySelector('[data-slide-cta]').textContent = reserve;
        }
        function syncControls() {
            const text = labels[window.lang] || labels.ro;
            controls.setAttribute('aria-label', text.title);
            buttons.forEach((button, index) => {
                const sport = photos[index].sport;
                const label = window.dict?.[window.lang]?.[sport.toLowerCase()] || sport;
                button.setAttribute('aria-label', label);
                button.title = label;
                button.setAttribute('aria-pressed', String(index === current));
            });
            if (toggle) {
                const words = window.dict?.[window.lang] || {};
                const label = paused ? (words.galerie_porneste || text.play) : (words.galerie_pauza || text.pause);
                toggle.hidden = reduced.matches;   // nothing moves then, so there is nothing to pause
                toggle.setAttribute('aria-label', label);
                toggle.title = label;
                toggle.setAttribute('aria-pressed', String(paused));
                toggle.querySelector('path').setAttribute('d', paused ? 'M6 4l7 4-7 4z' : 'M5 4v8M11 4v8');
            }
            syncCard(front, current);
            if (back.dataset.galleryIndex !== undefined) syncCard(back, Number(back.dataset.galleryIndex));
        }
        function canRotate() {
            return visible && !document.hidden && !paused && !hovered && !keyFocus && !bookingFocused && !drag && !reduced.matches
                && !document.body.classList.contains('fara-scroll')
                && !document.body.classList.contains('home-menu-open');
        }
        function schedule() {
            clearTimeout(timer);
            if (canRotate() && !pending) timer = setTimeout(() => void show((current + 1) % photos.length).then(schedule), slideIntervalMs - transitionDurationMs);
        }
        const absolute = source => new URL(window.appAssetUrl(source), window.siteHomeUrl()).href;
        function load(source) {
            if (!decodedImages.has(source)) {
                const promise = (async () => {
                    const candidate = new Image();
                    candidate.decoding = 'async';
                    candidate.src = source;
                    await candidate.decode();
                    return candidate;
                })();
                decodedImages.set(source, promise);
                promise.catch(() => { if (decodedImages.get(source) === promise) decodedImages.delete(source); });
            }
            return decodedImages.get(source);
        }
        async function photoImage(index) {
            const photo = photos[index];
            const fallback = absolute(`assets/imagini/${photo.file}`);
            const selected = window.getSportAppearance?.(photo.sport)?.fundal_url || `assets/imagini/${photo.file}`;
            const preferred = absolute(window.getSportBackgroundSource?.(photo.sport, selected) || selected);
            try { return await load(preferred); }
            catch (error) { if (preferred === fallback) throw error; return load(fallback); }
        }
        function fillCard(card, img, decoded, index) {
            card.style.setProperty('--photo-ratio', String(decoded.naturalWidth / decoded.naturalHeight));
            img.src = decoded.src;
            img.width = decoded.naturalWidth;
            img.height = decoded.naturalHeight;
            img.draggable = false;
            syncCard(card, index);
        }
        function cancelTransition() {
            if (transition) { transition.cancel(); transition = null; }
            if (outgoingTransition) { outgoingTransition.cancel(); outgoingTransition = null; }
            back.hidden = true;
            back.classList.remove('is-entering');
        }
        async function preparePreview() {
            const version = ++previewGeneration;
            try {
                const index = (current + 1) % photos.length;
                const decoded = await photoImage(index);
                if (version !== previewGeneration || pending) return;
                fillCard(back, backImage, decoded, index);
                back.hidden = true;
            } catch { if (version === previewGeneration) back.hidden = true; }
        }
        // direction: 1 brings the photo in from the right (next), -1 from the left (previous).
        async function show(index, manual = false, direction = 1) {
            desired = index;
            const request = ++generation;
            pending = request;
            clearTimeout(timer);
            previewGeneration++;
            cancelTransition();
            const photo = photos[index];
            try {
                let decoded;
                try { decoded = await photoImage(index); } catch { return; }
                if (request !== generation || (!manual && !canRotate())) return;
                let animation;
                if (image.src !== decoded.src && visible && !document.hidden && !reduced.matches && back.animate) {
                    fillCard(back, backImage, decoded, index);
                    back.hidden = false;
                    back.classList.add('is-entering');
                    const distance = (frame.clientWidth + 24) * direction;
                    const timing = { duration: transitionDurationMs, easing: 'cubic-bezier(.22,.61,.36,1)', fill: 'forwards' };
                    outgoingTransition = front.animate([
                        { transform: 'translate3d(0, 0, 0)' },
                        { transform: `translate3d(${-distance}px, 0, 0)` }
                    ], timing);
                    animation = transition = back.animate([
                        { transform: `translate3d(${distance}px, 0, 0)` },
                        { transform: 'translate3d(0, 0, 0)' }
                    ], timing);
                    try { await animation.finished; } catch { return; }
                    if (request !== generation) return;
                }
                fillCard(front, image, decoded, index);
                image.dataset.gallerySport = photo.sport;
                current = index;
                syncControls();
                cancelTransition();
            } finally {
                if (pending === request) {
                    pending = 0;
                    if (visible) void preparePreview();
                }
            }
        }
        // Sliding by hand. Vertical scrolling stays with the browser (touch-action: pan-y).
        const step = direction => (current + direction + photos.length) % photos.length;
        const shift = (card, x) => { card.style.transform = x === null ? '' : `translate3d(${x}px, 0, 0)`; };
        function place() {
            const distance = frame.clientWidth + 24;
            shift(front, drag.dx);
            if (drag.ready !== drag.direction) return;
            back.hidden = false;
            back.classList.add('is-entering');
            shift(back, drag.dx + drag.direction * distance);
        }
        async function aim(direction) {
            const own = drag, index = step(direction);
            own.direction = direction; own.ready = 0; back.hidden = true;
            try {
                const decoded = await photoImage(index);
                if (drag !== own || own.direction !== direction) return;
                fillCard(back, backImage, decoded, index);
                own.ready = direction;
                place();
            } catch { /* the neighbour could not load: only the current photo follows the hand */ }
        }
        async function release(cancelled, time) {
            const { dx, direction, ready, moving } = drag;
            const speed = time - drag.at > 100 ? 0 : drag.speed;   // a hand that stopped is not a flick
            drag = null;
            frame.classList.remove('is-dragging');
            if (!moving) { schedule(); return; }
            // A long enough pull or a quick flick changes the photo; anything else springs back.
            const far = Math.abs(dx) > Math.min(70, frame.clientWidth * .2);
            const flick = Math.abs(dx) > 30 && speed * dx > 0 && Math.abs(speed) > .35;
            const commit = !cancelled && (far || flick) && Math.sign(dx) === -direction;
            const distance = frame.clientWidth + 24, request = ++generation;
            const target = commit ? -direction * distance : 0;
            shift(front, null); shift(back, null);
            if (reduced.matches || !front.animate || ready !== direction) {
                back.hidden = true; back.classList.remove('is-entering');
                if (commit) await show(step(direction), true, direction); else void preparePreview();
                schedule(); return;
            }
            pending = request;
            const timing = { duration: 280, easing: 'cubic-bezier(.22,.61,.36,1)', fill: 'forwards' };
            const move = (card, from, to) => card.animate(
                [{ transform: `translate3d(${from}px, 0, 0)` }, { transform: `translate3d(${to}px, 0, 0)` }], timing);
            outgoingTransition = move(front, dx, target);
            transition = move(back, dx + direction * distance, target + direction * distance);
            try { await transition.finished; } catch { return; }
            if (request !== generation) return;
            if (commit) {
                current = desired = Number(back.dataset.galleryIndex);
                fillCard(front, image, backImage, current);
                image.dataset.gallerySport = photos[current].sport;
                syncControls();
            }
            cancelTransition();
            pending = 0;
            void preparePreview(); schedule();
        }
        frame.style.touchAction = 'pan-y pinch-zoom';
        frame.style.userSelect = 'none';
        frame.addEventListener('dragstart', event => event.preventDefault());
        frame.addEventListener('pointerdown', event => {
            if (!event.isPrimary || event.button !== 0) return;
            dragged = false;
            drag = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, direction: 0, ready: 0, speed: 0, at: event.timeStamp, moving: false };
            clearTimeout(timer);
        });
        frame.addEventListener('pointermove', event => {
            if (!drag || event.pointerId !== drag.id) return;
            const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
            if (!drag.moving) {
                if (Math.abs(dx) < 8 || Math.abs(dx) <= Math.abs(dy)) return;
                drag.moving = dragged = true;
                generation++; previewGeneration++; pending = 0; desired = current;
                cancelTransition();
                frame.classList.add('is-dragging');
                try { frame.setPointerCapture(event.pointerId); } catch { /* the pointer is already gone */ }
            }
            drag.speed = (dx - drag.dx) / Math.max(1, event.timeStamp - drag.at);
            drag.at = event.timeStamp;
            drag.dx = dx;
            const direction = dx < 0 ? 1 : -1;
            if (direction !== drag.direction) void aim(direction);
            place();
        });
        const ended = cancelled => event => { if (drag && event.pointerId === drag.id) void release(cancelled, event.timeStamp); };
        frame.addEventListener('pointerup', ended(false));
        frame.addEventListener('pointercancel', ended(true));
        window.addEventListener('pointerup', ended(false));
        window.addEventListener('pointercancel', ended(true));
        // A slide must not also open the sport page.
        frame.addEventListener('click', event => {
            if (!dragged) return;
            dragged = false;
            if (event.detail === 0) return;   // keyboard activation
            event.preventDefault(); event.stopPropagation();
        }, true);
        // Touchpad: one sideways swipe is one photo, however long its inertia lasts.
        frame.addEventListener('wheel', event => {
            if (event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
            event.preventDefault();       // keep the browser from going back/forward in history
            clearTimeout(wheelTimer);
            wheelTimer = setTimeout(() => { wheelLocked = false; wheelSum = 0; }, 220);
            if (wheelLocked) return;
            wheelSum += event.deltaX * (event.deltaMode === 1 ? 16 : 1);
            if (Math.abs(wheelSum) < 40) return;
            wheelLocked = true;
            const direction = Math.sign(wheelSum);
            void show(step(direction), true, direction).then(schedule);
        }, { passive: false });
        for (const card of [front, back]) {
            const link = card.querySelector('.welcome-photo-link');
            // The incoming copy is pointer-operable, but never receives keyboard
            // focus while it is moving or duplicates the committed slide for AT.
            if (card === back) link.addEventListener('mousedown', event => {
                if (event.button === 0) event.preventDefault();
            });
            link.addEventListener('click', event => {
                if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                const index = Number(card.dataset.galleryIndex);
                const photo = photos[index];
                const primary = photo && [...document.querySelectorAll('button.card-sport[data-sport]')]
                    .find(button => button.dataset.sport === photo.sport);
                // Keep the real category URL usable before the booking module
                // mounts, with JavaScript disabled, and for modified clicks.
                if (!primary || typeof window.openSpotivityCourtList !== 'function') return;
                event.preventDefault();
                bookingFocused = event.detail === 0 && link.matches(':focus-visible');
                generation++; previewGeneration++; pending = 0;
                clearTimeout(timer);
                fillCard(front, image, card.querySelector('img'), index);
                current = desired = index;
                image.dataset.gallerySport = photo.sport;
                cancelTransition(); syncControls();
                front.querySelector('.welcome-photo-link').focus({ preventScroll: true });
                primary.click();
                schedule();
            });
        }
        // Keyboard focus anywhere in the gallery (dots, pause button, photo link) holds the photo.
        gallery.addEventListener('focusin', event => { if (event.target.matches(':focus-visible')) { keyFocus = true; schedule(); } });
        gallery.addEventListener('focusout', () => {
            queueMicrotask(() => { keyFocus = gallery.contains(document.activeElement) && document.activeElement.matches(':focus-visible'); schedule(); });
        });
        gallery.addEventListener('focusin', event => {
            const link = event.target.closest('.welcome-photo-link');
            if (!link || !front.contains(link) || !link.matches(':focus-visible')) return;
            bookingFocused = true;
            generation++; previewGeneration++; pending = 0; desired = current;
            cancelTransition(); schedule();
        });
        gallery.addEventListener('focusout', () => {
            bookingFocused = front.contains(document.activeElement) && document.activeElement.matches('.welcome-photo-link:focus-visible');
            schedule();
        });
        buttons.forEach((button, index) => button.addEventListener('click', () => {
            clearTimeout(timer);
            void show(index, true).then(schedule);
        }));
        if (toggle) toggle.addEventListener('click', () => {
            paused = !paused;
            if (paused) {
                generation++; previewGeneration++; pending = 0; desired = current;
                cancelTransition();
                if (visible) void preparePreview();
            }
            syncControls(); schedule();
        });
        // Hover (mouse only) holds the current photo; touch taps do not count as hover.
        gallery.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') { hovered = true; schedule(); } });
        gallery.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') { hovered = false; schedule(); } });
        document.addEventListener('visibilitychange', schedule);
        window.addEventListener('spotivity:language', syncControls);
        window.addEventListener('spotivity:sport-appearance', () => { if (visible) void show(desired, true).then(schedule); });
        const motionChanged = () => {
            if (reduced.matches && outgoingTransition) outgoingTransition.finish();
            if (reduced.matches && transition) transition.finish();
            syncControls(); schedule();
        };
        if (reduced.addEventListener) reduced.addEventListener('change', motionChanged);
        else reduced.addListener(motionChanged);
        new MutationObserver(schedule).observe(document.body, { attributes: true, attributeFilter: ['class'] });
        if (window.IntersectionObserver) {
            new IntersectionObserver(entries => {
                // Several entries can arrive together (fast scroll out and back): the last one is current.
                visible = entries[entries.length - 1].isIntersecting;
                if (visible) void show(desired, true).then(schedule);
                else schedule();
            }, { threshold: .2 }).observe(gallery);
        } else { visible = true; void show(0, true).then(schedule); }
        syncControls();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
    else init();
})();
