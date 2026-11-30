// Real administration modules and native Chromium controls; database calls stay in memory.
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {chromium} = require('playwright');
let browser;
before(async () => {browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true});});
after(async () => {await browser?.close();});

async function fixture(t) {
    const page = await browser.newPage();
    t.after(() => page.close());
    await page.route('**/*', route => route.abort());
    await page.setContent(`
        <div id="modal-tabel-program" style="display:flex">
            <select id="tabel-teren"><option>Court A</option></select>
            <input id="tabel-data" value="2099-11-03">
            <table><tbody id="tabel-corp-program"></tbody></table>
        </div>
        <div id="modal-creeaza-cont" style="display:flex">
            <form id="admin-invite-form" novalidate>
                <input id="super-nume" value="First Admin"><input id="super-email" value="first@example.test">
                <div id="container-checkbox-terenuri">
                    <input type="checkbox" class="check-teren-alocat" value="11" checked>
                    <input type="checkbox" class="check-teren-alocat" value="12">
                </div>
                <button type="submit" id="creeaza-supervisor-btn">Trimite invitația</button>
                <p id="admin-invite-status"></p>
                <div id="admin-invite-link" hidden><input id="admin-invite-link-value" readonly><button type="button" id="admin-invite-copy">Copiază</button></div>
            </form>
            <div id="admin-invite-list"></div><div id="admin-list"></div><div id="admin-audit-list"></div>
        </div>`);
    for (const name of ['security.js', 'modules/admin-core.js', 'modules/admin-schedule.js', 'modules/admin-bookings.js', 'modules/admin-allocations.js']) {
        await page.addScriptTag({content: readFileSync(join(__dirname, '../../js', name), 'utf8')});
    }
    await page.evaluate(async () => {
        window.alerts = []; window.alert = message => alerts.push(message); window.confirm = () => true;
        window.reads = []; window.inserts = []; window.gates = new Map(); window.responses = new Map();
        window.hold = key => gates.set(key, new Promise(resolve => {window['release_' + key] = resolve;}));
        async function execute(key, response) {
            reads.push(key);
            await gates.get(key);
            return responses.get(key) || response;
        }
        const court = {id: 1, nume: 'Court A', sport: 'Fotbal', ore_rezervabile: ['12:00']};
        window.rpcs = []; window.invites = []; window.mfaOpened = 0;
        window.supabaseUrl = 'https://project.example.test'; window.supabaseKey = 'anon-key';
        window.spotivityAdminMfa = {open() {mfaOpened++;}, gate() {return true;}};
        window.inviteReply = () => ({status: 200, body: {invitation: {id: 'i1', email: 'first@example.test', name: 'First Admin', courts: ['Court A'], expires_at: '2099-01-01T00:00:00Z'}, email_sent: true}});
        window.fetch = async (url, options) => {
            invites.push({url, headers: options.headers, body: JSON.parse(options.body)});
            await execute('invite', null);
            const reply = inviteReply();
            return new Response(JSON.stringify(reply.body), {status: reply.status, headers: {'Content-Type': 'application/json'}});
        };
        const db = {
            auth: {async getSession() {return {data: {session: {access_token: 'caller-jwt'}}};}},
            async rpc(name, args) {
                rpcs.push({name, args});
                const lists = {
                    admin_list_invitations: [{id: 'i1', email: 'first@example.test', name: 'First Admin', courts: ['Court A'], status: 'pending', created_at: '2099-01-01T00:00:00Z', expires_at: '2099-01-04T00:00:00Z'}],
                    admin_list_admins: [{user_id: 'u1', email: 'staff@example.test', name: 'Staff', is_super: false, courts: ['Court A'], mfa_enrolled: true}],
                    admin_list_audit: []
                };
                return responses.get('rpc:' + name) || {data: lists[name] ?? {revoked: true}, error: null};
            },
            from(table) {
                return {
                    select() {return this;}, eq() {return this;}, neq() {return this;}, order() {return this;},
                    single() {return execute(table + ':single', {data: court, error: null});},
                    then(resolve, reject) {return execute(table + ':select', {data: [], error: null}).then(resolve, reject);},
                    async insert(values) {inserts.push({table, values}); return execute(table + ':insert', {error: null});}
                };
            }
        };
        window.spotivityReadAllRows = async factory => {factory(); return {data: [], error: null};};
        window.adminContext = SpotivityModules.adminCore(db);
        adminContext.state.account = {user_id: 'staff', is_super: true};
        SpotivityModules.adminSchedule(adminContext);
        SpotivityModules.adminBookings(adminContext);
        SpotivityModules.adminAllocations(adminContext);
        await incarcaTabelProgram();
    });
    await page.locator('#select-stare-1200').selectOption('ocupat');
    await page.locator('#inline-nume-1200').fill('First Client');
    await page.locator('#inline-pret-1200').fill('100');
    return page;
}

