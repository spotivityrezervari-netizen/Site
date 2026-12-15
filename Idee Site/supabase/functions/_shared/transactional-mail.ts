/** Romanian transactional email templates. Rendering never sends mail or creates credentials. */
import { isMailAddress } from './email-address.ts';
export const TRANSACTIONAL_SITE_URL = 'https://spotivity.ro/';
export const TRANSACTIONAL_SUPPORT_EMAIL = 'suport@spotivity.ro';
export const LEGACY_LATE_CANCELLATION_WARNING = 'La mai mult de 3 neprezentări, riști închiderea contului.';
export const LATE_CANCELLATION_POLICY_WARNING = 'La mai mult de 3 neprezentări sau anulări târzii, riști închiderea contului.';
export type MailRecipient = { email: string; name?: string };
/** Cumulative count frozen by the server when this cancellation was recorded. */
export type LateCancellationMailDetails = { totalCount: number; incidentTotalCount?: number };
export type AttendanceMailDetails = { status: 'present' | 'no_show'; totalCount: number };
export type BookingMailDetails = {
  id: string | number; courtName: string; sport: string; baseName: string; city: string;
  dayISO: string; hours: readonly string[]; remainingHours?: readonly string[];
  amountRON: number; customerName: string; customerEmail: string; customerPhone: string;
  mapsURL?: string; cancellationDeadlineISO?: string; paymentMethods?: 'cash_card' | 'at_location';
};
export type ChatMailDetails = { courtName: string; customerName: string; preview: string; baseName?: string; messageID?: string };
export type OpenMatchEvent = 'match_full' | 'player_left' | 'match_cancelled' | 'player_removed' | 'no_show' | 'chat_message';
export type OpenMatchStanding = { strikes: number; limit: number; tier: number; banned_until: string | null; permanent: boolean };
/** Server snapshot of an open match ("Caută jucători"); never contains contact details. */
export type OpenMatchMailDetails = {
  id: string; event: OpenMatchEvent; sport: string; courtName: string; baseName: string; city: string; mapsURL?: string;
  dayISO: string; startTime: string; endTime: string; pricePerPlayer: number; playersTotal: number; spotsLeft: number;
  playerName?: string; noShowKind?: 'no_show' | 'late_leave' | 'organizer_no_show' | null; standing?: OpenMatchStanding | null;
  /** chat_message (055): unread messages for this recipient and the text of the message that triggered the email. */
  unreadCount?: number; messagePreview?: string;
};
/** Waiting list (059): a booked hour this person waited for is free again. Server snapshot, computed when sent. */
export type WaitlistMailDetails = {
  entryId: string; courtId: string; courtName: string; sport: string; baseName: string; city: string; mapsURL?: string;
  dayISO: string; hours: readonly string[]; pricePerHour: number;
};
type CommonInput = { recipient: MailRecipient; siteURL?: string };
export type TransactionalMailInput = CommonInput & (
  | { kind: 'booking_created_client'; booking: BookingMailDetails; cancellationURL: string }
  | { kind: 'booking_cancelled_client'; booking: BookingMailDetails; lateCancellation?: LateCancellationMailDetails; cancellationURL?: never }
  | { kind: 'booking_attendance_client'; booking: BookingMailDetails; attendance: AttendanceMailDetails; cancellationURL?: never }
  | { kind: 'booking_created_owner' | 'booking_cancelled_owner'; booking: BookingMailDetails; cancellationURL?: never }
  | { kind: 'chat_owner' | 'chat_client'; chat: ChatMailDetails; cancellationURL?: never }
  | { kind: 'account_welcome'; firstName?: string; cancellationURL?: never }
  | { kind: 'open_match'; openMatch: OpenMatchMailDetails; cancellationURL?: never }
  | { kind: 'booking_waitlist'; waitlist: WaitlistMailDetails; cancellationURL?: never }
);
export type RenderedTransactionalMail = { to: MailRecipient; subject: string; html: string; text: string };
type Row = { label: string; value: string; href?: string };
type Action = { label: string; href: string; secondary?: boolean };
const BRAND = 'Spotivity';
const PRODUCTION_ORIGINS = new Set(['https://spotivity.ro', 'https://www.spotivity.ro']);
const LEGACY_ORIGIN = 'https://spotivityrezervari-netizen.github.io';
const LEGACY_PATH = '/Site/Idee Site/';
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;
const escapeHTML = (value: unknown): string => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));
const line = (value: unknown): string => String(value ?? '').replace(CONTROL, ' ').replace(/\s+/g, ' ').trim();
const emailValid = isMailAddress;
/** App links stay on the production origin/path, including client-only opaque capabilities. */
export function validateTransactionalURL(value: string): string {
  if (typeof value !== 'string' || value.length > 4096 || /[\s\u0000-\u001f\u007f]/.test(value)) throw new TypeError('Invalid transactional email URL');
  let url: URL, decodedPath: string, rawPath: string;
  try { url = new URL(value); decodedPath = decodeURIComponent(url.pathname); rawPath = decodeURIComponent(value.match(/^[a-z]+:\/\/[^/?#]+([^?#]*)/i)?.[1] ?? ''); }
  catch { throw new TypeError('Invalid transactional email URL'); }
  const approvedApp = PRODUCTION_ORIGINS.has(url.origin) || (url.origin === LEGACY_ORIGIN && decodedPath.startsWith(LEGACY_PATH));
  if (url.protocol !== 'https:' || !approvedApp || url.username || url.password || /[\\\u0000-\u001f\u007f]/.test(rawPath) || rawPath.split('/').some(part => part === '.' || part === '..') || decodedPath.split('/').some(part => part === '.' || part === '..')) throw new TypeError('Transactional email links must stay inside the production app');
  return url.href;
}
function recipient(value: MailRecipient): MailRecipient {
  if (!value || !emailValid(value.email)) throw new TypeError('Invalid email recipient');
  const name = line(value.name); return name ? { email: value.email, name } : { email: value.email };
}
function romanianDay(value: string): string {
  if (typeof value !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) throw new TypeError('Booking day must be YYYY-MM-DD');
  const [year, month, day] = value.split('-').map(Number), date = new Date(Date.UTC(year, month - 1, day, 12));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) throw new TypeError('Invalid booking day');
  return new Intl.DateTimeFormat('ro-RO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Bucharest' }).format(date);
}
function deadlineLabel(value: string): string {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,6})?)?(?:Z|[+-]\d\d:\d\d)$/.test(value) || !Number.isFinite(Date.parse(value))) throw new TypeError('Invalid cancellation deadline');
  const date = new Date(value);
  const day = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Bucharest' }).format(date);
  const time = new Intl.DateTimeFormat('ro-RO', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Bucharest' }).format(date);
  return `${time}, ${day} (ora României)`;
}
function appAction(siteURL: string, action: string, booking?: BookingMailDetails): string {
  const url = new URL(siteURL); url.search = ''; url.hash = '';
  const hash = new URLSearchParams({ 'spotivity-action': action });
  if (booking) hash.set('booking', String(booking.id));
  url.hash = hash.toString(); return validateTransactionalURL(url.href);
}
function clientChatAction(siteURL: string, messageID?: string): string {
  if (typeof messageID !== 'string' || !/^(?:[1-9]\d{0,19}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.test(messageID)) return appAction(siteURL, 'account');
  const url = new URL(siteURL); url.search = ''; url.hash = '';
  url.hash = new URLSearchParams({ 'spotivity-action': 'chat', message: messageID }).toString();
  return validateTransactionalURL(url.href);
}
function mapsLink(value?: string): string | undefined {
  if (!value || value.length > 2048 || /[\s\u0000-\u001f\u007f]/.test(value)) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return undefined;
    const host = url.hostname, path = url.pathname;
    const google = /^(?:www\.)?google\.(?:com|ro)$/.test(host) && /^\/maps(?:\/|$)/.test(path);
    const maps = /^maps\.google\.(?:com|ro)$/.test(host);
    const short = host === 'maps.app.goo.gl' && /^\/[A-Za-z0-9_-]+\/?$/.test(path);
    const legacy = host === 'goo.gl' && /^\/maps\/[A-Za-z0-9_-]+\/?$/.test(path);
    return google || maps || short || legacy ? url.href : undefined;
  } catch { return undefined; }
}
function phoneLink(value: string): string | undefined {
  if (!/^[+\d\s().-]+$/.test(value)) return undefined;
  const number = value.replace(/[\s().-]/g, '');
  return /^\+?\d{7,15}$/.test(number) ? `tel:${number}` : undefined;
}
function emailLink(value: string): string | undefined { return emailValid(value) ? `mailto:${encodeURIComponent(value)}` : undefined; }
function parsedHours(hours: readonly string[]): { start: number; end: number }[] | null {
  const result: { start: number; end: number }[] = [];
  for (const value of hours) {
    const match = /^([01]\d|2[0-3]):([0-5]\d)\s*[-–—]\s*([01]\d|2[0-3]|24):([0-5]\d)$/.exec(value);
    if (!match) return null;
    const start = Number(match[1]) * 60 + Number(match[2]);
    let end = Number(match[3]) * 60 + Number(match[4]);
    if (end === 0 && start > 0) end = 1440;
    if (end <= start || end > 1440 || (match[3] === '24' && match[4] !== '00')) return null;
    result.push({ start, end });
  }
  return result.sort((a, b) => a.start - b.start);
}
const hourLabel = (value: number): string => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
function interval(hours: readonly string[]): string {
  const spans = parsedHours(hours);
  if (!spans?.length || spans.some((span, index) => index > 0 && span.start !== spans[index - 1].end)) return hours.map(line).join(', ');
  return `${hourLabel(spans[0].start)} – ${hourLabel(spans.at(-1)!.end)}`;
}
/** Google Calendar receives local wall-clock times and the explicit Bucharest zone, never client/contact/cancellation data. */
function calendarLink(booking: BookingMailDetails, siteURL: string): string | undefined {
  const hours = parsedHours(booking.hours);
  if (!hours?.length || hours.some((hour, i) => i > 0 && hour.start !== hours[i - 1].end)) return undefined;
  const start = `${booking.dayISO.replace(/-/g, '')}T${hourLabel(hours[0].start).replace(':', '')}00`;
  let endDay = booking.dayISO, endMinutes = hours.at(-1)!.end;
  if (endMinutes === 1440) {
    const date = new Date(`${booking.dayISO}T12:00:00Z`); date.setUTCDate(date.getUTCDate() + 1);
    endDay = date.toISOString().slice(0, 10); endMinutes = 0;
  }
  const end = `${endDay.replace(/-/g, '')}T${hourLabel(endMinutes).replace(':', '')}00`;
  const url = new URL('https://calendar.google.com/calendar/render');
  url.search = new URLSearchParams({ action: 'TEMPLATE', text: `${booking.sport} · ${booking.courtName}`, dates: `${start}/${end}`, ctz: 'Europe/Bucharest', location: [booking.baseName, booking.city].map(line).filter(Boolean).join(', '), details: `Rezervare Spotivity. Plata se face la locație.\n${new URL(siteURL).origin}${new URL(siteURL).pathname}` }).toString();
  return url.href;
}
function rowsHTML(rows: Row[]): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;table-layout:fixed">${rows.filter(row => row.value).map(({ label, value, href }) => `<tr><td style="width:34%;vertical-align:top;padding:11px 12px 11px 0;border-bottom:1px solid #e5e9e2;color:#607064;font-size:13px;line-height:1.5;word-break:break-word">${escapeHTML(label)}</td><td style="vertical-align:top;padding:11px 0;border-bottom:1px solid #e5e9e2;color:#172b20;font-size:14px;font-weight:600;line-height:1.5;overflow-wrap:anywhere;word-break:break-word">${href ? `<a href="${escapeHTML(href)}" style="color:#315b40;text-decoration:underline;overflow-wrap:anywhere;word-break:break-word">${escapeHTML(value)}</a>` : escapeHTML(value)}</td></tr>`).join('')}</table>`;
}
function actionsHTML(actions: Action[]): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 4px">${actions.map(({ label, href, secondary }) => `<tr><td style="padding:0 0 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" bgcolor="${secondary ? '#eef2eb' : '#d8b66a'}" style="border-radius:10px;background:${secondary ? '#eef2eb' : '#d8b66a'};border:1px solid ${secondary ? '#cad5c8' : '#d8b66a'}"><a href="${escapeHTML(href)}" style="display:block;padding:15px 16px;color:#172b20;font-size:14px;font-weight:700;line-height:1.4;text-align:center;text-decoration:none;overflow-wrap:anywhere">${escapeHTML(label)}</a></td></tr></table></td></tr>`).join('')}</table>`;
}
function section(title: string): string { return `<h2 style="margin:26px 0 8px;font-size:12px;letter-spacing:1px;line-height:1.5;color:#5b6b5d;font-weight:700;text-transform:uppercase">${escapeHTML(title)}</h2>`; }
function paragraph(value: string): string { return `<p style="margin:0 0 15px;font-size:14px;line-height:1.75;color:#304936;overflow-wrap:anywhere;word-break:break-word">${escapeHTML(value)}</p>`; }
function note(value: string): string { return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0"><tr><td style="padding:16px;background:#f5f3eb;border-left:3px solid #d8b66a;border-radius:6px;font-size:13px;line-height:1.7;color:#44513e;overflow-wrap:anywhere;word-break:break-word">${escapeHTML(value)}</td></tr></table>`; }

export const OPEN_MATCH_BAN_RULE = 'La 3 neprezentări în 6 luni nu mai poți intra în meciuri deschise timp de 14 zile. După aceea, încă 3 neprezentări duc la interdicție permanentă la meciurile deschise.';
const OPEN_MATCH_EVENTS: readonly OpenMatchEvent[] = ['match_full', 'player_left', 'match_cancelled', 'player_removed', 'no_show', 'chat_message'];
function openMatchMail(match: OpenMatchMailDetails, siteURL: string) {
  const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  const count = (value: unknown, min: number, max: number) => Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max;
  if (!match || typeof match !== 'object' || !OPEN_MATCH_EVENTS.includes(match.event) || !clock.test(match.startTime) || !clock.test(match.endTime)
    || !Number.isFinite(match.pricePerPlayer) || match.pricePerPlayer < 0 || !count(match.playersTotal, 2, 30) || !count(match.spotsLeft, 0, 30)) throw new TypeError('Invalid open match details');
  const standing = match.standing;
  if (match.event === 'no_show' && (!standing || !count(standing.strikes, 0, 1000) || standing.limit !== 3 || !count(standing.tier, 0, 2) || typeof standing.permanent !== 'boolean'
    || (standing.banned_until !== null && !Number.isFinite(Date.parse(standing.banned_until))) || !['no_show', 'late_leave', 'organizer_no_show'].includes(match.noShowKind as string))) throw new TypeError('Invalid open match standing');
  if (match.event === 'chat_message' && (!count(match.unreadCount, 1, 99) || typeof match.messagePreview !== 'string' || !line(match.messagePreview))) throw new TypeError('Invalid open match chat details');
  const player = line(match.playerName) || 'Un jucător';
  const court = line(match.courtName), place = line(match.baseName) || court;
  const mapsURL = mapsLink(match.mapsURL);
  const money = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 2 }).format(match.pricePerPlayer) + ' lei';
  const rows: Row[] = [
    { label: 'Locație', value: mapsURL ? 'Vezi terenul în Google Maps' : '—', href: mapsURL },
    { label: 'Baza sportivă', value: line(match.baseName) }, { label: 'Teren', value: court },
    { label: 'Sport', value: line(match.sport) }, { label: 'Oraș', value: line(match.city) },
    { label: 'Data', value: romanianDay(match.dayISO) }, { label: 'Interval orar', value: `${match.startTime} – ${match.endTime}` },
    { label: 'Preț pe jucător', value: `${money} (se plătește la teren)` },
  ];
  const view = appAction(siteURL, 'open-matches');
  let subject = '', title = '', introduction = '', after = '';
  let actions: Action[] = [{ label: 'Vezi meciurile mele', href: view }];
  const notes: string[] = [];
  switch (match.event) {
    case 'match_full':
      title = 'Meciul tău este complet'; subject = `Meci complet: ${court} · ${BRAND}`;
      introduction = `${player} a ocupat ultimul loc liber. Echipa pentru meciul de mai jos este completă.`;
      break;
    case 'player_left':
      title = 'Un jucător a ieșit din meciul tău'; subject = `Un loc s-a eliberat: ${court} · ${BRAND}`;
      introduction = `${player} a ieșit din meci. Locul este din nou disponibil pentru alți jucători.`;
      rows.push({ label: 'Locuri libere', value: String(match.spotsLeft) });
      break;
    case 'match_cancelled':
      title = 'Meciul a fost anulat'; subject = `Meci anulat: ${court} · ${BRAND}`;
      introduction = `Meciul la care te-ai înscris la ${place} a fost anulat de organizator sau rezervarea terenului a fost anulată. Nu mai trebuie să mergi la teren.`;
      actions = [{ label: 'Caută alt meci', href: view }];
      after = 'Anularea nu îți afectează contul. Te așteptăm la alt meci!';
      break;
    case 'player_removed':
      title = 'Nu mai faci parte din meci'; subject = `Modificare meci: ${court} · ${BRAND}`;
      introduction = `Organizatorul a refăcut lista de jucători pentru meciul de mai jos, iar locul tău nu mai este rezervat.`;
      actions = [{ label: 'Caută alt meci', href: view }];
      after = 'Nu ești penalizat. Poți intra oricând în alte meciuri deschise.';
      break;
    case 'chat_message': {
      const unread = match.unreadCount!;
      title = 'Mesaje noi în chatul meciului'; subject = `Mesaj nou de la ${player}: ${court} · ${BRAND}`;
      introduction = unread === 1 ? `${player} ți-a scris în chatul meciului de mai jos.`
        : `Ai ${unread} mesaje necitite în chatul meciului de mai jos. Ultimul îți arată cum continuă discuția.`;
      rows.unshift({ label: 'Mesaj', value: `${player}: ${line(match.messagePreview).slice(0, 200)}` });
      actions = [{ label: 'Deschide chatul', href: view }];
      after = 'Chatul este doar pentru organizator și jucătorii înscriși. Primești cel mult un email la 30 de minute pentru același meci.';
      break;
    }
    case 'no_show': {
      const kind = match.noShowKind;
      title = 'Neprezentare înregistrată la un meci deschis'; subject = `Neprezentare la meci: ${court} · ${BRAND}`;
      introduction = kind === 'late_leave' ? 'Ai ieșit din meciul de mai jos cu mai puțin de 2 ore înainte de start, așa că ieșirea se numără ca neprezentare.'
        : kind === 'organizer_no_show' ? 'Jucătorii înscriși au raportat că nu te-ai prezentat la meciul organizat de tine.'
        : 'Organizatorul a marcat că nu te-ai prezentat la meciul de mai jos.';
      rows.push({ label: 'Neprezentări', value: `${standing!.strikes} din 3${standing!.tier >= 1 && !standing!.permanent ? ' (după primul ban)' : ''}` });
      if (standing!.permanent) notes.push('Ai ajuns la interdicție permanentă: nu mai poți intra și nu mai poți organiza meciuri deschise.');
      else if (standing!.banned_until) notes.push(`Nu poți intra și nu poți organiza meciuri deschise până la ${deadlineLabel(standing!.banned_until)}.`);
      notes.push(OPEN_MATCH_BAN_RULE, 'Rezervările la terenuri nu sunt afectate.', 'Dacă marcajul este greșit, îl poți contesta în 14 zile, din contul tău, la „Meciurile mele”.');
      actions = [{ label: 'Vezi sau contestă', href: view }];
      break;
    }
  }
  const content = section('Detalii meci') + rowsHTML(rows) + notes.map(note).join('') + actionsHTML(actions) + (after ? paragraph(after) : '');
  return { subject, title, introduction, content, after, rows, actions, notes };
}

