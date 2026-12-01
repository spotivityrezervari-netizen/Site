// Open matches UI (054) in Chromium with a stubbed RPC client: rendering,
// escaping, login prompt, join, create, "Meciurile mele", ban messages and
// identity changes. No hosted Supabase, bookings or email.
const {chromium} = require('playwright');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const assert = require('node:assert/strict');
const security = readFileSync(join(__dirname, '../../js/security.js'), 'utf8');
const source = readFileSync(join(__dirname, '../../js/open-matches.js'), 'utf8');
const MATCH = '11111111-2222-4333-8444-555555555555';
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
  await page.route('**/*', route => route.fulfill({status: 200, contentType: 'text/html', body: `<!doctype html><html><body>
   <select id="filtru-oras-global"><option value="ALL">Toate</option><option value="Reghin">Reghin</option></select>
   <section id="home-open-matches"><button id="btn-open-matches-mine" type="button">Meciurile mele</button>
    <select id="open-matches-sport"><option value="">Toate</option><option value="Fotbal">Fotbal</option></select>
    <div data-open-matches-list></div><p data-open-matches-empty hidden></p></section>
   <div id="modal-auth" style="display:none"></div><div id="modal-profil" style="display:none"></div>
   <button id="btn-meciurile-mele" type="button">Meciurile mele</button></body></html>`}));
  await page.goto('https://open-matches.example.test/');
  await page.addScriptTag({content: security});
  await page.evaluate(({match}) => {
   window.calls = []; window.responses = {
    list_open_matches: [match],
    join_open_match: {...match, my_status: 'joined', spots_left: 1},
    create_open_match: {...match, is_organizer: true},
    my_open_matches: {organized: [], joined: [{...match, my_status: 'joined', leave_is_late: true, players: ['Ion I.'], can_report: false, reported: false}], standing: {}},
    my_open_match_standing: {strikes: 3, limit: 3, tier: 1, banned_until: '2030-01-19T16:00:00+00:00', permanent: false, can_join: false,
     no_shows: [{id: 'n1', kind: 'late_leave', status: 'active', court_name: 'Teren 1', sport: 'Fotbal', starts_at: '2030-01-01T16:00:00+00:00', created_at: '2030-01-01T15:00:00+00:00', contest_text: '', resolution_note: '', resolved: false, can_contest: true}]}
   };
   window.db = {rpc: async (name, args) => {
    window.calls.push({name, args});
    const value = window.responses[name];
    if (value instanceof Error) return {data: null, error: value};
    return {data: value ?? null, error: null};
   }};
  }, {match});
  await page.addScriptTag({content: source});
  await page.evaluate(() => {
   window.ctx = {db: window.db, state: {user: null}};
   window.openMatchesUi = window.SpotivityModules.openMatches(window.ctx); window.openMatchesUi.mount();
  });
  await page.waitForSelector('.open-match-card');
  const card = await page.$eval('.open-match-card', node => node.textContent);
  for (const text of ['Fotbal', '18:00–20:00', 'Baza A · Teren <b>1</b>', '8 din 10 jucători', 'mai trebuie 2 jucători', '25 lei', 'Mediu', 'Ana P.']) assert.ok(card.includes(text), `card: ${text}`);
  assert.equal(await page.evaluate(() => !!document.querySelector('.open-match-card img') || window.pwned === 1), false, 'User text is never HTML');
  assert.equal(await page.$eval('.open-match-map', a => a.rel), 'noopener noreferrer');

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

  // City and sport filters are sent to the server.
  await page.selectOption('#filtru-oras-global', 'Reghin'); await page.selectOption('#open-matches-sport', 'Fotbal');
  await page.waitForFunction(() => window.calls.some(call => call.name === 'list_open_matches' && call.args.p_city === 'Reghin' && call.args.p_sport === 'Fotbal'));

  // A server error is translated, never shown raw.
  await page.evaluate(() => { window.responses.list_open_matches = [{...window.responses.list_open_matches[0]}]; window.responses.join_open_match = new Error('open_match_banned private SQL detail'); window.openMatchesUi.reload(); });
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
  assert.match(mine, /Nu poți intra în meciuri deschise până la/); assert.match(mine, /Ieșire cu mai puțin de 2 ore înainte/);
  await page.click('#modal-open-matches button:has-text("Ies din meci")');
  await page.waitForFunction(() => window.calls.some(call => call.name === 'leave_open_match'));
  assert.match(dialogs.at(-1), /NEPREZENTARE/);
  await page.click('#modal-open-matches button:has-text("Contestă")');
  await page.fill('#modal-open-matches textarea', 'Am fost acolo, am anunțat pe chat.');
  await page.click('#modal-open-matches button:has-text("Trimite contestația")');
  await page.waitForFunction(() => window.calls.some(call => call.name === 'contest_open_match_no_show'));

  // Another account never sees the previous account's dialog.
  await page.evaluate(() => { window.ctx.state.user = {id: 'u2'}; window.dispatchEvent(new Event('spotivity:profile-user')); });
  assert.equal(await page.$eval('#modal-open-matches', node => node.style.display), 'none');
  assert.equal(await page.$eval('#modal-open-matches .open-match-body', node => node.childElementCount), 0);
  assert.deepEqual(errors, []);
  console.log('open matches browser test passed');
 } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
