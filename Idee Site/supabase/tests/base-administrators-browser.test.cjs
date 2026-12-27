// The real "Administratori" dialog markup, styles and module in Chromium; database and
// network stay in memory. 062: whole-base invitation, resend, share links.
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {chromium} = require('playwright');
const site = join(__dirname, '../..');
const read = name => readFileSync(join(site, name), 'utf8');
const BASE = '11111111-2222-3333-4444-555555555555';
let browser;
before(async () => {browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true});});
after(async () => {await browser?.close();});

test('superadmin invites for a whole base, resends and shares the link', async t => {
    const page = await browser.newPage({viewport: {width: 390, height: 844}});
    t.after(() => page.close());
    await page.route('**/*', route => route.abort());
    const index = read('index.html');
    const dialog = index.slice(index.indexOf('<div class="modal" id="modal-creeaza-cont">'), index.indexOf('<div class="modal" id="modal-cereri-sport') > 0 ? index.indexOf('</details>', index.indexOf('id="modal-creeaza-cont"')) : undefined);
    await page.setContent(`${dialog}</details></section></div>`);
    for (const name of ['css/style.css', 'css/admin-invitations.css']) await page.addStyleTag({content: read(name)});
    for (const name of ['js/security.js', 'js/modules/admin-allocations.js']) await page.addScriptTag({content: read(name)});
    await page.evaluate(base => {
        window.supabaseUrl = 'https://project.example.test'; window.supabaseKey = 'anon-key';
        window.sent = [];
        window.fetch = async (url, options) => {
            sent.push(JSON.parse(options.body));
            return new Response(JSON.stringify({invitation: {id: 'i2', email: 'nou@example.test'}, email_sent: false,
                link: 'https://spotivity.ro/#admin-invite=abc'}), {status: 200, headers: {'Content-Type': 'application/json'}});
        };
        window.spotivityReadAllRows = read => read();
        const rows = {baze_sportive: [{id: base, nume: 'Baza Unu', oras: 'Reghin'}], terenuri: [{id: 1, nume: 'Court A', sport: 'Fotbal'}]};
        const lists = {
            admin_list_invitations: [{id: 'i1', email: 'vechi@example.test', name: 'Vechi', courts: ['Court A'], court_ids: ['1'], base_id: base, base_name: 'Baza Unu', status: 'expired', created_at: '2099-01-01T00:00:00Z'}],
            admin_list_admins: [{user_id: 'u1', email: 'staff@example.test', name: 'Staff', is_super: false, courts: ['Court A'], full_bases: ['Baza Unu'], mfa_enrolled: true}],
            admin_list_audit: []
        };
        const db = {
            auth: {async getSession() {return {data: {session: {access_token: 'caller-jwt'}}};}},
            async rpc(name) {return {data: lists[name] ?? {}, error: null};},
            from(table) {return {select() {return this;}, order() {return this;}, then(resolve) {return Promise.resolve({data: rows[table] || [], error: null}).then(resolve);}};}
        };
        window.SpotivityModules.adminAllocations({db, state: {authGeneration: 1, account: {is_super: true}}});
    }, BASE);

    await page.evaluate(async base => {await window.actualizeazaBifeTerenuri(); await window.openSpotivityBaseInvitation(base);}, BASE);
    assert.equal(await page.locator('#admin-invite-base').inputValue(), BASE, 'the base is preselected');
    assert.equal(await page.locator('.admin-invite-courts').isVisible(), false, 'no court ticking for a whole base');
    await page.locator('#super-nume').fill('Admin Nou');
    await page.locator('#super-email').fill('nou@example.test');
    await page.locator('#creeaza-supervisor-btn').click();
    await page.locator('#admin-invite-whatsapp').waitFor();
    assert.deepEqual(await page.evaluate(() => sent[0]), {email: 'nou@example.test', name: 'Admin Nou', base_id: BASE});
    assert.match(await page.locator('#admin-invite-whatsapp').getAttribute('href'), /^https:\/\/wa\.me\/\?text=.*admin-invite%3Dabc$/);
    assert.match(await page.locator('#admin-invite-sms').getAttribute('href'), /^sms:\?&body=.*admin-invite%3Dabc$/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll on a phone');
    if (process.env.SCREENSHOT) await page.screenshot({path: process.env.SCREENSHOT, fullPage: true});

    assert.match(await page.locator('#admin-invite-list').textContent(), /Toată baza Baza Unu/);
    assert.match(await page.locator('#admin-list').textContent(), /Administrator de bază: Baza Unu/);
    const resend = page.locator('#admin-invite-list button', {hasText: 'Retrimite'});
    await resend.click();
    await page.locator('#admin-invite-list button', {hasText: 'Confirmă retrimiterea'}).click();
    await page.waitForFunction(() => sent.length === 2);
    assert.deepEqual(await page.evaluate(() => sent[1]), {name: 'Vechi', email: 'vechi@example.test', base_id: BASE});
});
