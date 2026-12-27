// Two-step verification dialog and invitation link, in Chromium, with an
// in-memory Supabase Auth stand-in. Nothing reaches a hosted project.
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {chromium} = require('playwright');
let browser;
before(async () => {browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', headless: true});});
after(async () => {await browser?.close();});
const TOKEN = 'A'.repeat(20) + '_-' + 'b'.repeat(21);

async function fixture(t, {factors = [], session = {user: {id: 'u1', email: 'nou@example.test'}}, hash = '', preview = null, accept = null} = {}) {
    const page = await browser.newPage();
    t.after(() => page.close());
    await page.route('**/*', route => route.request().url().startsWith('http://app.test/')
        ? route.fulfill({contentType: 'text/html', body: '<!doctype html><button id="btn-administreaza-baza">Admin</button><div id="modal-auth" style="display:none"><input></div>'})
        : route.abort());
    await page.addInitScript(({factors, session, preview, accept}) => {
        window.calls = [];
        const listeners = [];
        let level = 'aal1';
        window.db = {
            auth: {
                async getSession() {return {data: {session: session && {...session, access_token: 'jwt-' + level}}};},
                onAuthStateChange(callback) {listeners.push(callback);},
                async signOut() {calls.push('signOut');},
                mfa: {
                    async getAuthenticatorAssuranceLevel() {return {data: {currentLevel: level}};},
                    async listFactors() {return {data: {all: factors, totp: factors.filter(f => f.status === 'verified')}};},
                    async unenroll({factorId}) {calls.push('unenroll:' + factorId); return {data: {}, error: null};},
                    async enroll(options) {calls.push('enroll:' + options.factorType); return {data: {id: 'new-factor', totp: {qr_code: 'data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg"/>', secret: 'ABCDEFGHIJKLMNOP'}}, error: null};},
                    async challengeAndVerify({factorId, code}) {
                        calls.push('verify:' + factorId + ':' + code);
                        if (code !== '123456') return {data: null, error: {message: 'Invalid TOTP code entered'}};
                        level = 'aal2'; return {data: {}, error: null};
                    }
                }
            },
            realtime: {async setAuth(token) {calls.push('realtime:' + token);}},
            async rpc(name, args) {
                calls.push('rpc:' + name + ':' + JSON.stringify(args || {}));
                if (name === 'preview_admin_invitation') return {data: preview, error: null};
                if (name === 'accept_admin_invitation') return accept || {data: {accepted: true, courts: ['Court A']}, error: null};
                return {data: null, error: null};
            }
        };
        window.refreshSpotivityAdminAccess = async options => {calls.push('refresh:' + JSON.stringify(options));};
    }, {factors, session, preview, accept});
    await page.goto('http://app.test/' + hash);
    for (const name of ['admin-mfa.js', 'admin-invitation-accept.js'])
        await page.addScriptTag({content: readFileSync(join(__dirname, '../../js', name), 'utf8')});
    await page.evaluate(() => document.dispatchEvent(new Event('DOMContentLoaded')));
    return page;
}

test('an administrator without MFA must enroll; a wrong code is refused, the right one unlocks', async t => {
    const page = await fixture(t, {factors: [{id: 'stale', factor_type: 'totp', status: 'unverified'}]});
    assert.equal(await page.evaluate(() => spotivityAdminMfa.gate({ok: true, level: 'aal1', enrolled: false, required: false}, {userId: 'u1'})), false,
        'The panel waits for enrollment even when the server still allows aal1');
    await page.locator('#modal-admin-mfa img.admin-mfa-qr').waitFor();
    assert.ok(await page.evaluate(() => calls.includes('unenroll:stale') && calls.includes('enroll:totp')));
    assert.match(await page.locator('#modal-admin-mfa').textContent(), /ABCD EFGH IJKL MNOP/);
    await page.locator('#admin-mfa-code').fill('12a3');
    assert.equal(await page.locator('#admin-mfa-code').inputValue(), '123');
    await page.locator('#modal-admin-mfa button', {hasText: 'Activează'}).click();
    assert.match(await page.locator('.admin-mfa-status').textContent(), /6 cifre/);
    await page.locator('#admin-mfa-code').fill('000000');
    await page.locator('#modal-admin-mfa button', {hasText: 'Activează'}).click();
    await page.waitForFunction(() => /nu este corect/.test(document.querySelector('.admin-mfa-status').textContent));
    await page.locator('#admin-mfa-code').fill('123456');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !document.getElementById('modal-admin-mfa'));
    const calls = await page.evaluate(() => calls);
    assert.ok(calls.includes('verify:new-factor:123456'));
    assert.ok(calls.includes('realtime:jwt-aal2'), 'Realtime receives the aal2 token');
    assert.ok(calls.includes('refresh:{"force":true}'));
    assert.equal(await page.evaluate(() => spotivityAdminMfa.gate({ok: true, level: 'aal2', enrolled: true, required: true}, {userId: 'u1'})), true);
    assert.equal(await page.locator('#btn-admin-mfa').isHidden(), true);
});

test('an enrolled administrator gets a code prompt; dismissing keeps a button and no auto reopen', async t => {
    const page = await fixture(t, {factors: [{id: 'f1', factor_type: 'totp', status: 'verified'}]});
    await page.evaluate(() => spotivityAdminMfa.gate({ok: false, level: 'aal1', enrolled: true, required: true}, {userId: 'u1'}));
    await page.locator('#modal-admin-mfa', {hasText: 'Cod de verificare'}).waitFor();
    assert.equal(await page.evaluate(() => calls.some(c => c.startsWith('enroll'))), false);
    await page.locator('#modal-admin-mfa button', {hasText: 'Anulează'}).click();
    await page.evaluate(() => spotivityAdminMfa.gate({ok: false, level: 'aal1', enrolled: true, required: true}, {userId: 'u1'}));
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 50)));
    assert.equal(await page.locator('#modal-admin-mfa').count(), 0, 'Background checks do not reopen a dismissed prompt');
    assert.equal(await page.locator('#btn-admin-mfa').isVisible(), true);
    await page.locator('#btn-admin-mfa').click();
    await page.locator('#admin-mfa-code').fill('123456');
    await page.locator('#modal-admin-mfa button', {hasText: 'Confirmă'}).click();
    await page.waitForFunction(() => calls.includes('verify:f1:123456'));
});

