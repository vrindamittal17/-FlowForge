/**
 * Lightweight static server for the built frontend with API proxy.
 * Used for local preview/testing when the full Vite dev server is too heavy.
 * (Production deploys use Vercel + VITE_API_URL, not this file.)
 */
import http from 'http';
import net from 'net';
import fs from 'fs';
import path from 'path';

const DIST = path.resolve('dist');
const PORT = 5173;
const BACKEND = 'http://localhost:5000';
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png' };

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url.startsWith('/api') || url.startsWith('/socket.io')) {
    const proxy = http.request({ host: 'localhost', port: 5000, path: req.url, method: req.method, headers: { ...req.headers, host: 'localhost:5000' } }, (up) => {
      res.writeHead(up.statusCode, up.headers);
      up.pipe(res);
    });
    proxy.on('error', () => { res.writeHead(502); res.end('bad gateway'); });
    req.pipe(proxy);
    return;
  }
  let file = path.join(DIST, url === '/' ? 'index.html' : url);
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html'); // SPA fallback
  const ext = path.extname(file);
  res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
// Proxy WebSocket upgrades (Socket.IO realtime) to the backend
server.on('upgrade', (req, socket, head) => {
  const upstream = net.connect(5000, 'localhost', () => {
    upstream.write(
      `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n` +
      Object.entries({ ...req.headers, host: 'localhost:5000' }).map(([k, v]) => `${k}: ${v}`).join('\r\n') +
      '\r\n\r\n'
    );
    if (head && head.length) upstream.write(head);
    upstream.pipe(socket);
    socket.pipe(upstream);
  });
  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
});

server.listen(PORT, '0.0.0.0', () => console.log(`preview server on :${PORT} -> backend ${BACKEND}`));
