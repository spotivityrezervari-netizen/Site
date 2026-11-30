/* admin-allocations.js — superadmin "Administratori" panel.
 * Invites administrators (Edge function `admin-invitations`: the token goes
 * only to the invited mailbox), lists invitations and administrators, revokes
 * access, resets two-step verification and shows the audit log.
 * Every action is authorized again by Postgres (superadmin + aal2 session). */
(() => {
    'use strict';
    const modules = window.SpotivityModules = window.SpotivityModules || {};
    const STATUS = { pending: 'în așteptare', accepted: 'acceptată', revoked: 'anulată', expired: 'expirată' };
    const ACTIONS = {
        admin_added: 'Administrator adăugat', admin_updated: 'Administrator modificat', admin_removed: 'Acces revocat',
        invitation_created: 'Invitație trimisă', invitation_revoked: 'Invitație anulată', invitation_accepted: 'Invitație acceptată', mfa_reset: 'Verificare în doi pași resetată'
    };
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
    const when = value => {
        const date = new Date(value);
        return value && Number.isFinite(date.getTime()) ? date.toLocaleString('ro-RO', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Bucharest' }) : '—';
    };

    modules.adminAllocations = function(context) {
        const { db, state } = context;
        const byId = id => document.getElementById(id);
        let pending = null;
        let listGeneration = 0;

        const status = (text, error = false) => {
            const node = byId('admin-invite-status');
            if (!node) return;
            node.textContent = text;
            node.classList.toggle('admin-invite-error', !!error);
        };
        const hideLink = () => {
            const box = byId('admin-invite-link');
            if (box) { box.hidden = true; byId('admin-invite-link-value').value = ''; }
        };

        window.addEventListener('spotivity:admin-clear', () => {
            pending = null; listGeneration++;
            const button = byId('creeaza-supervisor-btn');
            if (button) { button.textContent = 'Trimite invitația'; button.disabled = false; }
            status(''); hideLink();
            for (const id of ['admin-invite-list', 'admin-list', 'admin-audit-list']) byId(id)?.replaceChildren();
        });

        // Court checkboxes carry the court ID: renaming a court keeps the invitation valid.
        window.actualizeazaBifeTerenuri = async function() {
            const authRequest = state.authGeneration;
            const container = byId('container-checkbox-terenuri');
            if (!container) return;
            const { data } = await window.spotivityReadAllRows(() => db.from('terenuri').select('id, nume, sport').order('nume'));
            if (authRequest !== state.authGeneration) return;
            const checked = new Set(Array.from(container.querySelectorAll('input:checked'), node => node.value));
            container.replaceChildren(...(data || []).map(court => {
                const input = el('input', { type: 'checkbox', class: 'check-teren-alocat', value: String(court.id) });
                input.checked = checked.has(String(court.id));
                return el('label', { class: 'admin-invite-court' }, [input, el('span', { text: `${court.nume} (${court.sport || '—'})` })]);
            }));
        };

        async function rpc(name, args) {
            const { data, error } = await db.rpc(name, args);
            if (error) {
                if (/mfa_required/.test(error.message || '')) {
                    const err = new Error('mfa'); err.mfa = true; throw err;
                }
                throw error;
            }
            return data;
        }
        function mfaNotice(target) {
            const button = el('button', { type: 'button', class: 'btn-cont', text: 'Confirmă codul de verificare' });
            button.addEventListener('click', () => window.spotivityAdminMfa?.open());
            target.replaceChildren(el('p', { class: 'admin-invite-empty', text: 'Pentru a gestiona administratorii, confirmă verificarea în doi pași.' }), button);
        }
        function confirmButton(label, confirmLabel, handler) {
            const button = el('button', { type: 'button', class: 'btn-cont admin-invite-action', text: label });
            let armed = false, timer = 0;
            button.addEventListener('click', async () => {
                if (button.disabled) return;
                if (!armed) {
                    armed = true; button.textContent = confirmLabel; button.classList.add('admin-invite-danger');
                    timer = setTimeout(() => { armed = false; button.textContent = label; button.classList.remove('admin-invite-danger'); }, 5000);
                    return;
                }
                clearTimeout(timer); button.disabled = true;
                try { await handler(); } finally { if (button.isConnected) { button.disabled = false; armed = false; button.textContent = label; button.classList.remove('admin-invite-danger'); } }
            });
            return button;
        }

        async function loadLists() {
            if (!state.account?.is_super) return;
            const generation = ++listGeneration;
            const authGeneration = state.authGeneration;
            const current = () => generation === listGeneration && authGeneration === state.authGeneration;
            const invitesNode = byId('admin-invite-list'), adminsNode = byId('admin-list'), auditNode = byId('admin-audit-list');
            if (!invitesNode || !adminsNode) return;
            invitesNode.replaceChildren(el('p', { class: 'admin-invite-empty', text: 'Se încarcă…' }));
            try {
                const [invitations, admins, audit] = await Promise.all([
                    rpc('admin_list_invitations'), rpc('admin_list_admins'), rpc('admin_list_audit', { p_limit: 40 })]);
                if (!current()) return;
                renderInvitations(invitesNode, Array.isArray(invitations) ? invitations : []);
                renderAdmins(adminsNode, Array.isArray(admins) ? admins : []);
                renderAudit(auditNode, Array.isArray(audit) ? audit : []);
            } catch (error) {
                if (!current()) return;
                if (error?.mfa) { mfaNotice(invitesNode); adminsNode.replaceChildren(); auditNode?.replaceChildren(); return; }
                invitesNode.replaceChildren(el('p', { class: 'admin-invite-empty', text: 'Listele nu pot fi încărcate momentan.' }));
            }
        }

        function renderInvitations(node, items) {
            if (!items.length) { node.replaceChildren(el('p', { class: 'admin-invite-empty', text: 'Nicio invitație în ultimele 60 de zile.' })); return; }
            node.replaceChildren(...items.map(item => {
                const row = el('div', { class: `admin-invite-row admin-invite-${item.status}` }, [
                    el('div', { class: 'admin-invite-main' }, [
                        el('strong', { text: `${item.name} · ${item.email}` }),
                        el('span', { text: (item.courts || []).join(', ') || '—' }),
                        el('span', { class: 'admin-invite-meta', text: `${STATUS[item.status] || item.status} · trimisă ${when(item.created_at)}${item.status === 'pending' ? ` · expiră ${when(item.expires_at)}` : ''}` })])]);
                if (item.status === 'pending') row.append(confirmButton('Anulează', 'Confirmă anularea', async () => {
                    try { await rpc('admin_revoke_invitation', { p_id: item.id }); status(`Invitația pentru ${item.email} a fost anulată.`); }
                    catch { status('Invitația nu a putut fi anulată.', true); }
                    await loadLists();
                }));
                return row;
            }));
        }

        function renderAdmins(node, items) {
            node.replaceChildren(...items.map(item => {
                const row = el('div', { class: 'admin-invite-row' }, [
                    el('div', { class: 'admin-invite-main' }, [
                        el('strong', { text: `${item.name || '—'} · ${item.email}${item.is_me ? ' (tu)' : ''}` }),
                        el('span', { text: item.is_super ? 'Superadmin · toate terenurile' : (item.courts || []).join(', ') || 'Fără terenuri' }),
                        el('span', { class: `admin-invite-meta ${item.mfa_enrolled ? 'admin-mfa-on' : 'admin-mfa-off'}`,
                            text: `${item.mfa_enrolled ? 'Verificare în doi pași activă' : 'Verificare în doi pași NEACTIVATĂ'} · ultima conectare ${when(item.last_sign_in_at)}` })])]);
                if (!item.is_super && !item.is_me) {
                    const tools = el('div', { class: 'admin-invite-tools' });
                    if (item.mfa_enrolled) tools.append(confirmButton('Resetează verificarea', 'Confirmă resetarea', async () => {
                        try { await rpc('admin_reset_mfa', { p_user_id: item.user_id, p_confirm_email: item.email }); status(`${item.email} va configura din nou verificarea în doi pași la următoarea intrare.`); }
                        catch { status('Verificarea nu a putut fi resetată.', true); }
                        await loadLists();
                    }));
                    tools.append(confirmButton('Revocă accesul', 'Confirmă revocarea', async () => {
                        try { await rpc('admin_revoke_admin', { p_user_id: item.user_id, p_confirm_email: item.email }); status(`Accesul pentru ${item.email} a fost revocat. Contul de client rămâne.`); }
                        catch { status('Accesul nu a putut fi revocat.', true); }
                        await loadLists();
                        window.incarcaTerenuriAdmin?.();
                    }));
                    row.append(tools);
                }
                return row;
            }));
        }

        function renderAudit(node, items) {
            if (!node) return;
            if (!items.length) { node.replaceChildren(el('p', { class: 'admin-invite-empty', text: 'Nicio activitate încă.' })); return; }
            node.replaceChildren(el('ul', { class: 'admin-audit' }, items.map(item => el('li', {
                text: `${when(item.at)} · ${ACTIONS[item.action] || item.action}${item.email ? ` · ${item.email}` : ''} · de ${item.actor || '—'}`
            }))));
        }

        async function sendInvitation(event) {
            event?.preventDefault();
            if (!state.account?.is_super || pending) return;
            const button = byId('creeaza-supervisor-btn');
            const name = byId('super-nume').value.trim();
            const email = byId('super-email').value.trim().toLowerCase();
            const courtIds = Array.from(document.querySelectorAll('#container-checkbox-terenuri .check-teren-alocat:checked'), node => node.value);
            hideLink();
            if (name.length < 2) return status('Completează numele administratorului.', true);
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return status('Adresa de email nu este validă.', true);
            if (!courtIds.length) return status('Bifează cel puțin un teren.', true);
            const request = { generation: state.authGeneration };
            pending = request;
            button.disabled = true; button.textContent = 'Se trimite…'; status('');
            try {
                const { data: sessionData } = await db.auth.getSession();
                const session = sessionData?.session;
                if (!session || pending !== request || request.generation !== state.authGeneration) return;
                const response = await fetch(`${supabaseUrl}/functions/v1/admin-invitations`, {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${session.access_token}`, apikey: supabaseKey, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email, name, court_ids: courtIds })
                });
                let result = {};
                try { result = await response.json(); } catch { /* handled below */ }
                if (pending !== request || request.generation !== state.authGeneration) return;
                if (!response.ok) {
                    if (result.code === 'mfa_required') { status('Confirmă mai întâi codul de verificare în doi pași.', true); window.spotivityAdminMfa?.open(); }
                    else status(result.error || 'Invitația nu a putut fi trimisă. Încearcă din nou.', true);
                    return;
                }
                byId('super-nume').value = ''; byId('super-email').value = '';
                document.querySelectorAll('#container-checkbox-terenuri input:checked').forEach(node => { node.checked = false; });
                if (result.email_sent) {
                    status(`Invitația a fost trimisă la ${result.invitation.email}. Expiră în 72 de ore.`);
                } else if (typeof result.link === 'string') {
                    status(`Emailul nu a putut fi trimis. Copiază linkul de mai jos și trimite-l personal doar lui ${result.invitation.email}. Nu va mai fi afișat.`, true);
                    byId('admin-invite-link-value').value = result.link;
                    byId('admin-invite-link').hidden = false;
                }
                await loadLists();
            } catch {
                if (pending === request) status('Serviciul nu răspunde. Verifică conexiunea și încearcă din nou.', true);
            } finally {
                if (pending === request) { pending = null; button.disabled = false; button.textContent = 'Trimite invitația'; }
            }
        }

        // The factory runs from admin.js inside DOMContentLoaded: bind now.
        {
            byId('admin-invite-form')?.addEventListener('submit', sendInvitation);
            byId('admin-invite-copy')?.addEventListener('click', async () => {
                const input = byId('admin-invite-link-value');
                try { await navigator.clipboard.writeText(input.value); status('Linkul a fost copiat.'); }
                catch { input.select(); status('Selectează linkul și copiază-l (Ctrl+C).'); }
            });
            const modal = byId('modal-creeaza-cont');
            if (modal) new MutationObserver(() => {
                if (modal.style.display === 'flex' && state.account?.is_super) loadLists();
            }).observe(modal, { attributes: true, attributeFilter: ['style'] });
        }
        window.addEventListener('spotivity:admin-mfa-verified', () => {
            if (byId('modal-creeaza-cont')?.style.display === 'flex') loadLists();
        });
    };
})();
