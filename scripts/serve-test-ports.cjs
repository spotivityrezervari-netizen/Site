// Windows test helper: serves 'Idee Site' on every port the browser tests expect.
// Usage: node scripts/serve-test-ports.cjs   (then, in another terminal, run the tests with CHROMIUM_PATH set)
// Unlike python -m http.server on Windows, it accepts bursts of parallel requests.
if (process.argv.length < 3) process.argv.push(require('path').join(__dirname, '..', 'Idee Site'), '8000', '8002', '8010', '8038', '8096', '8103', '8105', '8117', '8123');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(process.argv[2]);
const ports = process.argv.slice(3).map(Number);
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.avif':'image/avif','.ico':'image/x-icon','.xml':'application/xml','.txt':'text/plain','.woff2':'font/woff2','.webmanifest':'application/manifest+json'};
function handler(req, res) {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400); return res.end(); }
  let f = path.join(root, p);
  if (!f.startsWith(root)) { res.writeHead(403); return res.end(); }
  fs.stat(f, (e, st) => {
    if (!e && st.isDirectory()) {
      if (!p.endsWith('/')) { res.writeHead(301, {Location: p + '/' + (new URL(req.url,'http://x').search)}); return res.end(); }
      f = path.join(f, 'index.html');
    }
    fs.readFile(f, (err, data) => {
      if (err) { res.writeHead(404, {'Content-Type':'text/html'}); return res.end('Not found'); }
      res.writeHead(200, {'Content-Type': types[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Content-Length': data.length});
      res.end(req.method === 'HEAD' ? undefined : data);
    });
  });
}
for (const port of ports) http.createServer(handler).listen({port, host:'127.0.0.1', backlog: 1024}, () => console.log('ready', port));
