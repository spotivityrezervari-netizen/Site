// Open matches UI (054) in Chromium with a stubbed RPC client: rendering,
// escaping, login prompt, join, create, "Meciurile mele", ban messages and
// identity changes, court/base details with photos, "Găsește meci" (menu) and
// the GET argument fix (null is never sent as "null"). No hosted Supabase, bookings or email.
const {chromium} = require('playwright');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const assert = require('node:assert/strict');
const security = readFileSync(join(__dirname, '../../js/security.js'), 'utf8');
const source = readFileSync(join(__dirname, '../../js/open-matches.js'), 'utf8');
const MATCH = '11111111-2222-4333-8444-555555555555';
const PHOTO = 'https://ndubcdwohqzgxpuiowye.supabase.co/storage/v1/object/public/poze/teren1.png';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const match = {id: MATCH, status: 'open', sport: 'Fotbal', court_name: 'Teren <b>1</b>', base_name: 'Baza A', city: 'Reghin', maps_url: 'https://maps.app.goo.gl/abcDEF123',
 court_id: '1', starts_at: '2030-01-05T16:00:00+00:00', ends_at: '2030-01-05T18:00:00+00:00', start_time: '18:00', end_time: '20:00',
 players_total: 10, players_present: 7, joined: 1, spots_left: 2, total_price: 250, price_per_player: 25, level: 'intermediate',
 note: '<img src=x onerror="window.pwned=1">', organizer_name: 'Ana P.', is_organizer: false, my_status: null, leave_is_late: false};

