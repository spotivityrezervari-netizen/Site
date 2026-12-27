import { renderAdminInvitationMail } from '../_shared/admin-invitation-mail.ts';
import { TRANSACTIONAL_SUPPORT_EMAIL } from '../_shared/transactional-mail.ts';

// Creates an administrator invitation for the signed-in superadmin.
// Authority stays in Postgres: the RPC runs with the caller's own JWT and
// requires a superadmin with an aal2 (MFA) session. This function only adds
// what the database must never see: the raw 256-bit token, sent to the
// invited mailbox. Only its SHA-256 is stored. No service key is used.
type Config = { url: string; anonKey: string; resendKey?: string; mailFrom?: string };
type Dependencies = { fetch?: typeof fetch; randomBytes?: (size: number) => Uint8Array };
type Json = Record<string, any>;

const SITE = 'https://spotivity.ro/';
const MAX_BODY = 16384;
const COURT_ID = /^[0-9A-Za-z-]{1,64}$/;
const CONTROL = /[\x00-\x1f\x7f]/;

class ApiError extends Error {
  status: number; code: string;
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}
const invalid = (message = 'Verifică datele completate.') => new ApiError(400, 'invalid_input', message);
const unavailable = () => new ApiError(503, 'service_unavailable', 'Serviciul nu este disponibil momentan. Încearcă din nou.');

