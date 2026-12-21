// One-click unsubscribe from client announcements (migration 061, RFC 8058).
// Mail apps (Gmail's "Unsubscribe" button) POST "List-Unsubscribe=One-Click" to the URL in the
// List-Unsubscribe header: that POST unsubscribes, without an account, the signed token being the proof.
// A GET never changes anything (link scanners open links by themselves): it sends the person to the
// page https://spotivity.ro/dezabonare/, which asks before unsubscribing.
type Config = { url: string; anonKey: string };
type Dependencies = { fetch?: typeof fetch };

const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[0-9a-f]{32}$/;
const PAGE = 'https://spotivity.ro/dezabonare/';
const HEADERS = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };

export function createHandler(config: Config, dependencies: Dependencies = {}) {
  const transport = dependencies.fetch ?? fetch;
  const base = config.url.replace(/\/$/, '');
  const text = (body: string, status: number) => new Response(body, { status, headers: { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8' } });
  return async function handler(request: Request): Promise<Response> {
    const token = new URL(request.url).searchParams.get('t') ?? '';
    if (request.method === 'GET' || request.method === 'HEAD') {
      const target = TOKEN.test(token) ? `${PAGE}?t=${token}` : PAGE;
      return new Response(null, { status: 303, headers: { ...HEADERS, Location: target } });
    }
    if (request.method !== 'POST') return text('Folosește POST.', 405);
    if (!TOKEN.test(token)) return text('Linkul de dezabonare nu este valid.', 400);
    if (!base || !config.anonKey) return text('Serviciul nu este disponibil acum.', 503);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await transport(`${base}/rest/v1/rpc/announcement_unsubscribe`, {
        method: 'POST', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', apikey: config.anonKey, Authorization: `Bearer ${config.anonKey}` },
        body: JSON.stringify({ p_token: token, p_subscribed: false }),
      });
      if (response.status === 400) return text('Linkul de dezabonare nu este valid.', 400);
      if (!response.ok) return text('Nu am putut face dezabonarea acum. Încearcă din nou.', 502);
      return text('Te-ai dezabonat de la anunțurile Spotivity.', 200);
    } catch {
      return text('Nu am putut face dezabonarea acum. Încearcă din nou.', 502);
    } finally {
      clearTimeout(timer);
    }
  };
}
