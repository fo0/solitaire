import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const DIST_DIR = path.resolve(process.cwd(), process.argv[2] || 'dist');
const PORT = Number(process.argv[3] || process.env.PORT || 4173);
const BASE_PREFIX = '/solitaire';

const MIME_TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'application/javascript; charset=utf-8'],
  ['.mjs', 'application/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
  ['.ico', 'image/x-icon'],
  ['.json', 'application/json; charset=utf-8'],
  ['.webmanifest', 'application/manifest+json; charset=utf-8'],
]);

const server = http.createServer((req, res) => {
  const rawUrl = req.url || '/';
  const pathname = decodeURIComponent(rawUrl.split('?')[0] || '/');

  if (pathname === '/' || pathname === BASE_PREFIX) {
    res.writeHead(302, { Location: `${BASE_PREFIX}/` });
    res.end();
    return;
  }

  if (!pathname.startsWith(`${BASE_PREFIX}/`)) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  const relPath = pathname.slice(BASE_PREFIX.length + 1) || 'index.html';
  const resolved = path.resolve(DIST_DIR, relPath);
  if (!resolved.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  let filePath = resolved;
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    if (relPath.includes('.')) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    filePath = path.join(DIST_DIR, 'index.html');
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES.get(ext) || 'application/octet-stream';
  const headers = { 'Content-Type': contentType };
  if (filePath.endsWith('version.json') || filePath.endsWith('sw.js')) {
    headers['Cache-Control'] = 'no-store';
  }

  res.writeHead(200, headers);
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Serving ${DIST_DIR} at http://127.0.0.1:${PORT}${BASE_PREFIX}/`);
});
