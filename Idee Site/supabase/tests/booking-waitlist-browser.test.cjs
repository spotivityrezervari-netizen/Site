// Waiting list UI (059) in Chromium with a stubbed RPC client: booked hours become
// "Anunță-mă" toggles, sign-in prompt, join/leave, error messages, "Lista de așteptare",
// the email link (free hour opens the booking form; taken hour explains), escaping, and
// no change at all while the backend (migration 059) is not live. No hosted Supabase or email.
const {chromium} = require('playwright');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const assert = require('node:assert/strict');
const source = readFileSync(join(__dirname, '../../js/booking-waitlist.js'), 'utf8');
const ENTRY = '22222222-3333-4444-8555-666666666666';
const entry = {id: ENTRY, court_id: '7', court_name: 'Teren <b>2</b>', sport: 'Tenis', base_name: 'Baza <i>A</i>', city: 'Cluj',
 day: '2030-01-05', hour: '18:00', starts_at: '2030-01-05T16:00:00+00:00', status: 'waiting', waiting: 3, available: false};

const page$ = async (browser, {supported = true, user = null} = {}) => {
 const page = await browser.newPage(), errors = [];
 page.on('pageerror', error => errors.push(error.message));
 page.on('dialog', dialog => dialog.accept());
 await page.route(() => true, route => route.fulfill({status: 200, contentType: 'text/html', body: `<!doctype html><html><body>
  <div id="modal-auth" style="display:none"></div><div id="modal-profil" style="display:flex"></div>
  <div id="modal-rezervare" style="display:flex"><div id="container-ore">
   <button class="btn-ora">17:00</button>
   <button class="btn-ora ocupat" disabled>18:00 (Ocupat)</button>
   <button class="btn-ora ocupat" disabled>19:00 (Ocupat)</button>
   <button class="btn-ora ocupat trecut" disabled>12:00 (Trecut)</button></div><p id="nota"></p></div>
  <button id="btn-lista-asteptare" type="button" hidden>Lista de așteptare</button></body></html>`}));
 await page.goto('https://waitlist.example.test/');
 await page.evaluate(({entry, supported, user}) => {
  window.dict = {ro: {ocupat: 'Ocupat'}}; window.lang = 'ro';
  window.calls = []; window.responses = {my_booking_waitlist: [], join_booking_waitlist: {...entry, waiting: 2}, leave_booking_waitlist: {status: 'left'}};
  window.db = {rpc: async (name, args, options) => {
   window.calls.push({name, args, get: !!options?.get});
   if (!supported) return {data: null, error: {code: 'PGRST202', message: 'Could not find the function public.my_booking_waitlist'}};
   const value = window.responses[name];
   if (value instanceof Error) return {data: null, error: {message: value.message}};
   // Like the server: joining and leaving change what my_booking_waitlist returns.
   if (name === 'join_booking_waitlist') window.responses.my_booking_waitlist = [{...entry, hour: args.p_hour}];
   if (name === 'leave_booking_waitlist') window.responses.my_booking_waitlist = window.responses.my_booking_waitlist.filter(item => item.id !== args.p_entry_id);
   return {data: value ?? null, error: null};
  }};
  window.opened = [];
  window.openCourtReservation = async (court, options) => { window.opened.push({court, options}); return true; };
 }, {entry, supported, user});
 await page.addScriptTag({content: source});
 await page.evaluate(user => {
  window.ctx = {db: window.db, state: {user}};
  window.waitlist = window.SpotivityModules.bookingWaitlist(window.ctx); window.waitlist.mount();
  window.decorate = () => window.waitlist.decorate({container: document.getElementById('container-ore'), courtId: '7', day: '2030-01-05',
   hours: ['18:00', '19:00'], note: text => { document.getElementById('nota').textContent = text; }, isCurrent: () => true});
 }, user);
 return {page, errors};
};