const WAITLIST_UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** The link opens the booking form on that court, day and hour; the account is checked again on the site. */
function waitlistAction(siteURL: string, entryID: string): string {
  const url = new URL(siteURL); url.search = ''; url.hash = '';
  url.hash = new URLSearchParams({ 'spotivity-action': 'waitlist', entry: entryID.toLowerCase() }).toString();
  return validateTransactionalURL(url.href);
}
function waitlistMail(waitlist: WaitlistMailDetails, siteURL: string) {
  if (!waitlist || typeof waitlist !== 'object' || typeof waitlist.entryId !== 'string' || !WAITLIST_UUID.test(waitlist.entryId)
    || !Array.isArray(waitlist.hours) || waitlist.hours.length < 1 || waitlist.hours.length > 14
    || waitlist.hours.some(hour => typeof hour !== 'string' || !/^(?:[01]\d|2[0-3]):00$/.test(hour)) || new Set(waitlist.hours).size !== waitlist.hours.length
    || !Number.isFinite(waitlist.pricePerHour) || waitlist.pricePerHour < 0 || !line(waitlist.courtName)) throw new TypeError('Invalid waiting list details');
  const court = line(waitlist.courtName), place = line(waitlist.baseName) || court;
  // Consecutive hours read as one interval: 18:00, 19:00 -> 18:00–20:00.
  const starts = [...waitlist.hours].map(hour => Number(hour.slice(0, 2))).sort((a, b) => a - b);
  const spans: string[] = [];
  for (let i = 0; i < starts.length;) {
    let j = i; while (j + 1 < starts.length && starts[j + 1] === starts[j] + 1) j++;
    spans.push(`${String(starts[i]).padStart(2, '0')}:00–${String((starts[j] + 1) % 24).padStart(2, '0')}:00`); i = j + 1;
  }
  const one = starts.length === 1;
  const mapsURL = mapsLink(waitlist.mapsURL);
  const money = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 2 }).format(waitlist.pricePerHour) + ' lei / oră';
  const rows: Row[] = [
    { label: one ? 'Ora liberă' : 'Orele libere', value: spans.join(', ') },
    { label: 'Data', value: romanianDay(waitlist.dayISO) },
    { label: 'Locație', value: mapsURL ? 'Vezi terenul în Google Maps' : '—', href: mapsURL },
    { label: 'Baza sportivă', value: line(waitlist.baseName) }, { label: 'Teren', value: court },
    { label: 'Sport', value: line(waitlist.sport) }, { label: 'Oraș', value: line(waitlist.city) },
    { label: 'Preț', value: `${money} (se plătește la teren)` },
  ];
  const actions: Action[] = [{ label: 'Rezervă acum', href: waitlistAction(siteURL, waitlist.entryId) }];
  const notes = [one ? 'Ora nu este păstrată pentru tine: o primește primul care o rezervă, de pe lista de așteptare sau de pe site.'
    : 'Orele nu sunt păstrate pentru tine: le primește primul care le rezervă, de pe lista de așteptare sau de pe site.'];
  const subject = `${one ? 'S-a eliberat ora' : 'S-au eliberat orele'} ${spans.join(', ')} la ${court} · ${BRAND}`;
  const title = one ? 'S-a eliberat ora pe care o așteptai' : 'S-au eliberat orele pe care le așteptai';
  const introduction = `O rezervare la ${place} a fost anulată, iar ${one ? 'ora pentru care erai pe lista de așteptare este din nou liberă' : 'orele pentru care erai pe lista de așteptare sunt din nou libere'}. Dacă încă vrei să joci, rezervă acum.`;
  const after = 'Nu mai vrei să aștepți? Ieși de pe listă din contul tău, la „Lista de așteptare”.';
  const content = section('Detalii') + rowsHTML(rows) + notes.map(note).join('') + actionsHTML(actions) + paragraph(after);
  return { subject, title, introduction, content, after, rows, actions, notes };
}