(async () => {
 const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined, headless: true});
 try {
  const page = await browser.newPage(), errors = [], dialogs = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('dialog', dialog => { dialogs.push(dialog.message()); return dialog.accept(); });
  await page.route(url => /\.png/.test(String(url)), route => route.fulfill({status: 200, contentType: 'image/png', body: PNG}));
  await page.route(url => !/\.png/.test(String(url)), route => route.fulfill({status: 200, contentType: 'text/html', body: `<!doctype html><html><body>
   <select id="filtru-oras-global"><option value="ALL">Toate</option><option value="Reghin">Reghin</option><option value="Cluj">Cluj</option></select>
   <section id="home-open-matches"><button id="btn-open-matches-mine" type="button">Meciurile mele</button>
    <select id="open-matches-sport"><option value="">Toate</option><option value="Fotbal">Fotbal</option></select>
    <div data-open-matches-list></div><p data-open-matches-empty hidden></p></section>
   <div id="modal-auth" style="display:none"></div><div id="modal-profil" style="display:none"></div>
   <button id="btn-meciurile-mele" type="button">Meciurile mele</button></body></html>`}));
  await page.goto('https://open-matches.example.test/');
  await page.addScriptTag({content: security});
  await page.evaluate(({match, PHOTO}) => {
   window.calls = []; window.responses = {
    list_open_matches: [match],
    join_open_match: {...match, my_status: 'joined', spots_left: 1},
    create_open_match: {...match, is_organizer: true},
    my_open_matches: {organized: [], joined: [{...match, my_status: 'joined', leave_is_late: true, players: ['Ion I.'], can_report: false, reported: false}], standing: {}},
    my_open_match_standing: {strikes: 3, limit: 3, tier: 1, banned_until: '2030-01-19T16:00:00+00:00', permanent: false, can_join: false,
     no_shows: [{id: 'n1', kind: 'late_leave', status: 'active', court_name: 'Teren 1', sport: 'Fotbal', starts_at: '2030-01-01T16:00:00+00:00', created_at: '2030-01-01T15:00:00+00:00', contest_text: '', resolution_note: '', resolved: false, can_contest: true}]}
   };
   window.courtRows = [{id: 1, nume: 'Teren <b>1</b>', sport: 'Fotbal', pret: 120, poza: PHOTO, locatie: 'https://maps.app.goo.gl/court1', oras: 'Reghin', baza_sportiva_id: 'b1'}];
   window.baseRows = [{id: 'b1', nume: 'Baza <i>A</i>', oras: 'Reghin', descriere: 'Vestiare, dușuri, parcare', este_activa: true, poza: null, poza_profil: null}];
   window.fromCalls = [];
   window.db = {from: table => ({select: fields => ({in: async (column, ids) => {
     window.fromCalls.push({table, fields, column, ids});
     return {data: (table === 'terenuri' ? window.courtRows : window.baseRows).filter(row => ids.includes(String(row.id))), error: null};
    }})}),
    rpc: async (name, args, options) => {
    // supabase-js turns a GET argument of null into the text "null".
    if (options?.get && Object.values(args).some(value => value === null || value === undefined)) window.nullGet = name;
    window.calls.push({name, args});
    const value = window.responses[name];
    if (value instanceof Error) return {data: null, error: value};
    return {data: value ?? null, error: null};
   }};
   window.readSportsBasePresentation = read => read('id,nume,oras,descriere,este_activa,poza,poza_profil');
   window.normalizeSportName = value => String(value || '').trim();
   window.SpotivityNavigation = {openBase: id => { window.openedBase = id; }};
  }, {match, PHOTO});
  await page.addScriptTag({content: source});
  await page.evaluate(() => {
   window.ctx = {db: window.db, state: {user: null}};
   window.openMatchesUi = window.SpotivityModules.openMatches(window.ctx); window.openMatchesUi.mount();
  });
  await page.waitForSelector('.open-match-card');
  const card = await page.$eval('.open-match-card', node => node.textContent);
  for (const text of ['Fotbal', '18:00–20:00', 'Baza A · Teren <b>1</b>', '8 din 10 jucători', '2 locuri disponibile', '25 lei', 'Mediu', 'Ana P.']) assert.ok(card.includes(text), `card: ${text}`);
  assert.equal(await page.evaluate(() => !!document.querySelector('.open-match-card img:not(.open-match-photo), .open-match-card b') || window.pwned === 1), false, 'User text is never HTML');
  assert.equal(await page.$eval('.open-match-map', a => a.rel), 'noopener noreferrer');
  // The map, photo and venue come from the public court row.
  assert.equal(await page.$eval('.open-match-map', a => a.href), 'https://maps.app.goo.gl/court1');
  assert.equal(await page.$eval('.open-match-card img.open-match-photo', img => img.getAttribute('src')), PHOTO);
  assert.deepEqual(await page.evaluate(() => window.fromCalls.map(call => [call.table, call.ids])), [['terenuri', ['1']], ['baze_sportive', ['b1']]]);
  // Live count: a refresh with one more player only changes the numbers, in place.
  const before = await page.$('.open-match-card');
  await page.evaluate(() => { window.responses.list_open_matches = [{...window.responses.list_open_matches[0], joined: 2, spots_left: 1}]; return window.SpotivityOpenMatches.reload(); });
  assert.equal(await page.$eval('.open-match-card .open-match-spots', node => node.textContent), '1 loc disponibil');
  assert.equal(await page.$eval('.open-match-card .open-match-players', node => node.textContent), '9 din 10 jucători');
  assert.equal(await page.evaluate(node => node.isConnected, before), true, 'the card is updated, not redrawn');
  await page.evaluate(() => { window.responses.list_open_matches = [{...window.responses.list_open_matches[0], joined: 1, spots_left: 2}]; return window.SpotivityOpenMatches.reload(); });
  assert.equal(await page.$eval('.open-match-card .open-match-spots', node => node.textContent), '2 locuri disponibile');
  // GET reads never carry null arguments (they used to arrive as the text "null" and empty the list).
  assert.deepEqual(await page.evaluate(() => window.calls.find(call => call.name === 'list_open_matches').args), {p_limit: 100});
  assert.equal(await page.evaluate(() => window.nullGet || null), null);

  // "Detalii teren": photo, base, description, price, map; no way to write to the base staff.
  await page.click('.open-match-card .open-match-details');
  await page.waitForSelector('#modal-open-match-details .open-match-venue');
  const details = await page.textContent('#modal-open-match-details');
  for (const text of ['Baza <i>A</i>', 'Teren <b>1</b> · Fotbal', 'Reghin', 'Vestiare, dușuri, parcare', 'Tarif teren: 120 lei / oră', '25 lei de persoană', 'doar cine are rezervarea'])
   assert.ok(details.includes(text), `details: ${text}`);
  assert.equal(await page.$eval('#modal-open-match-details a.open-match-map', a => a.href), 'https://maps.app.goo.gl/court1');
  assert.equal(await page.$$eval('#modal-open-match-details img.open-match-photo', nodes => nodes.length), 1);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('#modal-open-match-details button')].some(node => /chat|mesaj/i.test(node.textContent))), false);
  assert.equal(await page.evaluate(() => !!document.querySelector('#modal-open-match-details b, #modal-open-match-details i')), false, 'Venue text is never HTML');
  await page.click('#modal-open-match-details button:has-text("Vezi baza sportivă")');
  assert.equal(await page.evaluate(() => window.openedBase), 'b1');
  assert.equal(await page.$eval('#modal-open-match-details', node => node.style.display), 'none');

  // Anonymous visitors are asked to sign in; nothing is called.
  await page.click('.open-match-join');
  assert.equal(await page.$eval('#modal-auth', node => node.style.display), 'flex');
  assert.equal(await page.evaluate(() => window.calls.some(call => call.name === 'join_open_match')), false);

  // Signed in: confirm (with the price and the 2-hour rule), then join.
  await page.evaluate(() => { window.ctx.state.user = {id: 'u1'}; });
  await page.click('.open-match-join');
  await page.waitForFunction(() => window.calls.some(call => call.name === 'join_open_match'));
  assert.match(dialogs.at(-1), /25 lei/); assert.match(dialogs.at(-1), /mai puțin de 2 ore/);
  assert.deepEqual(await page.evaluate(() => window.calls.find(call => call.name === 'join_open_match').args), {p_match_id: MATCH});

  // City and sport are filtered with the catalog's normalization ("Reghin." is Reghin).
  await page.evaluate(() => { window.responses.list_open_matches = [{...window.responses.list_open_matches[0], city: 'Reghin. '},
   {...window.responses.list_open_matches[0], id: 'own', city: 'Cluj', sport: 'Baschet', is_organizer: true}]; });
  await page.selectOption('#filtru-oras-global', 'Reghin'); await page.selectOption('#open-matches-sport', 'Fotbal');
  await page.waitForFunction(() => document.querySelectorAll('.open-match-card').length === 1 && !document.querySelector('.open-match-own'));
  await page.selectOption('#filtru-oras-global', 'Cluj');
  await page.waitForFunction(() => document.querySelector('[data-open-matches-empty]').hidden === false);
  // The organizer's own match is listed too, marked "Meciul tău" and without "Intru și eu".
  await page.selectOption('#open-matches-sport', '');
  await page.waitForSelector('.open-match-own');
  assert.equal(await page.$$eval('[data-open-matches-list] .open-match-card', nodes => nodes.length), 1);
  assert.equal(await page.$('[data-open-matches-list] .open-match-join'), null);
  assert.equal(await page.evaluate(() => window.calls.filter(call => call.name === 'list_open_matches').every(call => JSON.stringify(call.args) === '{"p_limit":100}')), true);
  await page.selectOption('#filtru-oras-global', 'ALL');
  await page.waitForFunction(() => document.querySelectorAll('[data-open-matches-list] .open-match-card').length === 2);

  // "Găsește meci" (three-line menu): the same list in a dialog; details open on top of it.
  await page.evaluate(() => window.SpotivityOpenMatches.openFind());
  await page.waitForFunction(() => document.querySelectorAll('#modal-open-matches-find .open-match-card').length === 2);
  assert.match(await page.textContent('#modal-open-matches-find'), /Meciul tău/);
  await page.selectOption('#modal-open-matches-find select', 'Baschet');
  await page.waitForFunction(() => document.querySelectorAll('#modal-open-matches-find .open-match-card').length === 1);
  await page.click('#modal-open-matches-find .open-match-details');
  await page.waitForSelector('#modal-open-match-details .open-match-venue');
  assert.equal(await page.evaluate(() => document.body.lastElementChild.id), 'modal-open-match-details');
  assert.match(await page.textContent('#modal-open-match-details'), /Ai rezervarea/);
  await page.keyboard.press('Escape');
  await page.click('#modal-open-matches-find .buton-inchidere');

  // A server error is translated, never shown raw.
  await page.evaluate(() => { window.responses.list_open_matches = [{...window.responses.list_open_matches[0], city: 'Reghin', sport: 'Fotbal', is_organizer: false}]; window.responses.join_open_match = new Error('open_match_banned private SQL detail'); window.openMatchesUi.reload(); });
  await page.waitForSelector('.open-match-join');
  await page.click('.open-match-join');
  await page.waitForFunction(() => document.querySelector('.open-match-card-status')?.textContent.includes('neprezentărilor'));
  assert.ok(!(await page.textContent('body')).includes('private SQL'));

  // "Caută jucători": live price preview and exact RPC arguments.
  await page.evaluate(() => window.SpotivityOpenMatches.openCreate('22222222-2222-4222-8222-222222222222', {total: 300, sport: 'Fotbal', court: 'Teren 1', when: 'Sâm 5 ian · 18:00 – 20:00'}));
  await page.fill('#modal-open-match-create input[type=number] >> nth=0', '6');
  await page.fill('#modal-open-match-create input[type=number] >> nth=1', '12');
  assert.match(await page.textContent('.open-match-preview'), /Mai trebuie 6 jucători · ≈ 25 lei de persoană/);
  await page.fill('#modal-open-match-create textarea', '  tricou alb  ');
  await page.click('.open-match-submit');
  await page.waitForFunction(() => window.calls.some(call => call.name === 'create_open_match'));
  assert.deepEqual(await page.evaluate(() => window.calls.find(call => call.name === 'create_open_match').args),
   {p_booking_id: '22222222-2222-4222-8222-222222222222', p_players_present: 6, p_players_total: 12, p_level: 'any', p_note: 'tricou alb'});

  // "Meciurile mele": ban banner, late-leave warning and contest form.
  await page.evaluate(() => document.getElementById('modal-open-match-create').spotivityDialog.close());
  await page.click('#btn-meciurile-mele');
  await page.waitForSelector('#modal-open-matches .open-match-standing strong');
  const mine = await page.textContent('#modal-open-matches');
  assert.match(mine, /Nu poți intra în meciuri deschise până la/);
  assert.ok(await page.$('#modal-open-matches .open-match-details'), 'Meciurile mele: Detalii teren'); assert.match(mine, /Ieșire cu mai puțin de 2 ore înainte/);
  await page.click('#modal-open-matches button:has-text("Ies din meci")');
  await page.waitForFunction(() => window.calls.some(call => call.name === 'leave_open_match'));
  assert.match(dialogs.at(-1), /NEPREZENTARE/);
  await page.click('#modal-open-matches button:has-text("Contestă")');
  await page.fill('#modal-open-matches textarea', 'Am fost acolo, am anunțat pe chat.');
  await page.click('#modal-open-matches button:has-text("Trimite contestația")');
  await page.waitForFunction(() => window.calls.some(call => call.name === 'contest_open_match_no_show'));

  // Chat (055): only members get the button; text is never HTML; send, mark read, delete, report; read-only after; forbidden for others.
  await page.evaluate(() => document.getElementById('modal-open-matches').spotivityDialog.close());
  await page.evaluate(({MATCH}) => {
   Object.assign(window.responses, {
    my_open_match_chats: [{match_id: MATCH, unread: 2, can_write: true}],
    open_match_chat: {match_id: MATCH, status: 'open', can_write: true, is_organizer: false, last_read_at: null, members: ['Ana P.', 'Ion I.'], messages: [
     {id: 'm1', created_at: '2030-01-04T10:00:00+00:00', author_name: 'Ana P.', is_me: false, is_organizer: true, deleted: false, body: '<img src=x onerror="window.pwned=2">Salut', can_delete: false, can_report: true},
     {id: 'm2', created_at: '2030-01-04T10:01:00+00:00', author_name: 'Ion I.', is_me: true, is_organizer: false, deleted: false, body: 'Vin', can_delete: true, can_report: false}]},
    send_open_match_message: {id: 'm3'}, mark_open_match_chat_read: {}, delete_open_match_message: {}, report_open_match_message: {},
    list_open_matches: [{...window.responses.list_open_matches[0], my_status: 'joined'}, {...window.responses.list_open_matches[0], id: 'other', my_status: null}]
   });
   return window.openMatchesUi.reload();
  }, {MATCH});
  await page.waitForFunction(() => document.querySelectorAll('[data-open-matches-list] .open-match-card').length === 2);
  assert.deepEqual(await page.$$eval('[data-open-matches-list] .open-match-chat-open', nodes => nodes.map(node => node.textContent)), ['💬 Chat meci (2 noi)'], 'Only the joined match has a chat');
  await page.click('[data-open-matches-list] .open-match-chat-open');
  await page.waitForSelector('#modal-open-match-chat .open-match-chat-message');
  const chatText = await page.textContent('#modal-open-match-chat');
  for (const text of ['În chat: Ana P. (organizator), Ion I.', 'Ana P. · organizator', 'Salut', 'Tu ·', 'Vin']) assert.ok(chatText.includes(text), `chat: ${text}`);
  assert.equal(await page.evaluate(() => !!document.querySelector('#modal-open-match-chat img') || window.pwned === 2), false, 'Chat text is never HTML');
  await page.waitForFunction(() => window.calls.some(call => call.name === 'mark_open_match_chat_read'));
  await page.waitForFunction(() => document.querySelector('[data-open-matches-list] .open-match-chat-open').textContent === '💬 Chat meci');
  await page.fill('#modal-open-match-chat .open-match-chat-input', '  Aduc mingea  ');
  await page.press('#modal-open-match-chat .open-match-chat-input', 'Enter');
  await page.waitForFunction(() => window.calls.some(call => call.name === 'send_open_match_message'));
  assert.deepEqual(await page.evaluate(() => window.calls.find(call => call.name === 'send_open_match_message').args), {p_match_id: MATCH, p_body: 'Aduc mingea'});
  assert.equal(await page.$eval('#modal-open-match-chat .open-match-chat-input', node => node.value), '');
  // A fast double Enter while the message is on its way sends it once (requestSubmit ignores the disabled button).
  await page.evaluate(() => { const rpc = window.db.rpc; window.db.rpc = async (name, ...rest) => {
   if (name === 'send_open_match_message') await new Promise(resolve => setTimeout(resolve, 300));
   return rpc(name, ...rest); }; });
  await page.fill('#modal-open-match-chat .open-match-chat-input', 'O singură dată');
  await page.press('#modal-open-match-chat .open-match-chat-input', 'Enter');
  await page.press('#modal-open-match-chat .open-match-chat-input', 'Enter');
  await page.waitForFunction(() => document.querySelector('#modal-open-match-chat .open-match-chat-input').value === '');
  assert.equal(await page.evaluate(() => window.calls.filter(call => call.name === 'send_open_match_message' && call.args.p_body === 'O singură dată').length), 1, 'Sent once');
  await page.click('#modal-open-match-chat .open-match-chat-delete');
  await page.waitForFunction(() => window.calls.some(call => call.name === 'delete_open_match_message'));
  assert.deepEqual(await page.evaluate(() => window.calls.find(call => call.name === 'delete_open_match_message').args), {p_message_id: 'm2'});
  await page.click('#modal-open-match-chat .open-match-chat-report');
  await page.waitForFunction(() => window.calls.some(call => call.name === 'report_open_match_message'));
  assert.deepEqual(await page.evaluate(() => window.calls.find(call => call.name === 'report_open_match_message').args), {p_message_id: 'm1'});
  // After the match: read-only, no form.
  await page.evaluate(({MATCH}) => { window.responses.open_match_chat = {...window.responses.open_match_chat, can_write: false, status: 'finished'};
   window.SpotivityOpenMatches.openChat({...window.responses.list_open_matches[0], id: MATCH}); }, {MATCH});
  await page.waitForFunction(() => document.querySelector('#modal-open-match-chat .open-match-chat-form').hidden === true);
  assert.match(await page.textContent('#modal-open-match-chat .open-match-chat-closed'), /doar citi/);
  // Not a member: the database refuses and the message is translated.
  await page.evaluate(() => { window.responses.open_match_chat = new Error('open_match_chat_forbidden private detail'); window.SpotivityOpenMatches.openChat(window.responses.list_open_matches[1]); });
  await page.waitForFunction(() => document.querySelector('#modal-open-match-chat .open-match-status').textContent.includes('doar pentru organizator'));
  assert.ok(!(await page.textContent('body')).includes('private detail'));
  assert.equal(await page.evaluate(() => window.calls.filter(call => call.name === 'open_match_chat').every(call => Object.keys(call.args).join() === 'p_match_id')), true);

  // Another account never sees the previous account's dialog.
  await page.evaluate(() => { window.ctx.state.user = {id: 'u2'}; window.dispatchEvent(new Event('spotivity:profile-user')); });
  assert.equal(await page.$eval('#modal-open-matches', node => node.style.display), 'none');
  assert.equal(await page.$eval('#modal-open-match-chat', node => node.style.display), 'none', 'The chat closes for another account');
  assert.equal(await page.$eval('#modal-open-matches .open-match-body', node => node.childElementCount), 0);
  assert.deepEqual(errors, []);
  // The menu entry exists and opens "Găsește meci".
  const html = readFileSync(join(__dirname, '../../index.html'), 'utf8'), home = readFileSync(join(__dirname, '../../js/home.js'), 'utf8');
  assert.match(html, /<button type="button" data-open-matches-target data-i18n="home_gaseste_meci"[^>]*>Găsește meci<\/button>/);
  assert.match(home, /\[data-open-matches-target\][\s\S]{0,200}SpotivityOpenMatches\?\.openFind\(\)/);
  console.log('open matches browser test passed');
 } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
