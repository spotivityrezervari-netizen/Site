// The one-click unsubscribe edge function (061): POST unsubscribes through the public RPC, GET only
// redirects to the page, bad tokens never reach the database. No network: fetch is a stub.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const factory = import(pathToFileURL(path.join(__dirname, '../functions/announcement-unsubscribe/handler.ts')).href);
const TOKEN = '00000000-0000-0000-0000-000000000002.' + 'ab'.repeat(16);
const URL_ = t => `https://x.supabase.co/functions/v1/announcement-unsubscribe?t=${t}`;

function setup(reply = () => new Response('{"ok":true,"subscribed":false}', { status: 200 })) {
  const calls = [];
  return factory.then(({ createHandler }) => ({
    calls,
    handler: createHandler({ url: 'https://x.supabase.co/', anonKey: 'public-anon-key' }, { fetch: async (url, init) => { calls.push({ url, init }); return reply(url, init); } }),
  }));
}

test('POST with a valid token unsubscribes through the public RPC', async () => {
  const { handler, calls } = await setup();
  const response = await handler(new Request(URL_(TOKEN), { method: 'POST', body: 'List-Unsubscribe=One-Click', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://x.supabase.co/rest/v1/rpc/announcement_unsubscribe');
  assert.deepEqual(JSON.parse(calls[0].init.body), { p_token: TOKEN, p_subscribed: false });
  assert.equal(calls[0].init.headers.apikey, 'public-anon-key');
});

test('GET and HEAD only redirect to the page; nothing changes', async () => {
  const { handler, calls } = await setup();
  for (const method of ['GET', 'HEAD']) {
    const response = await handler(new Request(URL_(TOKEN), { method }));
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('location'), `https://spotivity.ro/dezabonare/?t=${TOKEN}`);
  }
  const bad = await handler(new Request(URL_('<script>'), { method: 'GET' }));
  assert.equal(bad.headers.get('location'), 'https://spotivity.ro/dezabonare/');
  assert.equal(calls.length, 0);
});

test('bad tokens, other methods and failures never pretend success', async () => {
  const { handler, calls } = await setup();
  for (const t of ['', 'x', TOKEN.toUpperCase(), TOKEN + '0', encodeURIComponent(TOKEN + '&p_subscribed=true')])
    assert.equal((await handler(new Request(URL_(t), { method: 'POST' }))).status, 400);
  assert.equal((await handler(new Request(URL_(TOKEN), { method: 'PUT' }))).status, 405);
  assert.equal(calls.length, 0);
  const refused = await setup(() => new Response('{"code":"22023"}', { status: 400 }));
  assert.equal((await refused.handler(new Request(URL_(TOKEN), { method: 'POST' }))).status, 400);
  const down = await setup(() => { throw new Error('offline'); });
  assert.equal((await down.handler(new Request(URL_(TOKEN), { method: 'POST' }))).status, 502);
  const broken = await setup(() => new Response('', { status: 500 }));
  assert.equal((await broken.handler(new Request(URL_(TOKEN), { method: 'POST' }))).status, 502);
});
