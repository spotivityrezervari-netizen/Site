const { test } = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

const template = import(pathToFileURL(path.join(__dirname, '../functions/_shared/transactional-mail.ts')).href);
const SITE = 'https://spotivity.ro/';
const LEGACY = 'https://spotivityrezervari-netizen.github.io/Site/Idee%20Site/';
const CANCEL = `${SITE}?cancel_booking=opaque-test-token&source=email`;
const booking = {
  id: 'booking-123', courtName: 'Terenul unu', sport: 'Fotbal', baseName: 'Baza Sportului',
  city: 'Cluj-Napoca', dayISO: '2026-10-25', hours: ['18:00–19:00', '19:00–20:00'],
  amountRON: 240, customerName: 'Ana Exemplu', customerEmail: 'ana@example.test', customerPhone: '+40 721 123 456',
};
function input(kind = 'booking_created_client', overrides = {}) {
  return { kind, recipient: { email: 'ana@example.test', name: 'Ana' }, booking, ...(kind === 'booking_created_client' ? { cancellationURL: CANCEL } : {}), ...overrides };
}

test('booking client confirmation has complete local date, multiple hours, amount and caller-provided cancellation link', async () => {
  const { renderTransactionalMail } = await template;
  const rendered = renderTransactionalMail(input());
  assert.deepEqual(rendered.to, { email: 'ana@example.test', name: 'Ana' });
  assert.match(rendered.subject, /Rezervare confirmată/);
  for (const value of ['Baza Sportului', 'Terenul unu', 'Fotbal', 'Cluj-Napoca', '25 octombrie 2026', '18:00 – 20:00', '240', 'booking-123']) {
    assert.ok(rendered.text.includes(value), `missing ${value}`);
    assert.ok(rendered.html.includes(value), `missing HTML ${value}`);
  }
  assert.match(rendered.html, /href="[^\"]*cancel_booking=opaque-test-token&amp;source=email"/);
  assert.ok(rendered.text.includes(CANCEL));
  assert.match(rendered.text, /deschide linkul și confirmă acțiunea/);
  assert.match(rendered.html, /width=device-width/);
  assert.match(rendered.html, /max-width:600px/);
  assert.match(rendered.html, /#101a14/);
  assert.match(rendered.html, /#d8b66a/);
});

test('owner reservation emails include customer contact but no cancellation credential', async () => {
  const { renderTransactionalMail } = await template;
  for (const kind of ['booking_created_owner', 'booking_cancelled_owner']) {
    const rendered = renderTransactionalMail(input(kind, { recipient: { email: 'owner@example.test' } }));
    for (const value of [booking.customerName, booking.customerEmail, booking.customerPhone]) assert.ok(rendered.text.includes(value));
    assert.ok(!rendered.html.includes('opaque-test-token'));
    assert.ok(!rendered.text.includes('Anulează rezervarea'));
    assert.match(rendered.html, kind === 'booking_created_owner' ? /Deschide în Panoul de Administrare/ : /Administrează rezervările/);
  }
});

test('cancellation confirmation has no stale cancellation button', async () => {
  const { renderTransactionalMail, LATE_CANCELLATION_POLICY_WARNING } = await template;
  const rendered = renderTransactionalMail(input('booking_cancelled_client'));
  assert.match(rendered.subject, /Rezervare anulată/);
  assert.match(rendered.text, /Anularea rezervării/);
  assert.ok(!rendered.html.includes('Anulează rezervarea'));
  assert.ok(!rendered.text.includes(booking.customerPhone));
  assert.match(rendered.text, /Găsește un teren/);
  assert.ok(rendered.html.includes(LATE_CANCELLATION_POLICY_WARNING));
  assert.ok(rendered.text.includes(LATE_CANCELLATION_POLICY_WARNING));
  assert.ok(!rendered.subject.includes('târzie'));
  assert.ok(!rendered.text.includes('Anulări târzii în total'));
});

test('late client cancellation shows the frozen cumulative occurrence and exact policy in both alternatives', async () => {
  const { renderTransactionalMail, LATE_CANCELLATION_POLICY_WARNING } = await template;
  for (const count of [1, 3, 4, 12]) {
    const rendered = renderTransactionalMail(input('booking_cancelled_client', { lateCancellation: { totalCount: count }, booking: { ...booking, mapsURL: 'https://maps.app.goo.gl/exampleMap9' } }));
    assert.match(rendered.subject, /^Anulare târzie: Terenul unu · Spotivity$/);
    const occurrence = count === 1 ? 'prima anulare târzie' : `a ${count}-a anulare târzie`;
    for (const content of [rendered.html, rendered.text]) {
      for (const value of [occurrence, LATE_CANCELLATION_POLICY_WARNING, booking.courtName, '25 octombrie 2026', '18:00–19:00', '19:00–20:00', 'mai puțin de o oră', 'Găsește un teren', 'suport@spotivity.ro']) assert.ok(content.includes(value), `${count}: missing ${value}`);
      assert.ok(!content.includes('contul a fost închis'));
      assert.ok(!content.includes('neprezentarea cu numărul'));
    }
    assert.ok(rendered.text.includes(`Anulări târzii în total: ${count}`));
    assert.ok(links(rendered.html).includes('https://maps.app.goo.gl/exampleMap9'));
    assert.ok(links(rendered.html).includes(`${SITE}#spotivity-action=account`));
    assert.ok(!rendered.html.includes('Anulează rezervarea'));
    assert.ok(!rendered.text.includes('opaque-test-token'));
  }
});

test('late partial cancellation keeps the remaining hours separate from the cancelled event', async () => {
  const { renderTransactionalMail } = await template;
  const rendered = renderTransactionalMail(input('booking_cancelled_client', { lateCancellation: { totalCount: 2 }, booking: { ...booking, hours: ['19:00–20:00'], remainingHours: ['18:00–19:00'], amountRON: 120 } }));
  assert.match(rendered.subject, /^Anulare târzie:/);
  for (const content of [rendered.html, rendered.text]) {
    assert.ok(content.includes('Anulare târzie a unei părți din rezervare'));
    assert.ok(content.includes('Orele păstrate în rezervare: 18:00–19:00'));
    assert.ok(content.includes('a 2-a anulare târzie'));
  }
  assert.match(rendered.text, /Ore: 19:00–20:00/);
});

test('malformed late metadata is rejected and cannot silently produce a normal or zero-count notice', async () => {
  const { renderTransactionalMail } = await template;
  for (const lateCancellation of [undefined, null, {}, [], { totalCount: 0 }, { totalCount: -1 }, { totalCount: 1.5 }, { totalCount: '2' }, { totalCount: NaN }, { totalCount: Infinity }, { totalCount: Number.MAX_SAFE_INTEGER + 1 }]) {
    assert.throws(() => renderTransactionalMail(input('booking_cancelled_client', { lateCancellation })), TypeError);
  }
  for (const kind of ['booking_created_client', 'booking_created_owner', 'booking_cancelled_owner']) {
    assert.throws(() => renderTransactionalMail(input(kind, { lateCancellation: { totalCount: 1 } })), TypeError);
  }
});

test('late cancellation preserves escaping, header safety and safe links', async () => {
  const { renderTransactionalMail } = await template;
  const rendered = renderTransactionalMail(input('booking_cancelled_client', { lateCancellation: { totalCount: 4 }, recipient: { email: 'ana@example.test', name: '<Ana>' }, booking: { ...booking, courtName: '<svg onload="attack()">\r\nBcc: outsider@example.test', mapsURL: 'https://evil.example/maps' } }));
  assert.ok(!/[\r\n\u2028\u2029]/.test(rendered.subject));
  assert.ok(rendered.html.includes('&lt;svg onload=&quot;attack()&quot;&gt;'));
  assert.ok(rendered.html.includes('&lt;Ana&gt;'));
  assert.ok(!rendered.html.includes('<svg'));
  assert.ok(rendered.text.includes('<svg onload="attack()">'));
  assert.ok(!rendered.html.includes('https://evil.example/maps'));
});

test('partial cancellation names cancelled hours and explicitly preserves the other booked hours', async () => {
  const { renderTransactionalMail } = await template;
  const rendered = renderTransactionalMail(input('booking_cancelled_client', { booking: { ...booking, hours: ['19:00–20:00'], remainingHours: ['18:00–19:00'], amountRON: 120 } }));
  assert.match(rendered.html,/O parte din rezervare a fost anulată/);
  assert.match(rendered.text,/Orele păstrate în rezervare: 18:00–19:00/);
  assert.match(rendered.text,/Ore: 19:00–20:00/);
});

test('chat email escapes previews and preserves readable plaintext without credentials', async () => {
  const { renderTransactionalMail } = await template;
  const rendered = renderTransactionalMail({ kind: 'chat_owner', recipient: { email: 'owner@example.test' }, chat: { courtName: '<Teren & "unu">', customerName: '<Ana>', preview: '<img src=x onerror="attack()"> & Salut!\nAș dori o informație.' }, password: 'must-not-be-rendered', access_token: 'secret-token-ignored' });
  assert.ok(rendered.html.includes('&lt;img src=x onerror=&quot;attack()&quot;&gt; &amp; Salut!'));
  assert.equal((rendered.html.match(/<img /g)||[]).length, 1);
  assert.ok(rendered.html.includes('assets/imagini/spotivity-96.png'));
  assert.ok(!rendered.html.includes('<img src=x'));
  assert.ok(rendered.text.includes('<img src=x onerror="attack()"> & Salut! Aș dori o informație.'));
  assert.match(rendered.text, /Deschide conversațiile/);
  assert.ok(!JSON.stringify(rendered).includes('must-not-be-rendered'));
  assert.ok(!JSON.stringify(rendered).includes('secret-token-ignored'));
});

test('all booking HTML fields and greeting are escaped and subject cannot inject mail headers', async () => {
  const { renderTransactionalMail } = await template;
  const payload = '<svg onload="attack()"> & \'q\'';
  const rendered = renderTransactionalMail(input('booking_created_owner', {
    recipient: { email: 'owner@example.test', name: payload },
    booking: { ...booking, courtName: `${payload}\r\nBcc: outsider@example.test`, customerName: payload, customerEmail: payload, customerPhone: payload, city: payload, baseName: payload, sport: payload, id: payload, hours: [payload] },
  }));
  assert.ok(!/[\r\n\u2028\u2029]/.test(rendered.subject));
  assert.ok(!rendered.html.includes('<svg'));
  assert.ok(rendered.html.includes('&lt;svg onload=&quot;attack()&quot;&gt; &amp; &#39;q&#39;'));
  assert.ok(rendered.text.includes(payload));
  assert.ok(rendered.html.includes('Bcc: outsider@example.test'));
});

test('email links reject outside origins, protocols, sibling paths and traversal', async () => {
  const { renderTransactionalMail, validateTransactionalURL } = await template;
  for (const bad of [
    'https://evil.example/Site/Idee%20Site/', 'http://spotivityrezervari-netizen.github.io/Site/Idee%20Site/',
    'javascript:alert(1)', '//spotivityrezervari-netizen.github.io/Site/Idee%20Site/',
    'https://spotivityrezervari-netizen.github.io.evil.example/Site/Idee%20Site/',
    'https://user:password@spotivityrezervari-netizen.github.io/Site/Idee%20Site/',
    'https://spotivityrezervari-netizen.github.io/Site/Idee%20Site-evil/',
    `${SITE}../admin.html`, `${SITE}%2e%2e/admin.html`, `${SITE}%2f..%2fother`,
    `${SITE}%5c..%5cother`, `${SITE}%00other`, `${SITE}?token=x\r\nBcc:evil@example.test`,
  ]) {
    assert.throws(() => validateTransactionalURL(bad), TypeError, bad);
    assert.throws(() => renderTransactionalMail(input('booking_created_client', { cancellationURL: bad })), TypeError, bad);
    assert.throws(() => renderTransactionalMail(input('booking_created_owner', { siteURL: bad })), TypeError, bad);
  }
  assert.equal(validateTransactionalURL(`${SITE}index.html?mode=profile#chat`), `${SITE}index.html?mode=profile#chat`);
});

test('cancellation credential stays exclusive to client creation email and is never generated', async () => {
  const { renderTransactionalMail } = await template;
  assert.throws(() => renderTransactionalMail(input('booking_created_client', { cancellationURL: undefined })), TypeError);
  for (const kind of ['booking_created_owner', 'booking_cancelled_owner', 'booking_cancelled_client']) {
    assert.throws(() => renderTransactionalMail(input(kind, { cancellationURL: CANCEL })), TypeError);
  }
  assert.throws(() => renderTransactionalMail({ kind: 'chat_owner', recipient: { email: 'owner@example.test' }, chat: { courtName: 'Teren', customerName: 'Ana', preview: 'Salut' }, cancellationURL: CANCEL }), TypeError);
});

test('local calendar dates do not shift at daylight saving transitions or leap days', async () => {
  const { renderTransactionalMail } = await template;
  for (const [dayISO, expected] of [['2026-03-29', '29 martie 2026'], ['2026-10-25', '25 octombrie 2026'], ['2028-02-29', '29 februarie 2028'], ['2027-01-01', '1 ianuarie 2027']]) {
    assert.ok(renderTransactionalMail(input('booking_created_owner', { booking: { ...booking, dayISO } })).text.includes(expected));
  }
  for (const dayISO of ['2026-02-29', '2026-13-01', '2026-10-25T23:00:00Z', '2026-00-10', '2026-04-31']) {
    assert.throws(() => renderTransactionalMail(input('booking_created_owner', { booking: { ...booking, dayISO } })), TypeError);
  }
});

test('recipient and booking constraints prevent malformed mail delivery metadata', async () => {
  const { renderTransactionalMail } = await template;
  for (const email of ['x@example.test\r\nBcc:secret@example.test', 'Ana <ana@example.test>', 'no-at-sign', '']) {
    assert.throws(() => renderTransactionalMail(input('booking_created_owner', { recipient: { email } })), TypeError);
  }
  for (const change of [{ hours: [] }, { hours: [''] }, { amountRON: NaN }, { amountRON: -1 }, { amountRON: Infinity }]) {
    assert.throws(() => renderTransactionalMail(input('booking_created_owner', { booking: { ...booking, ...change } })), TypeError);
  }
  assert.throws(() => renderTransactionalMail(input('not-a-kind')), TypeError);
});

function links(html) {
  return [...html.matchAll(/href="([^"]+)"/g)].map(match => match[1].replace(/&amp;/g, '&'));
}

test('client model has secure view/cancel actions, maps, calendar and a real Romanian deadline', async () => {
  const { renderTransactionalMail } = await template;
  const id = '734cd157-5baa-4d5f-93d7-6bb6e8155b59';
  const cancel = `${SITE}#anulare-rezervare=${id}&token=client-only-opaque`;
  const mail = renderTransactionalMail(input('booking_created_client', {
    booking: { ...booking, id, dayISO: '2026-10-20', hours: ['15:00–16:00', '16:00–17:00'], cancellationDeadlineISO: '2026-10-20T12:00:00Z', mapsURL: 'https://www.google.com/maps/search/?api=1&query=Complex+XYZ', paymentMethods: 'cash_card' },
    cancellationURL: cancel,
  }));
  for (const text of ['Confirmare oficială a rezervării tale', '15:00 – 17:00', '15:00, 20 octombrie 2026', 'cash sau cu cardul', 'Adaugă în Calendar', 'Vezi rezervarea', 'Chat cu baza sportivă', '15 minute', 'suport@spotivity.ro']) assert.ok(mail.text.includes(text), text);
  const urls = links(mail.html);
  const calendar = new URL(urls.find(url => url.startsWith('https://calendar.google.com/')));
  assert.equal(calendar.searchParams.get('dates'), '20261020T150000/20261020T170000');
  assert.equal(calendar.searchParams.get('ctz'), 'Europe/Bucharest');
  assert.equal(calendar.searchParams.has('add'), false, 'No client email becomes a calendar attendee');
  assert.ok(!calendar.href.includes('client-only-opaque'));
  assert.ok(!calendar.href.includes('ana%40'));
  assert.ok(urls.includes('https://www.google.com/maps/search/?api=1&query=Complex+XYZ'));
  assert.ok(urls.includes(`${SITE}#token=client-only-opaque&rezervare=${id}`));
  assert.ok(urls.includes(cancel));
  for (const url of urls.filter(url => url.includes('client-only-opaque'))) assert.ok(url.startsWith(SITE) && (url.includes('rezervare=') || url.includes('anulare-rezervare=')));
  assert.ok(!urls.some(url => url.includes('spotivity-action=chat') && url.includes('token=')));
});

test('calendar handles midnight and date rollover without combining nonconsecutive intervals', async () => {
  const { renderTransactionalMail } = await template;
  for (const [dayISO, expectedEnd] of [['2026-12-31', '20270101T000000'], ['2028-02-29', '20280301T000000'], ['2026-10-25', '20261026T000000']]) {
    const mail = renderTransactionalMail(input('booking_created_client', { booking: { ...booking, dayISO, hours: ['23:00–00:00'] } }));
    const url = new URL(links(mail.html).find(url => url.startsWith('https://calendar.google.com/')));
    assert.equal(url.searchParams.get('dates'), `${dayISO.replaceAll('-', '')}T230000/${expectedEnd}`);
    assert.ok(mail.text.includes('23:00 – 24:00'));
  }
  const mail = renderTransactionalMail(input('booking_created_client', { booking: { ...booking, hours: ['15:00–16:00', '18:00–19:00'] } }));
  assert.ok(mail.text.includes('15:00–16:00, 18:00–19:00'));
  assert.ok(!links(mail.html).some(url => url.startsWith('https://calendar.google.com/')), 'Do not create a continuous calendar slot across a gap');
});

test('owner contact shortcuts and app actions do not contain the client cancellation capability', async () => {
  const { renderTransactionalMail } = await template;
  const mail = renderTransactionalMail(input('booking_created_owner'));
  const urls = links(mail.html);
  assert.ok(urls.includes('tel:+40721123456'));
  assert.ok(urls.includes('mailto:ana%40example.test'));
  for (const action of ['admin','reservation','chat']) assert.ok(urls.some(url => url.includes(`spotivity-action=${action}`) && url.includes('booking=booking-123')));
  assert.ok(!urls.some(url => url.includes('token=') || url.includes('anulare-rezervare') || url.startsWith('https://calendar.google.com/')));
  const unsafe = renderTransactionalMail(input('booking_created_owner', { booking: { ...booking, customerPhone: '+40721" onclick="bad()', customerEmail: 'x@example.test?subject=attack\r\nBcc:evil@example.test' } }));
  assert.ok(!links(unsafe.html).some(url => url.startsWith('tel:')));
  assert.ok(!links(unsafe.html).some(url => url.startsWith('mailto:') && url !== 'mailto:suport@spotivity.ro'));
});

test('maps only links approved HTTPS Google Maps hosts and never creates a misleading arbitrary link', async () => {
  const { renderTransactionalMail } = await template;
  for (const url of ['https://maps.app.goo.gl/exampleMap9', 'https://maps.google.ro/?q=test', 'https://google.ro/maps?q=test', 'https://goo.gl/maps/exampleMap9']) {
    assert.ok(links(renderTransactionalMail(input('booking_created_owner', { booking: { ...booking, mapsURL: url } })).html).includes(url));
  }
  for (const url of ['javascript:alert(1)', 'https://evil.example/maps', 'https://google.com.evil.example/maps', 'https://google.com/not-maps', 'https://user:password@google.com/maps', 'http://google.com/maps']) {
    const mail = renderTransactionalMail(input('booking_created_owner', { booking: { ...booking, mapsURL: url } }));
    assert.ok(!links(mail.html).includes(url));
    assert.ok(!mail.html.includes(url), 'Unsafe map is neither linked nor printed');
  }
});

test('welcome email uses the first name, support contact and functional account/site actions without booking data', async () => {
  const { renderTransactionalMail } = await template;
  const mail = renderTransactionalMail({ kind: 'account_welcome', recipient: { email: 'ana@example.test', name: 'Ana Exemplu' }, firstName: 'Ana' });
  for (const text of ['Contul tău este înregistrat. Hai la sport!', 'Salut, Ana!', 'Alege un teren', 'Accesează contul', 'Ne vedem pe teren', 'suport@spotivity.ro', 'Dacă nu ai creat tu contul']) assert.ok(mail.text.includes(text), text);
  const urls = links(mail.html);
  assert.ok(urls.includes(SITE)); assert.ok(urls.includes(`${SITE}#spotivity-action=account`));
  assert.ok(!mail.html.includes('Cod rezervare'));
  assert.ok(!mail.text.includes('token='));
  const escaped = renderTransactionalMail({ kind: 'account_welcome', recipient: { email: 'ana@example.test' }, firstName: '<img src=x onerror="bad()">' });
  assert.equal((escaped.html.match(/<img /g) || []).length, 1, 'Only the trusted logo image is present');
  assert.ok(escaped.html.includes('&lt;img src=x onerror=&quot;bad()&quot;&gt;'));
  assert.throws(() => renderTransactionalMail({ kind: 'account_welcome', recipient: { email: 'ana@example.test' }, cancellationURL: CANCEL }), TypeError);
});

test('payment copy follows the confirmed default and explicit alternatives; missing deadlines never invent a cutoff', async () => {
  const { renderTransactionalMail } = await template;
  const mail = renderTransactionalMail(input());
  assert.ok(mail.text.includes('cash sau cu cardul'));
  assert.ok(!renderTransactionalMail(input('booking_created_client', { booking: { ...booking, paymentMethods: 'at_location' } })).text.includes('cash sau cu cardul'));
  assert.ok(!mail.text.includes('Termen de anulare comunicat'));
  assert.ok(mail.text.includes('Poți anula orele nefinalizate din rezervare'));
  assert.ok(!mail.text.includes('înainte de începerea rezervării'));
  assert.ok(mail.text.includes('Anulările cu mai puțin de o oră înainte sunt înregistrate pentru verificare'));
  assert.ok(!mail.text.includes('restricționat'));
  assert.ok(mail.text.includes('Rezervările finalizate nu pot fi anulate'));
  assert.throws(() => renderTransactionalMail(input('booking_created_client', { booking: { ...booking, cancellationDeadlineISO: 'whenever' } })), TypeError);
});

test('client chat uses the shared Spotivity model and an authenticated message reference without contact details', async () => {
  const { renderTransactionalMail } = await template;
  for (const messageID of ['42', '734cd157-5baa-4d5f-93d7-6bb6e8155b59']) {
    const mail = renderTransactionalMail({ kind: 'chat_client', recipient: { email: 'ana@example.test', name: 'Ana' }, chat: { courtName: 'Teren Acoperit #2', baseName: 'Complex Sportiv XYZ', customerName: 'Ana', preview: 'Vestiarul este disponibil. Te așteptăm la teren.', messageID } });
    for (const copy of ['Salut, Ana!', 'Ai un mesaj nou de la baza sportivă', 'Complex Sportiv XYZ', 'Teren Acoperit #2', 'Deschide conversația', 'suport@spotivity.ro']) assert.ok(mail.text.includes(copy), copy);
    const urls = links(mail.html);
    assert.ok(urls.includes(`${SITE}#spotivity-action=chat&message=${messageID}`));
    assert.ok(!urls.some(url => url.includes('ana%40') || url.includes('token=') || url.includes('anulare-rezervare')));
    assert.ok(!mail.text.includes('Cod rezervare'));
    assert.ok(!/\p{Extended_Pictographic}/u.test(mail.subject + mail.text));
    assert.match(mail.html, /#101a14/); assert.match(mail.html, /#d8b66a/); assert.match(mail.html, /max-width:600px/);
  }
});

test('client chat escapes user content, limits preview and never turns an unsafe message reference into an action', async () => {
  const { renderTransactionalMail } = await template;
  const mail = renderTransactionalMail({ kind: 'chat_client', recipient: { email: 'ana@example.test', name: '<Ana>' }, chat: { courtName: '<Teren>', baseName: 'Complex\r\nBcc: other@example.test', customerName: 'not rendered', preview: '<img src=x onerror="attack()">' + 'a'.repeat(1000), messageID: '42&token=untrusted' }, password: 'not-rendered-password', access_token: 'not-rendered-token' });
  assert.ok(!/[\r\n\u2028\u2029]/.test(mail.subject));
  assert.ok(mail.html.includes('&lt;img src=x onerror=&quot;attack()&quot;&gt;'));
  assert.equal((mail.html.match(/<img /g) || []).length, 1);
  assert.ok(!mail.html.includes('a'.repeat(601)));
  assert.ok(!mail.html.includes('42&amp;token=untrusted'));
  assert.ok(links(mail.html).includes(`${SITE}#spotivity-action=account`));
  assert.ok(!JSON.stringify(mail).includes('not-rendered-password'));
  assert.ok(!JSON.stringify(mail).includes('not-rendered-token'));
  assert.throws(() => renderTransactionalMail({ kind: 'chat_client', recipient: { email: 'ana@example.test' }, chat: { courtName: 'Teren', customerName: 'Ana', preview: 'Salut', messageID: '42' }, cancellationURL: CANCEL }), TypeError);
});

test('full client cancellation is a receipt and never asks for payment or a repeated cancellation', async () => {
  const { renderTransactionalMail } = await template;
  const mail = renderTransactionalMail(input('booking_cancelled_client'));
  for (const text of ['Rezervarea ta a fost anulată', 'Baza Sportului', 'Terenul unu', '25 octombrie 2026', '18:00–19:00, 19:00–20:00', 'Valoarea orelor anulate: 240 lei', 'Găsește un teren', 'Accesează contul', 'Ne vedem pe teren']) assert.ok(mail.text.includes(text), text);
  assert.ok(mail.html.includes('nu reprezintă o solicitare de plată'));
  assert.ok(!mail.text.includes('Total de achitat'));
  assert.ok(!mail.text.includes('cash sau'));
  assert.ok(!mail.text.includes('Anulează rezervarea'));
  assert.ok(!links(mail.html).some(url => url.includes('anulare-rezervare') || url.startsWith('https://calendar.google.com/')));
  assert.ok(links(mail.html).includes(`${SITE}#spotivity-action=account`));
});

test('partial client cancellation clearly preserves the remaining booking without changing the owner model', async () => {
  const { renderTransactionalMail } = await template;
  const mail = renderTransactionalMail(input('booking_cancelled_client', { booking: { ...booking, hours: ['19:00–20:00'], remainingHours: ['18:00–19:00'], amountRON: 120 } }));
  assert.ok(mail.text.includes('Orele păstrate în rezervare: 18:00–19:00'));
  assert.ok(mail.text.includes('Restul rezervării tale rămâne neschimbat'));
  assert.ok(mail.html.includes('Orele păstrate în rezervare rămân confirmate'));
  assert.ok(mail.text.includes('Valoarea orelor anulate: 120 lei'));
  assert.ok(!mail.text.includes('Total de achitat'));
  const owner = renderTransactionalMail(input('booking_cancelled_owner', { recipient: { email: 'owner@example.test' } }));
  assert.ok(owner.text.includes('Administrează rezervările'));
  assert.ok(!owner.text.includes('Ne vedem pe teren'));
  assert.ok(!owner.text.includes('Accesează contul'));
});

test('all four client emails share the logo, palette and contact and contain no decorative emoji', async () => {
  const { renderTransactionalMail } = await template;
  const mails = [renderTransactionalMail(input()), renderTransactionalMail(input('booking_cancelled_client')), renderTransactionalMail({ kind: 'account_welcome', recipient: { email: 'ana@example.test', name: 'Ana Exemplu' }, firstName: 'Ana' }), renderTransactionalMail({ kind: 'chat_client', recipient: { email: 'ana@example.test', name: 'Ana' }, chat: { courtName: 'Teren', baseName: 'Baza Sportului', customerName: 'Ana', preview: 'Te așteptăm la teren.', messageID: '42' } })];
  for (const mail of mails) {
    assert.ok(mail.html.includes('assets/imagini/spotivity-96.png'));
    assert.match(mail.html, /#101a14/); assert.match(mail.html, /#d8b66a/);
    assert.ok(mail.text.includes('suport@spotivity.ro'));
    assert.ok(!/\p{Extended_Pictographic}/u.test(mail.subject + mail.text));
  }
});


test('new default emails use spotivity.ro while secure legacy cancellation links remain valid', async () => {
  const {renderTransactionalMail,validateTransactionalURL,TRANSACTIONAL_SITE_URL}=await template;
  assert.equal(TRANSACTIONAL_SITE_URL,SITE);
  for(const origin of ['https://spotivity.ro/','https://www.spotivity.ro/']) {
    assert.equal(validateTransactionalURL(origin),origin);
    const mail=renderTransactionalMail(input('booking_created_client',{siteURL:origin,cancellationURL:`${origin}#anulare-rezervare=old-id&token=opaque`}));
    assert.ok(mail.html.includes(`${origin}assets/imagini/spotivity-96.png`));
  }
  const cancel=`${LEGACY}#anulare-rezervare=old-id&token=opaque`;
  assert.equal(validateTransactionalURL(cancel),cancel);
  const mail=renderTransactionalMail(input('booking_created_client',{cancellationURL:cancel}));
  assert.ok(links(mail.html).includes(cancel));
  assert.ok(links(mail.html).includes(`${SITE}#spotivity-action=chat&booking=booking-123`));
  const calendar=new URL(links(mail.html).find(url=>url.startsWith('https://calendar.google.com/')));
  assert.ok(calendar.searchParams.get('details').endsWith(SITE));
  assert.ok(!calendar.searchParams.get('details').includes('/Site/Idee'));
  for(const bad of ['https://spotivity.ro.evil.test/','https://evilspotivity.ro/','https://spotivity.ro@evil.test/','https://evil.test@spotivity.ro/','http://spotivity.ro/','https://spotivity.ro:8443/','https://www.spotivity.ro.evil.test/',`${LEGACY}../other/`,`${SITE}%2e%2e/index.html`]) assert.throws(()=>validateTransactionalURL(bad),TypeError,bad);
});

test('open match emails: every event renders, escapes input and explains bans', async () => {
  const { renderTransactionalMail, OPEN_MATCH_BAN_RULE } = await template;
  const base = { id: '11111111-2222-4333-8444-555555555555', sport: 'Fotbal', courtName: 'Terenul <b>1</b>', baseName: 'Baza Sportului', city: 'Cluj-Napoca',
    mapsURL: 'https://maps.app.goo.gl/abcDEF123', dayISO: '2026-12-05', startTime: '18:00', endTime: '20:00', pricePerPlayer: 25.5, playersTotal: 10, spotsLeft: 2, playerName: 'Ion I.' };
  const render = openMatch => renderTransactionalMail({ kind: 'open_match', recipient: { email: 'ana@example.test', name: 'Ana P.' }, openMatch });
  for (const [event, subject] of [['match_full', /Meci complet/], ['player_left', /Un loc s-a eliberat/], ['match_cancelled', /Meci anulat/], ['player_removed', /Modificare meci/]]) {
    const mail = render({ ...base, event });
    assert.match(mail.subject, subject);
    for (const value of ['Baza Sportului', '5 decembrie 2026', '18:00 – 20:00', '25,5 lei']) assert.ok(mail.text.includes(value), `${event}: ${value}`);
    assert.ok(mail.html.includes('Terenul &lt;b&gt;1&lt;/b&gt;')); assert.ok(!mail.html.includes('<b>1</b>'));
    assert.ok(mail.text.includes('spotivity-action=open-matches'));
  }
  assert.ok(render({ ...base, event: 'player_left' }).text.includes('Locuri libere: 2'));
  assert.ok(render({ ...base, event: 'player_removed' }).text.includes('Nu ești penalizat'));
  const standing = { strikes: 3, limit: 3, tier: 1, banned_until: '2026-12-19T18:00:00.123+00:00', permanent: false };
  const banned = render({ ...base, event: 'no_show', noShowKind: 'late_leave', standing });
  assert.ok(banned.text.includes('mai puțin de 2 ore')); assert.ok(banned.text.includes(OPEN_MATCH_BAN_RULE));
  assert.ok(banned.text.includes('până la 20:00, 19 decembrie 2026')); assert.ok(banned.text.includes('Rezervările la terenuri nu sunt afectate.'));
  const permanent = render({ ...base, event: 'no_show', noShowKind: 'organizer_no_show', standing: { ...standing, tier: 2, banned_until: null, permanent: true } });
  assert.ok(permanent.text.includes('interdicție permanentă')); assert.ok(permanent.text.includes('organizat de tine'));
  const chat = render({ ...base, event: 'chat_message', unreadCount: 1, messagePreview: 'Vin cu <b>mingea</b>' });
  assert.match(chat.subject, /Mesaj nou de la Ion I./); assert.ok(chat.text.includes('Ion I.: Vin cu <b>mingea</b>'));
  assert.ok(chat.html.includes('Vin cu &lt;b&gt;mingea&lt;/b&gt;')); assert.ok(!chat.html.includes('<b>mingea</b>'));
  assert.ok(chat.text.includes('spotivity-action=open-matches')); assert.ok(chat.text.includes('cel mult un email la 30 de minute'));
  assert.ok(render({ ...base, event: 'chat_message', unreadCount: 3, messagePreview: 'Hai' }).text.includes('Ai 3 mesaje necitite'));
  for (const broken of [{ event: 'chat_message' }, { event: 'chat_message', unreadCount: 0, messagePreview: 'x' }, { event: 'chat_message', unreadCount: 1, messagePreview: '  ' }])
    assert.throws(() => render({ ...base, ...broken }), TypeError);
  for (const broken of [{ event: 'other' }, { startTime: '25:00' }, { pricePerPlayer: -1 }, { playersTotal: 1 }, { event: 'no_show' }, { event: 'no_show', noShowKind: 'no_show', standing: { ...standing, limit: 5 } }])
    assert.throws(() => render({ ...base, event: 'match_full', ...broken }), TypeError);
});

test('waiting list email (059): free hours, date, price, the booking link and why it was received', async () => {
  const { renderTransactionalMail } = await template;
  const waitlist = { entryId: '22222222-3333-4444-8555-666666666666', courtId: '7', courtName: 'Terenul <b>2</b>', sport: 'Tenis', baseName: 'Baza Sportului',
    city: 'Cluj-Napoca', mapsURL: 'https://maps.app.goo.gl/abcDEF123', dayISO: '2026-12-20', hours: ['19:00', '18:00'], pricePerHour: 120.5 };
  const render = (value, siteURL) => renderTransactionalMail({ kind: 'booking_waitlist', recipient: { email: 'ana@example.test', name: 'Ana' }, waitlist: value, ...(siteURL ? { siteURL } : {}) });
  const mail = render(waitlist);
  assert.match(mail.subject, /^S-au eliberat orele 18:00–20:00 la Terenul <b>2<\/b> · Spotivity$/);
  assert.ok(mail.text.includes('S-au eliberat orele pe care le așteptai'));
  for (const value of ['Orele libere: 18:00–20:00', 'primul care le rezervă', '20 decembrie 2026', 'Baza Sportului', 'Cluj-Napoca', 'Tenis', '120,5 lei / oră',
    'Lista de așteptare', 'https://spotivity.ro/#spotivity-action=waitlist&entry=22222222-3333-4444-8555-666666666666'])
    assert.ok(mail.text.includes(value), `missing ${value}`);
  assert.ok(mail.html.includes('Terenul &lt;b&gt;2&lt;/b&gt;')); assert.ok(!mail.html.includes('<b>2</b>'));
  assert.ok(mail.html.includes('Rezervă acum')); assert.ok(mail.html.includes('https://maps.app.goo.gl/abcDEF123'));
  const one = render({ ...waitlist, hours: ['18:00'], mapsURL: 'javascript:alert(1)' });
  assert.match(one.subject, /^S-a eliberat ora 18:00–19:00 la/); assert.ok(one.text.includes('Ora liberă: 18:00–19:00')); assert.ok(one.text.includes('primul care o rezervă'));
  // consecutive hours merge, separate ones stay apart
  assert.match(render({ ...waitlist, hours: ['21:00', '17:00', '18:00'] }).subject, /orele 17:00–19:00, 21:00–22:00 la/);
  assert.ok(!one.html.includes('javascript:'));
  const legacy = render(waitlist, 'https://spotivityrezervari-netizen.github.io/Site/Idee%20Site/');
  assert.ok(legacy.text.includes('https://spotivityrezervari-netizen.github.io/Site/Idee%20Site/#spotivity-action=waitlist&entry='));
  for (const broken of [{ entryId: 'x' }, { hours: [] }, { hours: ['18:30'] }, { hours: ['18:00', '18:00'] }, { pricePerHour: -1 }, { pricePerHour: NaN }, { courtName: '  ' }, { dayISO: '2026-13-01' }])
    assert.throws(() => render({ ...waitlist, ...broken }), TypeError);
  assert.throws(() => renderTransactionalMail({ kind: 'booking_waitlist', recipient: { email: 'ana@example.test' }, waitlist, cancellationURL: 'https://spotivity.ro/' }), TypeError);
});
