/** Romanian email for an administrator invitation. Rendering never sends mail. */
import { isMailAddress } from './email-address.ts';
import { TRANSACTIONAL_SUPPORT_EMAIL } from './transactional-mail.ts';

export type AdminInvitationMailInput = {
  email: string; name: string; courts: readonly string[]; baseName?: string; url: string; expiresAt: string;
};
export type RenderedAdminInvitationMail = { to: string; subject: string; html: string; text: string };

const CONTROL = new RegExp('[\x00-\x1f\x7f-\x9f' + String.fromCharCode(0x2028, 0x2029) + ']', 'g');
const escapeHTML = (value: unknown): string => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));
const line = (value: unknown): string => String(value ?? '').replace(CONTROL, ' ').replace(/\s+/g, ' ').trim();

/** Only https://spotivity.ro/ links that carry an invitation fragment. */
export function validateInvitationURL(value: string): string {
  let url: URL;
  try { url = new URL(value); } catch { throw new TypeError('Invalid invitation URL'); }
  if (url.protocol !== 'https:' || !['spotivity.ro', 'www.spotivity.ro'].includes(url.hostname) || url.port || url.username || url.password
    || url.pathname !== '/' || url.search || !/^#admin-invite=[A-Za-z0-9_-]{43}$/.test(url.hash)) throw new TypeError('Invalid invitation URL');
  return url.href;
}

function expiryLabel(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError('Invalid invitation expiry');
  const day = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Bucharest' }).format(date);
  const time = new Intl.DateTimeFormat('ro-RO', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Bucharest' }).format(date);
  return `${day}, ora ${time}`;
}

export function renderAdminInvitationMail(input: AdminInvitationMailInput): RenderedAdminInvitationMail {
  if (!input || !isMailAddress(input.email)) throw new TypeError('Invalid invitation recipient');
  if (!Array.isArray(input.courts) || input.courts.length < 1 || input.courts.length > 50) throw new TypeError('Invalid invitation courts');
  const url = validateInvitationURL(input.url);
  const name = line(input.name).slice(0, 120);
  const firstName = name.split(' ')[0] || '';
  const courts = input.courts.map(line).filter(Boolean);
  const expires = expiryLabel(input.expiresAt);
  const subject = 'Invitație: administrator pe Spotivity';
  const title = 'Ai fost invitat ca administrator';
  const greeting = firstName ? `Salut, ${firstName}!` : 'Salut!';
  const baseName = line(input.baseName).slice(0, 160);
  const intro = baseName
    ? `Echipa Spotivity te-a invitat să administrezi baza „${baseName}”: toate terenurile ei, inclusiv cele adăugate ulterior. Terenurile de acum:`
    : 'Echipa Spotivity te-a invitat să administrezi următoarele terenuri:';
  const steps = [
    `Deschide linkul de mai jos și conectează-te sau creează un cont cu adresa ${input.email}.`,
    'Confirmă invitația.',
    'Activează verificarea în doi pași cu o aplicație de autentificare (Google Authenticator, Microsoft Authenticator sau alta). Este obligatorie pentru administratori.',
  ];
  const warning = `Linkul este personal, funcționează o singură dată și expiră pe ${expires}. Nu îl trimite altcuiva. Dacă nu te așteptai la această invitație, ignoră emailul.`;
  const support = `Ai nevoie de ajutor? Scrie-ne la ${TRANSACTIONAL_SUPPORT_EMAIL}.`;
  const text = ['Spotivity', title, '', greeting, intro, ...courts.map(court => `- ${court}`), '',
    ...steps.map((step, index) => `${index + 1}. ${step}`), '', `Acceptă invitația: ${url}`, '', warning, '', support].join('\n');
  const p = (value: string) => `<p style="margin:0 0 15px;font-size:14px;line-height:1.75;color:#304936;overflow-wrap:anywhere">${escapeHTML(value)}</p>`;
  const html = `<!doctype html><html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHTML(subject)}</title></head>`
    + `<body style="margin:0;padding:0;background:#edf2eb;color:#172b20;font-family:Arial,Helvetica,sans-serif"><table role="presentation" cellpadding="0" cellspacing="0" width="100%" bgcolor="#edf2eb"><tr><td align="center" style="padding:24px 12px">`
    + `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" bgcolor="#ffffff" style="width:100%;max-width:600px;background:#ffffff;border-radius:18px;overflow:hidden">`
    + `<tr><td bgcolor="#101a14" style="padding:23px 24px;background:#101a14;font-size:24px;line-height:1.2;font-weight:700;color:#d8b66a">Spotivity</td></tr>`
    + `<tr><td style="padding:27px 24px"><h1 style="margin:0 0 21px;font-size:25px;line-height:1.3;color:#172b20">${escapeHTML(title)}</h1>`
    + p(greeting) + p(intro)
    + `<ul style="margin:0 0 18px;padding-left:20px;font-size:14px;line-height:1.75;color:#172b20;font-weight:600">${courts.map(court => `<li>${escapeHTML(court)}</li>`).join('')}</ul>`
    + `<ol style="margin:0 0 18px;padding-left:20px;font-size:14px;line-height:1.75;color:#304936">${steps.map(step => `<li>${escapeHTML(step)}</li>`).join('')}</ol>`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0"><tr><td align="center" bgcolor="#d8b66a" style="border-radius:10px;background:#d8b66a"><a href="${escapeHTML(url)}" style="display:block;padding:15px 16px;color:#172b20;font-size:15px;font-weight:700;text-align:center;text-decoration:none">Acceptă invitația</a></td></tr></table>`
    + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0"><tr><td style="padding:16px;background:#f5f3eb;border-left:3px solid #d8b66a;border-radius:6px;font-size:13px;line-height:1.7;color:#44513e">${escapeHTML(warning)}</td></tr></table>`
    + `<p style="margin:22px 0 0;font-size:13px;line-height:1.7;color:#536454">${escapeHTML(support)}</p></td></tr>`
    + `<tr><td bgcolor="#f5f7f2" style="padding:20px 24px;background:#f5f7f2;font-size:11px;line-height:1.7;color:#667262">Ai primit acest email deoarece un superadministrator Spotivity a invitat adresa ${escapeHTML(input.email)}.</td></tr>`
    + `</table></td></tr></table></body></html>`;
  return { to: input.email, subject, html, text };
}
