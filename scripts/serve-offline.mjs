/**
 * Serves the built offline app (out/) for this computer or the local
 * network:  npm run build && npm start   (PORT=3001 by default)
 * Any static host works too (Netlify, Cloudflare Pages, GitHub Pages...) as
 * long as /courses/* and /scheduler/schedule/* fall back to their [course].html.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.join(process.cwd(), 'out');
const PORT = Number(process.env.PORT) || 3001;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain' };
const DYNAMIC = [
  [/^\/courses\/[^/]+$/, '/courses/[course].html'],
  [/^\/scheduler\/schedule\/[^/]+$/, '/scheduler/schedule/[course].html'],
];
const exists = (p) => { try { return fs.statSync(path.join(OUT, p)).isFile(); } catch { return false; } };
function fileFor(pathname) {
  let p = decodeURIComponent(pathname).replace(/\/+$/, '') || '/';
  if (p.includes('..')) return null;
  if (p === '/') return '/index.html';
  if (exists(p)) return p;
  if (exists(p + '.html')) return p + '.html';
  if (exists(p + '/index.html')) return p + '/index.html';
  for (const [re, file] of DYNAMIC) if (re.test(p)) return file;
  return null;
}
if (!fs.existsSync(path.join(OUT, 'index.html'))) {
  console.error('No build found. Run `npm run build` first.');
  process.exit(1);
}
http
  .createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    const file = fileFor(pathname) || '/404.html';
    const status = fileFor(pathname) ? 200 : 404;
    const ext = path.extname(file);
    res.writeHead(status, {
      'Content-Type': TYPES[ext] || 'application/octet-stream',
      // the app shell and its file list must always be fresh; hashed assets never change
      'Cache-Control': file.startsWith('/_next/static/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      ...(file === '/sw.js' ? { 'Service-Worker-Allowed': '/' } : {}),
    });
    fs.createReadStream(path.join(OUT, file)).pipe(res);
  })
  .listen(PORT, () => console.log(`CMI Scheduler (offline build) on http://localhost:${PORT}`));
