// Edge handler for administrator invitations, with a fake transport only.
// No hosted Supabase, Resend or mailbox is contacted.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const { createHash } = require('node:crypto');

const factory = import(pathToFileURL(path.join(__dirname, '../functions/admin-invitations/handler.ts')).href);
const mailFactory = import(pathToFileURL(path.join(__dirname, '../functions/_shared/admin-invitation-mail.ts')).href);
const JWT = 'eyJhbGciOiJIUzI1NiJ9.user-access-token.signature';
const ID = 'aaaaaaaa-1111-4111-8111-111111111111';
const BYTES = new Uint8Array(32).map((_, i) => i * 7 + 3);
const TOKEN = Buffer.from(BYTES).toString('base64url');
const HASH = createHash('sha256').update(TOKEN, 'utf8').digest('hex');
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
function request(body = { email: ' Nou@Example.test ', name: 'Admin Nou', court_ids: [12, '13'] }, { origin = 'https://spotivity.ro', auth = `Bearer ${JWT}`, method = 'POST' } = {}) {
  const headers = { Origin: origin, 'Content-Type': 'application/json' };
  if (auth) headers.Authorization = auth;
  return new Request('https://edge.example.test/admin-invitations', { method, headers, body: method === 'POST' ? JSON.stringify(body) : undefined });
}
async function setup({ rpc, resend, resendKey = 're_test_key' } = {}) {
  const { createHandler } = await factory;
  const calls = [];
  const fetch = async (url, options = {}) => {
    const call = { url: String(url), headers: new Headers(options.headers), body: options.body ? JSON.parse(options.body) : undefined };
    calls.push(call);
    if (call.url.endsWith('/rest/v1/rpc/admin_create_invitation')) return rpc ? rpc(call) : json({ id: ID, email: 'nou@example.test', name: 'Admin Nou', courts: ['Court A', 'Court B'], expires_at: '2026-12-03T12:00:00Z' });
    if (call.url === 'https://api.resend.com/emails') return resend ? resend(call) : json({ id: 'mail-1' });
    throw new Error('unexpected ' + call.url);
  };
  return { handler: createHandler({ url: 'https://project.example.test', anonKey: 'anon-key', resendKey }, { fetch, randomBytes: () => BYTES }), calls };
}

