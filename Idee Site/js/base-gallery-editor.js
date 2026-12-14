/* Sports-base gallery (058): up to 8 extra public photos, each one uploaded or removed on its own. */
(() => {
    'use strict';
    const bucket = 'poze_baze_sportive';
    const LIMIT = 8;
    const MAX_BYTES = 5 * 1024 * 1024;
    const types = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif', 'image/gif': 'gif' };
    const pathPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|jpeg|png|webp|avif|gif)$/;

    // The facility keys accepted by migration 058, with their Romanian names.
    window.SPOTIVITY_BASE_FACILITIES = Object.freeze([
        ['vestiare', 'Vestiare'], ['dusuri', 'Dușuri'], ['toalete', 'Toalete'], ['parcare', 'Parcare'],
        ['nocturna', 'Nocturnă'], ['acoperit', 'Teren acoperit'], ['echipament', 'Închiriere echipament'],
        ['bar', 'Bar / cafenea'], ['wifi', 'Wi-Fi'], ['tribuna', 'Tribună'],
        ['accesibil', 'Acces pentru persoane cu dizabilități'], ['card', 'Plată cu cardul']
    ]);

    window.createSportsBaseGalleryEditor = function({ getContext, isBusy, onStateChange, onSaved }) {
        const byId = id => document.getElementById(id);
        let operation = null;

        const available = current => Array.isArray(current.base?.galerie);
        const gallery = current => (available(current) ? current.base.galerie : []).filter(path => pathPattern.test(path) && path.split('/')[0] === current.baseId);

        function status(message, error = false) {
            const node = byId('admin-baza-gallery-status');
            if (!node) return;
            node.textContent = message;
            node.classList.toggle('is-error', error);
        }

        function url(path) {
            const publicUrl = db.storage.from(bucket).getPublicUrl(path)?.data?.publicUrl;
            const safe = window.safeUrl(publicUrl);
            try { return safe && new URL(safe).origin === new URL(supabaseUrl).origin ? safe : ''; }
            catch (_) { return ''; }
        }

        function render() {
            const section = byId('admin-baza-gallery-section');
            if (!section) return;
            const current = getContext();
            section.hidden = !current.baseId || !available(current);
            const items = gallery(current);
            const list = byId('baza-galerie-list');
            list.replaceChildren(...items.map((path, index) => {
                const item = document.createElement('li');
                const image = document.createElement('img');
                image.src = url(path); image.alt = `Fotografia ${index + 1} din galerie`; image.loading = 'lazy';
                const remove = document.createElement('button');
                remove.type = 'button'; remove.className = 'btn-cont'; remove.dataset.galleryRemove = path;
                remove.textContent = 'Elimină';
                remove.setAttribute('aria-label', `Elimină fotografia ${index + 1} din galerie`);
                item.append(image, remove);
                return item;
            }));
            byId('baza-galerie-empty').hidden = items.length > 0;
            byId('baza-galerie-count').textContent = `${items.length} din ${LIMIT} fotografii`;
            renderControls();
        }

        function renderControls() {
            const input = byId('baza-galerie-file');
            if (!input) return;
            const current = getContext();
            const busy = isBusy();
            const full = gallery(current).length >= LIMIT;
            input.disabled = busy || !current.allowed || full;
            byId('btn-baza-galerie-add').disabled = busy || !current.allowed || full || !input.files?.length;
            byId('btn-baza-galerie-add').textContent = operation ? 'Se încarcă…' : 'Adaugă în galerie';
            for (const button of byId('baza-galerie-list').querySelectorAll('[data-gallery-remove]')) button.disabled = busy || !current.allowed;
        }

        const same = context => {
            const now = getContext();
            return operation === context && now.generation === context.generation && now.editor === context.editor
                && now.baseId === context.baseId && now.userId === context.userId && now.open;
        };
        const check = context => { if (!same(context)) throw new Error('Operația a fost oprită pentru că baza sau contul s-au schimbat.'); };

        async function session(context) {
            const { data, error } = await db.auth.getSession();
            check(context);
            if (error || data?.session?.user?.id !== context.userId) throw new Error('Sesiunea a expirat. Conectează-te din nou.');
        }

        async function saveList(context, next) {
            const result = await db.from('baze_sportive').update({ galerie: next }).eq('id', context.baseId).select('*');
            check(context);
            if (result.error || !Array.isArray(result.data) || result.data.length !== 1 || result.data[0].id !== context.baseId
                || JSON.stringify(result.data[0].galerie) !== JSON.stringify(next)) {
                throw new Error('Galeria nu a putut fi salvată. Reîncarcă baza și verifică permisiunile.');
            }
            onSaved({ id: context.baseId, galerie: result.data[0].galerie });
            return result.data[0];
        }

        // Deletes an object only when no field of the base still uses it.
        async function cleanup(path, baseId) {
            try {
                const fresh = await db.from('baze_sportive').select('*').eq('id', baseId).maybeSingle();
                if (fresh.error || fresh.data?.id !== baseId) return false;
                if (fresh.data.poza === path || fresh.data.poza_profil === path || (fresh.data.galerie || []).includes(path)) return true;
                const { error } = await db.storage.from(bucket).remove([path]);
                return !error;
            } catch (_) { return false; }
        }

        async function run(work) {
            const current = getContext();
            if (isBusy() || !current.allowed || !available(current)) return;
            const context = { ...current };
            operation = context;
            onStateChange();
            try { await work(context); }
            catch (error) { if (getContext().baseId === context.baseId) status(error.message || 'Galeria nu a putut fi salvată.', true); }
            finally {
                if (operation === context) operation = null;
                onStateChange();
                render();
            }
        }

        function add() {
            const input = byId('baza-galerie-file');
            const files = Array.from(input.files || []);
            return run(async context => {
                const before = gallery(context);
                if (!files.length) return;
                if (before.length + files.length > LIMIT) throw new Error(`Galeria poate avea cel mult ${LIMIT} fotografii. Mai poți adăuga ${LIMIT - before.length}.`);
                if (files.some(file => !types[file.type] || file.size > MAX_BYTES)) throw new Error('Alege fotografii JPG, PNG, WebP, AVIF sau GIF, de cel mult 5 MB fiecare.');
                status(files.length === 1 ? 'Se încarcă fotografia…' : `Se încarcă ${files.length} fotografii…`);
                await session(context);
                const uploaded = [];
                try {
                    for (const file of files) {
                        const upload = await (window.spotivityShrinkImage?.(file) || file);
                        check(context);
                        const path = `${context.baseId}/${crypto.randomUUID()}.${types[upload.type] || types[file.type]}`;
                        const { data, error } = await db.storage.from(bucket).upload(path, upload, { contentType: upload.type, upsert: false, cacheControl: '3600' });
                        check(context);
                        if (error || data?.path !== path) throw new Error('O fotografie nu a putut fi încărcată. Verifică permisiunile și încearcă din nou.');
                        uploaded.push(path);
                    }
                    await saveList(context, [...before, ...uploaded]);
                } catch (error) {
                    for (const path of uploaded) await cleanup(path, context.baseId);
                    throw error;
                }
                input.value = '';
                status(uploaded.length === 1 ? 'Fotografia a fost adăugată în galerie.' : `${uploaded.length} fotografii au fost adăugate în galerie.`);
            });
        }

        function remove(path) {
            return run(async context => {
                const before = gallery(context);
                if (!before.includes(path)) return;
                status('Se elimină fotografia…');
                await session(context);
                await saveList(context, before.filter(item => item !== path));
                const cleaned = await cleanup(path, context.baseId);
                status(cleaned ? 'Fotografia a fost eliminată din galerie.' : 'Fotografia nu mai apare pe site, dar fișierul nu a putut fi șters. Încearcă din nou mai târziu.', !cleaned);
            });
        }

        function mount() {
            byId('baza-galerie-file')?.addEventListener('change', () => { status(''); renderControls(); });
            byId('btn-baza-galerie-add')?.addEventListener('click', add);
            byId('baza-galerie-list')?.addEventListener('click', event => {
                const button = event.target.closest('[data-gallery-remove]');
                if (button) remove(button.dataset.galleryRemove);
            });
        }

        return {
            mount, render, renderControls, status,
            isSaving: () => operation !== null,
            cancel() { operation = null; const input = byId('baza-galerie-file'); if (input) input.value = ''; status(''); }
        };
    };
})();