async function startInline(page, gate) {
    await page.evaluate(key => hold(key), gate);
    await page.locator('#form-inline-1200 button').click();
    await page.waitForFunction(key => reads.includes(key), gate);
}
async function release(page, gate) {
    await page.evaluate(key => window['release_' + key](), gate);
    // Await the native click's async work, including any schedule render.
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 30)));
}

for (const gate of ['terenuri:single', 'rezervari:select']) {
    for (const [field, value] of [['nume', 'New Client'], ['pret', '200']]) {
        test(`inline booking abandons changed ${field} during ${gate} before writing`, async t => {
            const page = await fixture(t);
            await startInline(page, gate);
            await page.locator(`#inline-${field}-1200`).fill(value);
            await release(page, gate);
            assert.deepEqual(await page.evaluate(() => inserts), []);
            assert.equal(await page.locator(`#inline-${field}-1200`).inputValue(), value);
            assert.equal(await page.locator('#form-inline-1200 button').isEnabled(), true);
        });
    }
}

test('inline booking keeps a newer draft after an earlier insert completes', async t => {
    const page = await fixture(t);
    await startInline(page, 'rezervari:insert');
    await page.locator('#inline-nume-1200').fill('New Client');
    await release(page, 'rezervari:insert');
    assert.equal(await page.evaluate(() => inserts.length), 1);
    assert.equal(await page.evaluate(() => inserts[0].values[0].email_client), 'First Client');
    assert.equal(await page.locator('#inline-nume-1200').inputValue(), 'New Client');
    assert.equal(await page.locator('#form-inline-1200 button').isEnabled(), true);
});

test('inline booking deduplicates pending saves and recovers from a database failure', async t => {
    const page = await fixture(t);
    await page.evaluate(() => responses.set('rezervari:insert', {error: {message: 'temporary failure'}}));
    await startInline(page, 'rezervari:insert');
    assert.equal(await page.locator('#form-inline-1200 button').isDisabled(), true);
    await page.evaluate(() => {window.repeatedInline = salveazaRezervareInlineAdmin('Court A', '2099-11-03', '12:00');});
    await release(page, 'rezervari:insert');
    assert.equal(await page.evaluate(() => inserts.length), 1);
    assert.equal(await page.locator('#inline-nume-1200').inputValue(), 'First Client');
    assert.equal(await page.locator('#form-inline-1200 button').isEnabled(), true);
    await page.evaluate(() => responses.delete('rezervari:insert'));
    await page.locator('#form-inline-1200 button').click();
    await page.waitForFunction(() => inserts.length === 2);
});

test('single-slot blocking stops when availability cannot be read', async t => {
    const page = await fixture(t);
    await page.evaluate(async () => {
        responses.set('rezervari:select', {data: null, error: {message: 'offline'}});
        await blocheazaOraSinguraAdmin('Court A', '2099-11-03', '12:00');
    });
    assert.deepEqual(await page.evaluate(() => inserts), []);
    assert.match(await page.evaluate(() => alerts.at(-1)), /nu pot fi verificate/);
});


// Administrator invitations (053): the panel calls the Edge function with the
// caller's own token; Postgres authorizes (superadmin + aal2).
const settle = page => page.evaluate(() => new Promise(resolve => setTimeout(resolve, 30)));