function allowedOrigin(origin: string | null): boolean {
  if (!origin || origin === 'https://spotivity.ro' || origin === 'https://www.spotivity.ro'
    || origin === 'https://spotivityrezervari-netizen.github.io') return true;
  try { const url = new URL(origin); return url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) && url.origin === origin; } catch { return false; }
}
const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
function base64url(bytes: Uint8Array): string {
  let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const BASE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Either a list of courts or a whole base (062): never both.
function parseInput(raw: unknown): { email: string; name: string; courtIds: string[]; baseId?: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw invalid();
  const input = raw as Json;
  if (Object.keys(input).some(key => !['email', 'name', 'court_ids', 'base_id'].includes(key))) throw invalid();
  if (typeof input.email !== 'string' || typeof input.name !== 'string') throw invalid();
  const wholeBase = input.base_id !== undefined;
  if (wholeBase ? input.court_ids !== undefined : !Array.isArray(input.court_ids)) throw invalid();
  const email = input.email.trim().toLowerCase();
  if (email.length < 3 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw invalid('Adresa de email nu este validă.');
  const name = input.name.trim();
  if ([...name].length < 2 || [...name].length > 120 || CONTROL.test(name)) throw invalid('Completează numele (2–120 caractere).');
  if (wholeBase) {
    if (typeof input.base_id !== 'string' || !BASE_ID.test(input.base_id)) throw invalid('Alege baza sportivă.');
    return { email, name, courtIds: [], baseId: input.base_id };
  }
  const courtIds = [...new Set(input.court_ids.map((id: unknown) => typeof id === 'number' && Number.isSafeInteger(id) ? String(id) : id))];
  if (courtIds.length < 1 || courtIds.length > 50 || courtIds.some(id => typeof id !== 'string' || !COURT_ID.test(id))) throw invalid('Alege cel puțin un teren.');
  return { email, name, courtIds: courtIds as string[] };
}
function databaseError(status: number, data: Json): ApiError {
  const message = String(data?.message ?? '');
  if (status === 401 || /JWT|jwt/.test(message) || data?.code === 'PGRST301') return new ApiError(401, 'session_expired', 'Sesiunea a expirat. Conectează-te din nou.');
  if (/mfa_required/.test(message)) return new ApiError(403, 'mfa_required', 'Confirmă mai întâi codul de verificare în doi pași.');
  if (/Superadmin only/.test(message) || data?.code === '42501') return new ApiError(403, 'forbidden', 'Doar superadminul poate invita administratori.');
  if (/rate_limited/.test(message)) return new ApiError(429, 'rate_limit', 'Ai trimis prea multe invitații azi. Încearcă mâine.');
  if (/already_superadmin/.test(message)) return invalid('Această adresă aparține deja unui superadmin.');
  if (/invalid_email/.test(message)) return invalid('Adresa de email nu este validă.');
  if (/invalid_name/.test(message)) return invalid('Completează numele (2–120 caractere).');
  if (/base_without_courts/.test(message)) return invalid('Baza nu are încă niciun teren. Adaugă un teren, apoi invită administratorul.');
  if (/invalid_base/.test(message)) return invalid('Baza nu mai există. Reîncarcă lista.');
  if (/invalid_courts/.test(message)) return invalid('Unul dintre terenuri nu mai există. Reîncarcă lista.');
  if (status >= 500) return unavailable();
  return invalid('Invitația nu a putut fi creată.');
}

export function createHandler(config: Config, dependencies: Dependencies = {}) {
  const transport = dependencies.fetch ?? fetch;
  const randomBytes = dependencies.randomBytes ?? ((size: number) => crypto.getRandomValues(new Uint8Array(size)));
  const base = config.url.replace(/\/$/, '');
  const from = config.mailFrom || 'Spotivity <noreply@spotivity.ro>';
  async function timed(url: string, options: RequestInit, ms: number): Promise<Response> {
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), ms);
    try { return await transport(url, { ...options, signal: controller.signal }); }
    finally { clearTimeout(timer); }
  }
  async function sendMail(invitation: Json, url: string): Promise<boolean> {
    if (!config.resendKey) return false;
    try {
      const mail = renderAdminInvitationMail({ email: invitation.email, name: invitation.name, courts: invitation.courts, baseName: invitation.base_name, url, expiresAt: invitation.expires_at });
      const response = await timed('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.resendKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `admin-invitation-${invitation.id}` },
        body: JSON.stringify({ from, to: [mail.to], reply_to: TRANSACTIONAL_SUPPORT_EMAIL, subject: mail.subject, html: mail.html, text: mail.text }),
      }, 15000);
      return response.ok;
    } catch { return false; }
  }
  return async function handler(request: Request): Promise<Response> {
    const origin = request.headers.get('origin');
    const cors: Record<string, string> = { 'Vary': 'Origin', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Max-Age': '600', 'Cache-Control': 'no-store' };
    if (origin && allowedOrigin(origin)) cors['Access-Control-Allow-Origin'] = origin;
    const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' } });
    try {
      if (!allowedOrigin(origin)) throw new ApiError(403, 'forbidden', 'Origine nepermisă.');
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
      if (request.method !== 'POST') return reply({ error: 'Folosește POST.', code: 'invalid_input' }, 405);
      if (!config.url || !config.anonKey) throw unavailable();
      const authorization = request.headers.get('authorization') ?? '';
      if (!/^Bearer [A-Za-z0-9._-]{16,10000}$/.test(authorization)) throw new ApiError(401, 'session_expired', 'Conectează-te ca superadmin.');
      if (!/^application\/json\b/i.test(request.headers.get('content-type') ?? '')) throw invalid();
      const body = await request.text();
      if (new TextEncoder().encode(body).length > MAX_BODY) throw new ApiError(413, 'invalid_input', 'Cererea este prea mare.');
      let parsed: unknown; try { parsed = JSON.parse(body); } catch { throw invalid(); }
      const input = parseInput(parsed);

      const token = base64url(randomBytes(32));
      if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw unavailable();
      const tokenHash = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
      let response: Response;
      try {
        const rpc = input.baseId ? 'admin_create_base_invitation' : 'admin_create_invitation';
        const scope = input.baseId ? { p_base_id: input.baseId } : { p_court_ids: input.courtIds };
        response = await timed(`${base}/rest/v1/rpc/${rpc}`, {
          method: 'POST',
          headers: { apikey: config.anonKey, Authorization: authorization, 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_email: input.email, p_name: input.name, ...scope, p_token_hash: tokenHash }),
        }, 20000);
      } catch { throw unavailable(); }
      let data: Json; try { data = await response.json(); } catch { throw unavailable(); }
      if (!response.ok) throw databaseError(response.status, data);
      if (!data || typeof data.id !== 'string' || data.email !== input.email || !Array.isArray(data.courts)) throw unavailable();

      const link = `${SITE}#admin-invite=${token}`;
      const sent = await sendMail(data, link);
      // The link is shown to the superadmin only when the email could not be
      // sent, so they can deliver it another way. Otherwise it stays in the mailbox.
      return reply({ invitation: { id: data.id, email: data.email, name: data.name, courts: data.courts, expires_at: data.expires_at, ...(data.base_name ? { base_name: data.base_name } : {}) }, email_sent: sent, ...(sent ? {} : { link }) });
    } catch (error) {
      if (error instanceof ApiError) return reply({ error: error.message, code: error.code }, error.status);
      return reply({ error: 'Serviciul nu este disponibil momentan. Încearcă din nou.', code: 'service_unavailable' }, 503);
    }
  };
}