(async () => {
 const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined, headless: true});
 try {
  // Before migration 059 is live nothing changes: booked hours stay disabled, no account button.
  {
   const {page, errors} = await page$(browser, {supported: false, user: {id: 'u1'}});
   await page.evaluate(() => window.decorate());
   assert.deepEqual(await page.$$eval('.btn-ora.ocupat', nodes => nodes.map(node => node.disabled)), [true, true, true]);
   assert.equal(await page.$eval('#btn-lista-asteptare', node => node.hidden), true);
   assert.equal(await page.evaluate(() => window.calls.filter(call => call.name === 'my_booking_waitlist').length), 1, 'probed once');
   assert.deepEqual(errors, []);
   await page.close();
  }

  // A visitor never calls the account-only RPC (no 401 in the console).
  {
   const {page: visitor} = await page$(browser);
   await visitor.evaluate(() => window.waitlist.isSupported());
   assert.equal(await visitor.evaluate(() => window.calls.filter(call => call.name === 'my_booking_waitlist').length), 0, 'no probe for visitors');
   await visitor.close();
  }

  const {page, errors} = await page$(browser);
  await page.evaluate(() => window.decorate());
  await page.waitForFunction(() => !document.getElementById('btn-lista-asteptare').hidden);
  // Only booked, future hours become toggles; past and free hours are untouched.
  assert.deepEqual(await page.$$eval('#container-ore .btn-ora', nodes => nodes.map(node => [node.textContent, node.disabled])),
   [['17:00', false], ['18:00OcupatAnunță\u2011mă', false], ['19:00OcupatAnunță\u2011mă', false], ['12:00 (Trecut)', true]]);
  assert.equal(await page.$eval('.waitlist-slot', node => node.getAttribute('aria-pressed')), 'false');

  // A visitor is asked to sign in; nothing is written.
  await page.click('.waitlist-slot');
  assert.equal(await page.$eval('#modal-auth', node => node.style.display), 'flex');
  assert.equal(await page.$eval('#modal-rezervare', node => node.style.display), 'none');
  assert.match(await page.textContent('#nota'), /Intră în cont/);
  assert.equal(await page.evaluate(() => window.calls.some(call => call.name === 'join_booking_waitlist')), false);

  // Signed in: join, then leave, with clear messages.
  await page.evaluate(() => { window.ctx.state.user = {id: 'u1'}; document.getElementById('modal-rezervare').style.display = 'flex'; });
  await page.click('.waitlist-slot');
  await page.waitForFunction(() => document.querySelector('.waitlist-slot').getAttribute('aria-pressed') === 'true');
  assert.deepEqual(await page.evaluate(() => window.calls.find(call => call.name === 'join_booking_waitlist').args), {p_court_id: '7', p_day: '2030-01-05', p_hour: '18:00'});
  assert.match(await page.textContent('.waitlist-slot'), /Pe listă/);
  assert.equal(await page.getAttribute('.waitlist-slot', 'aria-pressed'), 'true');
  assert.match(await page.textContent('#nota'), /Ești pe lista de așteptare pentru 18:00–19:00\. .*primești email.*2 persoane așteaptă\./);
  await page.click('.waitlist-slot');
  await page.waitForFunction(() => document.querySelector('.waitlist-slot').getAttribute('aria-pressed') === 'false');
  assert.deepEqual(await page.evaluate(() => window.calls.find(call => call.name === 'leave_booking_waitlist').args), {p_entry_id: '22222222-3333-4444-8555-666666666666'});
  assert.match(await page.textContent('#nota'), /Ai ieșit de pe lista de așteptare pentru 18:00–19:00/);

  // Server rules are explained in plain words.
  await page.evaluate(() => { window.responses.my_booking_waitlist = []; window.responses.join_booking_waitlist = new Error('waitlist_has_booking'); window.waitlist.invalidate(); });
  await page.click('.waitlist-slot:nth-of-type(3)');
  await page.waitForFunction(() => /o singură rezervare pe zi/i.test(document.getElementById('nota').textContent));

  // "Lista de așteptare" in the account: escaped text, waiting count, leave; a free hour offers "Rezervă acum".
  await page.evaluate(entry => { window.responses.my_booking_waitlist = [entry, {...entry, id: '33333333-3333-4444-8555-666666666666', hour: '20:00', available: true, waiting: 1}]; }, entry);
  await page.click('#btn-lista-asteptare');
  await page.waitForSelector('#modal-lista-asteptare article');
  const list = await page.textContent('#modal-lista-asteptare');
  for (const text of ['Tenis · Teren <b>2</b>', 'Baza <i>A</i> · Cluj', '18:00–19:00', 'Încă rezervată · 3 persoane așteaptă', '20:00–21:00', 'Liberă acum'])
   assert.ok(list.includes(text), `list: ${text}`);
  assert.equal(await page.evaluate(() => !!document.querySelector('#modal-lista-asteptare b, #modal-lista-asteptare i')), false, 'text is never HTML');
  assert.equal(await page.$eval('#modal-profil', node => node.style.display), 'none');
  await page.click('#modal-lista-asteptare button:has-text("Rezervă acum")');
  await page.waitForFunction(() => window.opened.length === 1);
  assert.deepEqual(await page.evaluate(() => window.opened[0]), {court: '7', options: {day: '2030-01-05', hours: ['20:00']}});
  assert.equal(await page.$eval('#modal-lista-asteptare', node => node.style.display), 'none');
  await page.evaluate(() => window.waitlist.openMine());
  await page.click('#modal-lista-asteptare article >> nth=0 >> button:has-text("Ieși de pe listă")');
  await page.waitForFunction(() => window.calls.filter(call => call.name === 'leave_booking_waitlist').length === 2);

  // Email link: a free hour opens the booking form there; a taken or unknown hour explains why.
  await page.evaluate(entry => { window.responses.my_booking_waitlist = [entry, {...entry, id: '33333333-3333-4444-8555-666666666666', hour: '20:00', available: true}]; }, entry);
  await page.evaluate(() => window.waitlist.openEntry('33333333-3333-4444-8555-666666666666'));
  assert.deepEqual(await page.evaluate(() => window.opened.at(-1)), {court: '7', options: {day: '2030-01-05', hours: ['20:00']}});
  await page.evaluate(id => window.waitlist.openEntry(id), ENTRY);
  assert.match(await page.textContent('#modal-lista-asteptare [role="status"]'), /rezervată din nou între timp/);
  await page.evaluate(() => window.waitlist.openEntry('44444444-3333-4444-8555-666666666666'));
  assert.match(await page.textContent('#modal-lista-asteptare [role="status"]'), /Nu mai ești pe lista acestei ore/);
  await assert.rejects(page.evaluate(() => window.waitlist.openEntry('not-a-uuid')));

  // Another account never sees the previous account's list.
  await page.evaluate(() => { window.ctx.state.user = {id: 'u2'}; window.dispatchEvent(new Event('spotivity:profile-user')); });
  assert.equal(await page.$eval('#modal-lista-asteptare', node => node.style.display), 'none');
  assert.equal(await page.$$eval('#modal-lista-asteptare article', nodes => nodes.length), 0);
  // Reads go as GET.
  assert.ok(await page.evaluate(() => window.calls.filter(call => call.name === 'my_booking_waitlist').every(call => call.get)));
  assert.deepEqual(errors, []);
  console.log('booking waitlist browser test passed');
 } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