test('an invitation is sent once, with the caller token and court IDs, and clears its own draft', async t => {
    const page = await fixture(t);
    await page.evaluate(() => hold('invite'));
    await page.locator('#creeaza-supervisor-btn').click();
    await page.waitForFunction(() => invites.length === 1);
    assert.equal(await page.locator('#creeaza-supervisor-btn').isDisabled(), true);
    await page.evaluate(() => document.getElementById('admin-invite-form').requestSubmit());
    await page.evaluate(() => release_invite());
    await settle(page);
    const [call] = await page.evaluate(() => invites);
    assert.equal(await page.evaluate(() => invites.length), 1, 'One pending submission');
    assert.equal(call.url, 'https://project.example.test/functions/v1/admin-invitations');
    assert.equal(call.headers.Authorization, 'Bearer caller-jwt');
    assert.deepEqual(call.body, {email: 'first@example.test', name: 'First Admin', court_ids: ['11']});
    assert.equal(await page.locator('#super-email').inputValue(), '');
    assert.match(await page.locator('#admin-invite-status').textContent(), /trimisă la first@example.test/);
    assert.equal(await page.locator('#admin-invite-link').isHidden(), true);
    assert.equal(await page.locator('#creeaza-supervisor-btn').isEnabled(), true);
    assert.ok(await page.evaluate(() => rpcs.some(call => call.name === 'admin_list_admins')));
    assert.match(await page.locator('#admin-invite-list').textContent(), /First Admin · first@example.test/);
});

test('without email delivery the one-time link is shown for manual delivery', async t => {
    const page = await fixture(t);
    await page.evaluate(() => {window.inviteReply = () => ({status: 200, body: {invitation: {id: 'i2', email: 'first@example.test'}, email_sent: false, link: 'https://spotivity.ro/#admin-invite=' + 'a'.repeat(43)}});});
    await page.locator('#creeaza-supervisor-btn').click();
    await page.waitForFunction(() => !document.getElementById('admin-invite-link').hidden);
    assert.equal(await page.locator('#admin-invite-link-value').inputValue(), 'https://spotivity.ro/#admin-invite=' + 'a'.repeat(43));
    assert.match(await page.locator('#admin-invite-status').textContent(), /Emailul nu a putut fi trimis/);
});

test('invalid drafts are not sent; refusals keep the draft and MFA refusals open verification', async t => {
    const page = await fixture(t);
    await page.locator('.check-teren-alocat[value="11"]').uncheck();
    await page.locator('#creeaza-supervisor-btn').click();
    await settle(page);
    assert.equal(await page.evaluate(() => invites.length), 0);
    assert.match(await page.locator('#admin-invite-status').textContent(), /cel puțin un teren/);
    await page.locator('.check-teren-alocat[value="12"]').check();
    await page.evaluate(() => {window.inviteReply = () => ({status: 403, body: {code: 'mfa_required', error: 'x'}});});
    await page.locator('#creeaza-supervisor-btn').click();
    await page.waitForFunction(() => mfaOpened === 1);
    assert.equal(await page.locator('#super-email').inputValue(), 'first@example.test');
    assert.equal(await page.locator('#creeaza-supervisor-btn').isEnabled(), true);
});

test('clearing the admin session ignores an older pending invitation', async t => {
    const page = await fixture(t);
    await page.evaluate(() => hold('invite'));
    await page.locator('#creeaza-supervisor-btn').click();
    await page.waitForFunction(() => invites.length === 1);
    await page.evaluate(() => {
        adminContext.state.authGeneration++;
        adminContext.state.account = null;
        dispatchEvent(new Event('spotivity:admin-clear'));
        adminContext.state.account = {user_id: 'other-admin', is_super: true};
    });
    assert.equal(await page.locator('#creeaza-supervisor-btn').isEnabled(), true);
    await page.locator('#super-email').fill('other@example.test');
    await page.evaluate(() => release_invite());
    await settle(page);
    assert.equal(await page.locator('#super-email').inputValue(), 'other@example.test', 'The old reply cannot clear the newer draft');
    assert.equal(await page.locator('#admin-invite-status').textContent(), '');
});

test('revoking access needs a second, confirming click', async t => {
    const page = await fixture(t);
    await page.evaluate(() => dispatchEvent(new Event('spotivity:admin-mfa-verified')));
    await page.locator('#admin-list button', {hasText: 'Revocă accesul'}).waitFor();
    await page.locator('#admin-list button', {hasText: 'Revocă accesul'}).click();
    assert.equal(await page.evaluate(() => rpcs.some(call => call.name === 'admin_revoke_admin')), false);
    await page.locator('#admin-list button', {hasText: 'Confirmă revocarea'}).click();
    await page.waitForFunction(() => rpcs.some(call => call.name === 'admin_revoke_admin'));
    assert.deepEqual(await page.evaluate(() => rpcs.find(call => call.name === 'admin_revoke_admin').args), {p_user_id: 'u1', p_confirm_email: 'staff@example.test'});
});
