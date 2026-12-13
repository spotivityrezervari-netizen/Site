// Netlify Edge Function: link previews for a shared booking (rezervare/?cod=...).
// WhatsApp, Messenger and SMS apps read only the HTML <meta> tags and never run
// JavaScript, so this writes the court, day, time and photo into the static page
// before it is sent. The page itself still loads the details in the browser.
//
// Reads the same public RPC as the page (get_booking_share, migration 057) with the
// public anon key. The preview never contains the booker's name or phone, and the
// response is private, uncached and noindex. Any failure returns the static page
// unchanged, so the link always opens.
const SUPABASE_URL = 'https://ndubcdwohqzgxpuiowye.supabase.co';
// Public anon key (the same one every browser receives in js/db.js); RLS and the
// RPC's own checks protect the data.
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5kdWJjZHdvaHF6Z3hwdWlvd3llIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU1ODIxMjYsImV4cCI6MjEwMTE1ODEyNn0.in5vgHm5P87HTACR_S8SVln-_3rf_u2la8XssQoguMY';
const TOKEN = /^[0-9a-f]{64}$/;
const SPORT_PHOTOS = {
    fotbal: 'assets/imagini/FotbalFinal.jpeg',
    baschet: 'assets/imagini/BaschetFinal.jpeg',
    tenis: 'assets/imagini/TenisFINAL.jpeg',
    volei: 'assets/imagini/VoleiVFinal.jpg',
    'tenis picior': 'assets/imagini/RealistTenispicior.png'
};

export function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function timeRange(hours) {
    const valid = (Array.isArray(hours) ? hours : []).filter(hour => typeof hour === 'string' && /^\d{2}:00$/.test(hour)).sort();
    if (!valid.length) return '';
    return `${valid[0]}–${String(Number(valid[valid.length - 1].slice(0, 2)) + 1).padStart(2, '0')}:00`;
}
function longDay(day) {
    if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return '';
    const text = new Date(`${day}T12:00:00Z`).toLocaleDateString('ro-RO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
    return text.charAt(0).toUpperCase() + text.slice(1);
}
function httpsUrl(value) {
    try { const url = new URL(String(value)); return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''; } catch { return ''; }
}

// Title, description and 1200x630 image for one share, or null when there is
// nothing to show (unknown token, expired link).
export function previewFor(share, origin) {
    if (!share || typeof share !== 'object' || typeof share.status !== 'string' || share.status === 'expirata') return null;
    const court = String(share.court_name || 'Teren').slice(0, 120);
    const day = longDay(share.day);
    const time = timeRange(share.hours);
    const prefix = share.status === 'anulata' ? 'Rezervare anulată' : share.status === 'incheiata' ? 'Rezervare încheiată' : 'Rezervare';
    const short = typeof share.day === 'string' && share.day.length === 10 ? `${share.day.slice(8, 10)}.${share.day.slice(5, 7)}` : '';
    const title = `${prefix}: ${court}${short ? ` · ${short}` : ''}${time ? `, ${time}` : ''}`;
    const total = Number(share.total);
    const parts = [
        [share.sport, share.city].filter(Boolean).join(' · '),
        [day, time].filter(Boolean).join(', '),
        share.status === 'activa' && share.total != null && Number.isFinite(total) ? `${total.toLocaleString('ro-RO')} lei` : ''
    ].filter(Boolean);
    const description = `${parts.join(' · ')}${parts.length ? '. ' : ''}Vezi locația și detaliile pe Spotivity.`;
    const photo = httpsUrl(share.photo);
    const sportPhoto = SPORT_PHOTOS[String(share.sport || '').toLowerCase()] || SPORT_PHOTOS.fotbal;
    const source = photo || new URL(`/${sportPhoto}`, origin).pathname;
    // Netlify's image service turns any court photo (WebP, AVIF, large JPEG) into a
    // JPEG of the size every preview app accepts.
    const image = `${origin}/.netlify/images?url=${encodeURIComponent(source)}&w=1200&h=630&fit=cover&fm=jpg&q=80`;
    return { title, description, image, imageAlt: `Terenul ${court}` };
}

export function injectPreview(html, preview) {
    const replaceMeta = (text, attribute, key, value) => text.replace(
        new RegExp(`(<meta\\s+${attribute}="${key.replace(/[.:]/g, '\\$&')}"\\s+content=")[^"]*(")`), `$1${escapeHtml(value)}$2`);
    let result = html.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(preview.title)} | Spotivity</title>`);
    for (const [attribute, key, value] of [
        ['property', 'og:title', preview.title], ['property', 'og:description', preview.description],
        ['property', 'og:image', preview.image], ['property', 'og:image:alt', preview.imageAlt],
        ['name', 'twitter:title', preview.title], ['name', 'twitter:description', preview.description],
        ['name', 'twitter:image', preview.image], ['name', 'description', preview.description]
    ]) result = replaceMeta(result, attribute, key, value);
    return result;
}

export async function readShare(token, fetchImpl = fetch) {
    if (!TOKEN.test(token || '')) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
        const response = await fetchImpl(`${SUPABASE_URL}/rest/v1/rpc/get_booking_share`, {
            method: 'POST', signal: controller.signal,
            headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
            body: JSON.stringify({ p_token: token })
        });
        return response.ok ? await response.json() : null;
    } catch { return null; } finally { clearTimeout(timer); }
}

export async function handle(request, next, fetchImpl = fetch) {
    const response = await next();
    const headers = new Headers(response.headers);
    // Whatever happens below, a booking page is private.
    headers.set('Cache-Control', 'private, no-store');
    headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    if (!response.ok || !/text\/html/i.test(headers.get('content-type') || '')) return new Response(response.body, { status: response.status, headers });
    const url = new URL(request.url);
    const share = await readShare(url.searchParams.get('cod'), fetchImpl);
    const preview = previewFor(share, url.origin);
    const html = await response.text();
    headers.delete('content-length');
    return new Response(preview ? injectPreview(html, preview) : html, { status: response.status, headers });
}

export default async (request, context) => handle(request, () => context.next());

export const config = { path: ['/rezervare', '/rezervare/', '/rezervare/index.html'] };