/** Complete HTML and plaintext alternatives for the separate Make transport. */
export function renderTransactionalMail(input: TransactionalMailInput): RenderedTransactionalMail {
  if (!input || typeof input !== 'object') throw new TypeError('Invalid transactional email input');
  const to = recipient(input.recipient), siteURL = validateTransactionalURL(input.siteURL ?? TRANSACTIONAL_SITE_URL);
  if (input.kind !== 'booking_created_client' && 'cancellationURL' in input && input.cancellationURL !== undefined) throw new TypeError('Cancellation links are for the booking client only');
  if ('lateCancellation' in input && (input.kind !== 'booking_cancelled_client' || !input.lateCancellation || !Number.isSafeInteger(input.lateCancellation.totalCount) || input.lateCancellation.totalCount < 1)) throw new TypeError('Invalid late cancellation details');
  if ('lateCancellation' in input && input.lateCancellation?.incidentTotalCount !== undefined && (!Number.isSafeInteger(input.lateCancellation.incidentTotalCount) || input.lateCancellation.incidentTotalCount < input.lateCancellation.totalCount)) throw new TypeError('Invalid combined incident count');
  if (input.kind === 'booking_attendance_client' && (!input.attendance || !['present', 'no_show'].includes(input.attendance.status) || !Number.isSafeInteger(input.attendance.totalCount) || input.attendance.totalCount < (input.attendance.status === 'no_show' ? 1 : 0))) throw new TypeError('Invalid attendance details');
  if ('attendance' in input && input.kind !== 'booking_attendance_client') throw new TypeError('Attendance details require an attendance notification');
  let subject = '', title = '', introduction = '', content = '', after = '', footer = 'E-mail generat automat de platforma Spotivity.';
  let actions: Action[] = [], rows: Row[] = [], notes: string[] = [];
  const firstName = input.kind === 'account_welcome' ? line(input.firstName || to.name?.split(/\s+/)[0]) : to.name;
  const greeting = firstName ? `Salut, ${firstName}!` : 'Salut!';
  if (input.kind === 'account_welcome') {
    subject = 'Bine ai venit pe Spotivity!'; title = 'Contul tău este înregistrat. Hai la sport!';
    introduction = 'Bine ai venit pe Spotivity! Caută un teren pentru sportul tău preferat, alege un interval disponibil, rezervă online și primește confirmarea rezervării.';
    actions = [{ label: 'Alege un teren', href: siteURL }];
    content = actionsHTML(actions) + paragraph('În contul tău poți vedea rezervările și detaliile lor, ca să ai toate informațiile la îndemână înainte de fiecare meci.') + actionsHTML([{ label: 'Accesează contul', href: appAction(siteURL, 'account'), secondary: true }]) + `<p style="margin:18px 0 0;font-size:14px;line-height:1.75;color:#304936">Ne vedem pe teren,<br>Echipa Spotivity</p>`;
    after = 'În contul tău poți vedea rezervările și detaliile lor, ca să ai toate informațiile la îndemână înainte de fiecare meci.\nAccesează contul: ' + appAction(siteURL, 'account') + '\n\nNe vedem pe teren,\nEchipa Spotivity';
    footer = 'Ai primit acest email deoarece a fost creat un cont Spotivity cu această adresă. Dacă nu ai creat tu contul, contactează-ne la ' + TRANSACTIONAL_SUPPORT_EMAIL + '.';
  } else if (input.kind === 'open_match') {
    ({ subject, title, introduction, content, after, rows, actions, notes } = openMatchMail(input.openMatch, siteURL));
  } else if (input.kind === 'booking_waitlist') {
    ({ subject, title, introduction, content, after, rows, actions, notes } = waitlistMail(input.waitlist, siteURL));
    footer = 'Ai primit acest email pentru că te-ai înscris pe lista de așteptare a unei ore pe Spotivity.';
  } else if (input.kind === 'chat_owner' || input.kind === 'chat_client') {
    if (!input.chat || typeof input.chat.preview !== 'string') throw new TypeError('Invalid chat details');
    const client = input.kind === 'chat_client';
    const base = line(input.chat.baseName) || line(input.chat.courtName);
    title = client ? 'Ai un mesaj nou de la baza sportivă' : 'Ai un mesaj nou';
    subject = client ? `Mesaj nou de la ${base} · ${BRAND}` : `Mesaj nou pentru ${line(input.chat.courtName)} · ${BRAND}`;
    introduction = client ? `${base} ți-a trimis un mesaj despre ${line(input.chat.courtName)}. Deschide conversația din contul tău pentru a vedea detaliile și a răspunde.` : `${line(input.chat.customerName) || 'Un client'} ți-a trimis un mesaj. Deschide conversația din cont pentru a răspunde.`;
    rows = [...(client ? [{ label: 'Baza sportivă', value: base }] : []), { label: 'Teren', value: line(input.chat.courtName) }, { label: 'Mesaj', value: line(input.chat.preview).slice(0, 600) }];
    actions = [{ label: client ? 'Deschide conversația' : 'Deschide conversațiile', href: client ? clientChatAction(siteURL, input.chat.messageID) : appAction(siteURL, 'admin') }];
    after = client ? 'Pentru a continua conversația, folosește chatul din Spotivity. Ne vedem pe teren!' : '';
    content = (client ? section('Detalii mesaj') : '') + rowsHTML(rows) + actionsHTML(actions) + (client ? paragraph(after) : '');
  } else {
    const booking = input.booking;
    if (!booking || !Array.isArray(booking.hours) || !booking.hours.length || booking.hours.length > 24 || booking.hours.some(hour => typeof hour !== 'string' || !line(hour)) || !Number.isFinite(booking.amountRON) || booking.amountRON < 0) throw new TypeError('Invalid booking details');
    const owner = input.kind === 'booking_created_owner' || input.kind === 'booking_cancelled_owner';
    const created = input.kind === 'booking_created_client' || input.kind === 'booking_created_owner';
    const mapsURL = mapsLink(booking.mapsURL);
    rows = [
      { label: 'Locație', value: mapsURL ? 'Vezi terenul în Google Maps' : '—', href: mapsURL },
      { label: 'Teren', value: line(booking.courtName) }, { label: 'Sport', value: line(booking.sport) },
      { label: 'Oraș', value: line(booking.city) }, { label: 'Data', value: romanianDay(booking.dayISO) },
      { label: created ? 'Interval orar' : 'Ore', value: created ? interval(booking.hours) : booking.hours.map(line).join(', ') },
    ];
    const money = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 2 }).format(booking.amountRON) + ' lei';
    const payment = booking.paymentMethods === 'at_location' ? 'Plata se face la locație. Pentru metodele de plată disponibile, contactează baza sportivă.' : 'Plata se face la recepție, cash sau cu cardul.';
    const amountLabel = owner ? 'De încasat la locație' : 'Total de achitat la locație';
    const amountHTML = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 8px"><tr><td style="padding:18px;background:#eef3eb;border-radius:10px"><p style="margin:0 0 7px;font-size:12px;letter-spacing:.4px;color:#536454;font-weight:700;text-transform:uppercase">${escapeHTML(amountLabel)}</p><p style="margin:0;color:#172b20;font-size:27px;font-weight:700;line-height:1.2">${escapeHTML(money)}</p></td></tr></table>`;
    let contacts: Row[] = [];
    if (owner) contacts = [{ label: 'Nume client', value: line(booking.customerName) }, { label: 'Telefon', value: line(booking.customerPhone), href: phoneLink(booking.customerPhone) }, { label: 'E-mail', value: line(booking.customerEmail), href: emailLink(booking.customerEmail) }];
    switch (input.kind) {
      case 'booking_attendance_client': {
        const absent = input.attendance.status === 'no_show';
        title = absent ? 'Neprezentare înregistrată la rezervare' : 'Prezența la rezervare a fost corectată';
        subject = `${absent ? 'Neprezentare la rezervare' : 'Prezență corectată'}: ${line(booking.courtName)} · ${BRAND}`;
        introduction = absent
          ? 'Administratorul bazei sportive a marcat că nu te-ai prezentat la rezervarea de mai jos.'
          : 'Administratorul bazei sportive a corectat marcajul de neprezentare. Această rezervare este acum marcată „S-a prezentat”, iar totalul abaterilor a fost recalculat.';
        rows.push({ label: 'Abateri în total (neprezentări și anulări târzii)', value: String(input.attendance.totalCount) });
        notes.push('O rezervare se numără cel mult o dată în totalul abaterilor.');
        if (absent) notes.push(LATE_CANCELLATION_POLICY_WARNING, 'Dacă marcajul este greșit, contactează baza sportivă pentru verificarea și corectarea prezenței.');
        actions = [{ label: 'Accesează contul', href: appAction(siteURL, 'account') }];
        content = section('Detalii rezervare') + rowsHTML(rows) + notes.map(note).join('') + actionsHTML(actions);
        break;
      }
      case 'booking_created_client': {
        title = 'Confirmare oficială a rezervării tale'; subject = `Rezervare confirmată: ${line(booking.courtName)} · ${BRAND}`;
        introduction = `Rezervarea ta la ${line(booking.baseName) || line(booking.courtName)} a fost înregistrată cu succes. Mai jos găsești toate detaliile pentru următorul meci.`;
        const cancel = validateTransactionalURL(input.cancellationURL), view = new URL(cancel), hash = new URLSearchParams(view.hash.slice(1));
        let viewURL = appAction(siteURL, 'reservation', booking);
        if (hash.has('anulare-rezervare') && hash.has('token')) { hash.set('rezervare', hash.get('anulare-rezervare')!); hash.delete('anulare-rezervare'); view.hash = hash.toString(); viewURL = validateTransactionalURL(view.href); }
        const calendar = calendarLink(booking, siteURL);
        actions = [...(calendar ? [{ label: 'Adaugă în Calendar', href: calendar }] : []), { label: 'Vezi rezervarea', href: viewURL, secondary: true }];
        notes.push('Te rugăm să ajungi cu 15 minute înainte de începerea orei rezervate, pentru a avea timp să te echipezi.');
        notes.push('Poți anula orele nefinalizate din rezervare. Rezervările finalizate nu pot fi anulate.');
        if (booking.cancellationDeadlineISO) notes.push(`Termen de anulare comunicat pentru această rezervare: ${deadlineLabel(booking.cancellationDeadlineISO)}.`);
        notes.push('Anulările cu mai puțin de o oră înainte sunt înregistrate pentru verificare.');
        after = 'Pentru anulare, deschide linkul și confirmă acțiunea. Păstrează linkul privat: oferă acces la anularea acestei rezervări.\nAnulează rezervarea: ' + cancel + '\n\nÎți mulțumim că ai ales Spotivity!\nAi întrebări legate de rezervarea ta?\nChat cu baza sportivă: ' + appAction(siteURL, 'chat', booking);
        content = section('Detalii rezervare') + rowsHTML(rows) + amountHTML + paragraph(payment) + actionsHTML(actions) + notes.map(note).join('') + `<p style="margin:16px 0 22px;font-size:13px;line-height:1.6"><a href="${escapeHTML(cancel)}" style="color:#315b40;text-decoration:underline">Anulează rezervarea</a> — deschide linkul și confirmă acțiunea. Păstrează acest link privat.</p>` + paragraph('Îți mulțumim că ai ales Spotivity!') + section('Ai întrebări legate de rezervarea ta?') + actionsHTML([{ label: 'Chat cu baza sportivă', href: appAction(siteURL, 'chat', booking), secondary: true }]);
        break;
      }
      case 'booking_created_owner':
        title = 'Rezervare nouă'; subject = `Rezervare nouă: ${line(booking.courtName)} · ${BRAND}`;
        introduction = 'A fost înregistrată o nouă rezervare pentru baza ta sportivă.';
        actions = [{ label: 'Deschide în Panoul de Administrare', href: appAction(siteURL, 'admin', booking) }, { label: 'Gestionează rezervarea', href: appAction(siteURL, 'reservation', booking), secondary: true }, { label: 'Chat cu clientul', href: appAction(siteURL, 'chat', booking), secondary: true }];
        after = 'Rezervarea este confirmată și apare în calendarul bazei.';
        content = section('Detalii rezervare') + rowsHTML(rows) + section('Detalii client') + rowsHTML(contacts) + amountHTML + paragraph(payment) + note(after) + actionsHTML(actions);
        break;
      case 'booking_cancelled_client':
      case 'booking_cancelled_owner': {
        const lateCancellation = input.kind === 'booking_cancelled_client' ? input.lateCancellation : undefined;
        title = booking.remainingHours?.length ? (owner ? 'O rezervare a fost anulată parțial' : 'O parte din rezervare a fost anulată') : owner ? 'O rezervare a fost anulată' : 'Rezervarea ta a fost anulată';
        subject = `Rezervare anulată: ${line(booking.courtName)} · ${BRAND}`;
        introduction = booking.remainingHours?.length ? `Orele afișate mai jos au fost anulate. Orele păstrate în rezervare: ${booking.remainingHours.map(line).join(', ')}.` : owner ? 'Anularea rezervării de mai jos a fost înregistrată. Intervalele eliberate pot fi rezervate din nou.' : `Anularea rezervării tale la ${line(booking.baseName) || line(booking.courtName)} a fost înregistrată cu succes. Mai jos găsești detaliile orelor anulate.`;
        if (lateCancellation) {
          title = booking.remainingHours?.length ? 'Anulare târzie a unei părți din rezervare' : 'Anulare târzie a rezervării';
          subject = `Anulare târzie: ${line(booking.courtName)} · ${BRAND}`;
          const occurrence = lateCancellation.totalCount === 1 ? 'Aceasta este prima anulare târzie înregistrată pentru tine.' : `Aceasta este a ${lateCancellation.totalCount}-a anulare târzie înregistrată pentru tine.`;
          notes.push('Ai anulat cel puțin un interval cu mai puțin de o oră înainte de începere sau după ce acesta începuse.', occurrence);
          rows.push({ label: 'Anulări târzii în total', value: String(lateCancellation.totalCount) });
          if (lateCancellation.incidentTotalCount !== undefined) rows.push({ label: 'Abateri în total (neprezentări și anulări târzii)', value: String(lateCancellation.incidentTotalCount) });
        }
        if (!owner) notes.push(LATE_CANCELLATION_POLICY_WARNING);
        rows.push({ label: 'Valoarea orelor anulate', value: money });
        actions = owner ? [{ label: 'Administrează rezervările', href: appAction(siteURL, 'admin', booking) }] : [{ label: 'Găsește un teren', href: siteURL }, { label: 'Accesează contul', href: appAction(siteURL, 'account'), secondary: true }];
        after = owner ? '' : booking.remainingHours?.length ? 'Au fost eliberate numai orele anulate. Restul rezervării tale rămâne neschimbat. Îți mulțumim că ai ales Spotivity!' : 'Orele anulate au fost eliberate. Când ești pregătit pentru următorul meci, poți alege un alt teren pe Spotivity. Ne vedem pe teren!';
        content = (owner ? '' : section('Detalii anulare')) + rowsHTML(rows) + (owner ? section('Detalii client') + rowsHTML(contacts) : note(booking.remainingHours?.length ? 'Orele păstrate în rezervare rămân confirmate. Valoarea de mai sus descrie numai orele anulate.' : 'Rezervarea este anulată. Valoarea de mai sus descrie orele anulate și nu reprezintă o solicitare de plată.')) + notes.map(note).join('') + actionsHTML(actions) + (after ? paragraph(after) : '');
        break;
      }
      default: throw new TypeError('Unsupported transactional email kind');
    }
    rows = [...rows, ...contacts];
    if (created) rows.push({ label: amountLabel, value: money }, { label: 'Plată', value: payment });
  }
  subject = line(subject);
  const support = `Ai nevoie de ajutor? Scrie-ne la ${TRANSACTIONAL_SUPPORT_EMAIL}.`;
  const text = [BRAND, title, '', greeting, introduction, '', ...rows.filter(row => row.value).map(({ label, value, href }) => `${label}: ${value}${href ? ` (${href})` : ''}`), '', ...actions.map(({ label, href }) => `${label}: ${href}`), '', ...notes, after, '', support, '', footer, `Site: ${siteURL}`].filter((part, i, parts) => part !== '' || (i > 0 && parts[i - 1] !== '')).join('\n');
  const logoURL = new URL('assets/imagini/spotivity-96.png', siteURL).href;
  const html = `<!doctype html><html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHTML(subject)}</title></head><body style="margin:0;padding:0;background:#edf2eb;color:#172b20;font-family:Arial,Helvetica,sans-serif"><div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#edf2eb;font-size:1px;line-height:1px">${escapeHTML(title)}</div><table role="presentation" cellpadding="0" cellspacing="0" width="100%" bgcolor="#edf2eb" style="background:#edf2eb"><tr><td align="center" style="padding:24px 12px"><!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0"><tr><td><![endif]--><table role="presentation" cellpadding="0" cellspacing="0" width="100%" bgcolor="#ffffff" style="width:100%;max-width:600px;background:#ffffff;border-radius:18px;overflow:hidden"><tr><td bgcolor="#101a14" style="padding:23px 24px;background:#101a14"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding-right:13px"><img src="${escapeHTML(logoURL)}" width="46" height="46" alt="" style="display:block;width:46px;height:46px;border:0"></td><td style="font-size:24px;line-height:1.2;font-weight:700;color:#d8b66a">Spotivity</td></tr></table></td></tr><tr><td style="padding:27px 24px"><h1 style="margin:0 0 21px;font-size:25px;line-height:1.3;color:#172b20;font-weight:700;overflow-wrap:anywhere;word-break:break-word">${escapeHTML(title)}</h1>${paragraph(greeting)}${paragraph(introduction)}${content}<p style="margin:22px 0 0;font-size:13px;line-height:1.7;color:#536454;overflow-wrap:anywhere">Ai nevoie de ajutor? Scrie-ne la <a href="mailto:${TRANSACTIONAL_SUPPORT_EMAIL}" style="color:#315b40;text-decoration:underline;word-break:break-word">${TRANSACTIONAL_SUPPORT_EMAIL}</a>.</p></td></tr><tr><td bgcolor="#f5f7f2" style="padding:20px 24px;background:#f5f7f2;font-size:11px;line-height:1.7;color:#667262;overflow-wrap:anywhere;word-break:break-word">${escapeHTML(footer)}<br><a href="${escapeHTML(siteURL)}" style="color:#315b40;text-decoration:underline">Deschide Spotivity</a></td></tr></table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>`;
  return { to, subject, html, text };
}