test('admin-invitations edge function', async t => {
  await t.test('sends the raw token only by email; the database gets only its hash, with the caller JWT', async () => {
    const { handler, calls } = await setup();
    const response = await handler(request());
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.deepEqual(data, { invitation: { id: ID, email: 'nou@example.test', name: 'Admin Nou', courts: ['Court A', 'Court B'], expires_at: '2026-12-03T12:00:00Z' }, email_sent: true });
    const [rpc, mail] = calls;
    assert.equal(rpc.headers.get('authorization'), `Bearer ${JWT}`, 'Runs as the caller (superadmin + aal2 checked in SQL)');
    assert.equal(rpc.headers.get('apikey'), 'anon-key');
    assert.deepEqual(rpc.body, { p_email: 'nou@example.test', p_name: 'Admin Nou', p_court_ids: ['12', '13'], p_token_hash: HASH });
    assert.equal(JSON.stringify(rpc.body).includes(TOKEN), false);
    assert.equal(mail.headers.get('authorization'), 'Bearer re_test_key');
    assert.equal(mail.headers.get('idempotency-key'), `admin-invitation-${ID}`);
    assert.deepEqual(mail.body.to, ['nou@example.test']);
    assert.ok(mail.body.html.includes(`https://spotivity.ro/#admin-invite=${TOKEN}`));
    assert.ok(mail.body.text.includes(`https://spotivity.ro/#admin-invite=${TOKEN}`));
    assert.ok(mail.body.text.includes('Court A') && /doi pași/.test(mail.body.text));
    assert.equal(JSON.stringify(data).includes(TOKEN), false, 'The browser never sees a sent link');
  });

  await t.test('without a working mail provider the link is returned once to the superadmin', async () => {
    for (const options of [{ resendKey: '' }, { resend: () => json({ message: 'down' }, 500) }]) {
      const { handler } = await setup(options);
      const data = await (await handler(request())).json();
      assert.equal(data.email_sent, false);
      assert.equal(data.link, `https://spotivity.ro/#admin-invite=${TOKEN}`);
    }
  });

  await t.test('database refusals are mapped and nothing is mailed', async () => {
    const cases = [
      [{ code: '42501', message: 'mfa_required' }, 403, 'mfa_required'],
      [{ code: '42501', message: 'Superadmin only.' }, 403, 'forbidden'],
      [{ code: '54000', message: 'rate_limited' }, 400, 'rate_limit', 429],
      [{ code: '22023', message: 'invalid_courts' }, 400, 'invalid_input'],
      [{ code: 'PGRST301', message: 'JWT expired' }, 401, 'session_expired'],
    ];
    for (const [body, status, code, expected = status] of cases) {
      const { handler, calls } = await setup({ rpc: () => json(body, status) });
      const response = await handler(request());
      assert.equal(response.status, expected, body.message);
      assert.equal((await response.json()).code, code);
      assert.equal(calls.some(call => call.url.includes('resend')), false);
    }
  });

  await t.test('rejects bad input, missing auth and foreign origins before any call', async () => {
    const bad = [
      [request({ email: 'x', name: 'Admin Nou', court_ids: [1] }), 400],
      [request({ email: 'a@b.ro', name: 'A', court_ids: [1] }), 400],
      [request({ email: 'a@b.ro', name: 'Admin Nou', court_ids: [] }), 400],
      [request({ email: 'a@b.ro', name: 'Admin Nou', court_ids: ['1;drop'] }), 400],
      [request({ email: 'a@b.ro', name: 'Admin Nou', court_ids: [1], is_super: true }), 400],
      [request(undefined, { auth: '' }), 401],
      [request(undefined, { origin: 'https://evil.example' }), 403],
      [request(undefined, { method: 'GET' }), 405],
    ];
    for (const [req, status] of bad) {
      const { handler, calls } = await setup();
      assert.equal((await handler(req)).status, status);
      assert.equal(calls.length, 0);
    }
    const { handler } = await setup();
    const preflight = await handler(new Request('https://edge.example.test/admin-invitations', { method: 'OPTIONS', headers: { Origin: 'https://spotivity.ro' } }));
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://spotivity.ro');
  });

  await t.test('the email renderer escapes content and accepts only spotivity.ro invitation links', async () => {
    const { renderAdminInvitationMail } = await mailFactory;
    const mail = renderAdminInvitationMail({ email: 'nou@example.test', name: '<b>Ion</b> Pop', courts: ['<script>x</script>'], url: `https://spotivity.ro/#admin-invite=${TOKEN}`, expiresAt: '2026-12-03T12:00:00Z' });
    assert.ok(!mail.html.includes('<script>') && mail.html.includes('&lt;script&gt;'));
    assert.ok(mail.html.includes('&lt;b&gt;Ion&lt;/b&gt;'));
    for (const url of ['https://evil.example/#admin-invite=' + TOKEN, 'http://spotivity.ro/#admin-invite=' + TOKEN, 'https://spotivity.ro/x#admin-invite=' + TOKEN, 'https://spotivity.ro/#admin-invite=short'])
      assert.throws(() => renderAdminInvitationMail({ email: 'nou@example.test', name: 'Ion', courts: ['A'], url, expiresAt: '2026-12-03T12:00:00Z' }), /Invalid invitation URL/);
  });
});

test('a whole base uses the base invitation and names the base in the email (062)', async () => {
  const { pathToFileURL } = require('node:url'), path = require('node:path');
  const { createHandler } = await import(pathToFileURL(path.join(__dirname, '../functions/admin-invitations/handler.ts')).href);
  const baseId = '11111111-2222-3333-4444-555555555555';
  const calls = [];
  const handler = createHandler({ url: 'https://x.supabase.co', anonKey: 'public-anon-key', resendKey: 'test-only' }, { fetch: async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return new Response(JSON.stringify(url.includes('resend') ? { id: 'mail' } : { id: 'i1', email: 'a@b.ro', name: 'Admin Nou', courts: ['Court A'], base_name: 'Baza Unu', expires_at: '2099-01-01T10:00:00Z' }), { status: 200 });
  } });
  const send = body => handler(new Request('https://x.supabase.co/functions/v1/admin-invitations', { method: 'POST',
    headers: { origin: 'https://spotivity.ro', authorization: 'Bearer abcdefghijklmnop.qrstuvwxyz.012345', 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  const response = await send({ email: 'a@b.ro', name: 'Admin Nou', base_id: baseId });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).invitation.base_name, 'Baza Unu');
  assert.match(calls[0].url, /rpc\/admin_create_base_invitation$/);
  assert.equal(calls[0].body.p_base_id, baseId);
  assert.equal(calls[0].body.p_court_ids, undefined);
  assert.match(calls[1].body.text, /baza „Baza Unu”: toate terenurile/);
  assert.equal((await send({ email: 'a@b.ro', name: 'Admin Nou', base_id: baseId, court_ids: [1] })).status, 400);
  assert.equal((await send({ email: 'a@b.ro', name: 'Admin Nou', base_id: 'x' })).status, 400);
  assert.equal(calls.length, 2);
});
