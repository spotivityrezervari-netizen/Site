// Netlify edge function for shared booking previews. No network: the RPC and the
// static page are both simulated.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { escapeHtml, previewFor, injectPreview, readShare, handle } from '../../netlify/edge-functions/booking-share-preview.js';

const page = await readFile(new URL('../../Idee Site/rezervare/index.html', import.meta.url), 'utf8');
const TOKEN = 'c'.repeat(64);
const SHARE = { status: 'activa', court_name: 'Teren <A>', sport: 'Fotbal', city: 'Reghin', day: '2026-12-19', hours: ['19:00', '18:00'], total: 200, with_ball: false,
    photo: 'https://ndubcdwohqzgxpuiowye.supabase.co/storage/v1/object/public/poze_terenuri/x', contact_name: 'Ion Popescu', contact_phone: '0722000333' };
const htmlResponse = (body = page) => new Response(body, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=3600', 'Content-Length': '1' } });
const rpc = share => async (url, options) => {
    assert.equal(url, 'https://ndubcdwohqzgxpuiowye.supabase.co/rest/v1/rpc/get_booking_share');
    assert.deepEqual(JSON.parse(options.body), { p_token: TOKEN });
    assert.ok(options.signal instanceof AbortSignal);
    return new Response(JSON.stringify(share), { status: 200, headers: { 'Content-Type': 'application/json' } });
};

test('the preview names the court, day, time and price, with a 1200x630 JPEG of the court photo', () => {
    const preview = previewFor(SHARE, 'https://spotivity.ro');
    assert.equal(preview.title, 'Rezervare: Teren <A> · 19.12, 18:00–20:00');
    assert.match(preview.description, /^Fotbal · Reghin · Sâmbătă, 19 decembrie, 18:00–20:00 · 200 lei\. Vezi locația/);
    assert.equal(preview.image, `https://spotivity.ro/.netlify/images?url=${encodeURIComponent(SHARE.photo)}&w=1200&h=630&fit=cover&fm=jpg&q=80`);
});

test('without a court photo the sport photo is used; cancelled bookings say so and show no price', () => {
    const preview = previewFor({ ...SHARE, photo: undefined, sport: 'Tenis Picior', status: 'anulata', total: undefined }, 'https://spotivity.ro');
    assert.match(preview.image, /url=%2Fassets%2Fimagini%2FRealistTenispicior\.png/);
    assert.match(preview.title, /^Rezervare anulată:/);
    assert.doesNotMatch(preview.description, /lei/);
    assert.equal(previewFor({ ...SHARE, photo: 'javascript:alert(1)' }, 'https://spotivity.ro').image.includes('javascript'), false);
});

test('unknown or expired links get no preview', () => {
    for (const value of [null, undefined, 'x', {}, { status: 'expirata' }]) assert.equal(previewFor(value, 'https://spotivity.ro'), null);
});

test('injected values are escaped and only the expected tags change', () => {
    const html = injectPreview(page, previewFor(SHARE, 'https://spotivity.ro'));
    assert.match(html, /<title>Rezervare: Teren &lt;A&gt; · 19\.12, 18:00–20:00 \| Spotivity<\/title>/);
    assert.match(html, /<meta property="og:title" content="Rezervare: Teren &lt;A&gt;/);
    assert.match(html, /<meta name="twitter:image" content="https:\/\/spotivity\.ro\/\.netlify\/images\?url=/);
    assert.match(html, /<meta name="robots" content="noindex,nofollow,noarchive">/);
    assert.doesNotMatch(html, /<A>/);
    assert.equal(escapeHtml(`"'<>&`), '&quot;&#39;&lt;&gt;&amp;');
});

test('the response is private and noindex, and never carries the contact', async () => {
    const response = await handle(new Request(`https://spotivity.ro/rezervare/?cod=${TOKEN}`), async () => htmlResponse(), rpc(SHARE));
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
    assert.equal(response.headers.get('content-length'), null);
    const html = await response.text();
    assert.match(html, /og:title" content="Rezervare: Teren/);
    assert.doesNotMatch(html, /Ion Popescu|0722000333/);
});

test('a bad token, a failing RPC or a non-HTML response leave the page unchanged and never call Supabase needlessly', async () => {
    let calls = 0;
    const counting = async () => { calls++; throw new TypeError('offline'); };
    for (const url of ['https://spotivity.ro/rezervare/', 'https://spotivity.ro/rezervare/?cod=short', `https://spotivity.ro/rezervare/?cod=${'C'.repeat(64)}`]) {
        const response = await handle(new Request(url), async () => htmlResponse(), counting);
        assert.equal(await response.text(), page);
    }
    assert.equal(calls, 0);
    const offline = await handle(new Request(`https://spotivity.ro/rezervare/?cod=${TOKEN}`), async () => htmlResponse(), counting);
    assert.equal(await offline.text(), page); assert.equal(calls, 1);
    const notFound = await handle(new Request(`https://spotivity.ro/rezervare/?cod=${TOKEN}`), async () => new Response('x', { status: 404, headers: { 'Content-Type': 'text/plain' } }), rpc(SHARE));
    assert.equal(notFound.status, 404); assert.equal(notFound.headers.get('cache-control'), 'private, no-store');
    assert.equal(await readShare(TOKEN, async () => new Response('{}', { status: 500 })), null);
});