test('non-administrators and old servers are not gated', async t => {
    const page = await fixture(t);
    assert.equal(await page.evaluate(() => spotivityAdminMfa.gate(null, {userId: 'u1'})), true);
    assert.equal(await page.evaluate(() => spotivityAdminMfa.gate(undefined, {userId: 'u1'})), true);
    assert.equal(await page.locator('#modal-admin-mfa').count(), 0);
});

test('an invitation link is removed from the address bar, previewed and accepted', async t => {
    const page = await fixture(t, {hash: '#admin-invite=' + TOKEN, preview: {status: 'pending', email_hint: 'n**@example.test', courts: ['Court A'], expires_at: '2099-01-01T10:00:00Z'}});
    assert.equal(await page.evaluate(() => location.hash), '');
    await page.locator('#modal-admin-invitation', {hasText: 'Court A'}).waitFor();
    assert.match(await page.locator('#modal-admin-invitation').textContent(), /n\*\*@example\.test/);
    assert.match(await page.locator('#modal-admin-invitation').textContent(), /conectat ca nou@example\.test/);
    await page.locator('#modal-admin-invitation button', {hasText: 'Acceptă invitația'}).click();
    await page.locator('#modal-admin-invitation', {hasText: 'verificarea în doi pași'}).waitFor();
    assert.ok(await page.evaluate(token => calls.includes('rpc:accept_admin_invitation:' + JSON.stringify({p_token: token})), TOKEN));
    assert.equal(await page.evaluate(() => localStorage.getItem('spotivity.admin-invite')), null, 'Forgotten after use');
    await page.locator('#modal-admin-invitation button', {hasText: 'Continuă'}).click();
    await page.waitForFunction(() => calls.includes('refresh:{"force":true}'));
});

test('signed out: the invitation waits for sign-in; a mismatched account is told to switch', async t => {
    const page = await fixture(t, {session: null, hash: '#admin-invite=' + TOKEN,
        preview: {status: 'pending', email_hint: 'n**@example.test', courts: ['Court A'], expires_at: '2099-01-01T10:00:00Z'},
        accept: {data: null, error: {message: 'email_mismatch', details: 'n**@example.test'}}});
    await page.locator('#modal-admin-invitation button', {hasText: 'Cu email și parolă'}).click();
    assert.equal(await page.locator('#modal-auth').isVisible(), true);
    assert.ok(JSON.parse(await page.evaluate(() => localStorage.getItem('spotivity.admin-invite'))).token === TOKEN, 'Kept for after sign-in / email confirmation');
});

test('expired or malformed invitations are explained and forgotten', async t => {
    const page = await fixture(t, {hash: '#admin-invite=' + TOKEN, preview: {status: 'expired'}});
    await page.locator('#modal-admin-invitation', {hasText: 'a expirat'}).waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('spotivity.admin-invite')), null);
    const bad = await fixture(t, {hash: '#admin-invite=short'});
    assert.equal(await bad.evaluate(() => location.hash), '');
    assert.equal(await bad.evaluate(() => calls.some(c => c.includes('preview'))), false);
});
