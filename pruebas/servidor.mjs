// Servidor local: node pruebas/servidor.mjs y abrir http://localhost:8080 (ver README).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import red from '../netlify/functions/red.mjs';
import previa from '../netlify/functions/previa.mjs';
import historial from '../netlify/functions/historial.mjs';
const raiz = new URL('../publico/', import.meta.url).pathname, TIPO = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const PUERTO = process.env.PORT || 8080;
createServer(async (q, s) => {
  const u = new URL(q.url, `http://localhost:${PUERTO}`);
  try {
    if (u.pathname.startsWith('/api/')) {
      const r = await (({ '/api/red': red, '/api/previa': previa })[u.pathname] || historial)(new Request(u));
      s.writeHead(r.status, Object.fromEntries(r.headers)); return s.end(await r.text());
    }
    if (u.pathname === '/config.js') { s.writeHead(200, { 'Content-Type': 'text/javascript' }); return s.end(`window.RED_CONFIG={mapboxToken:${JSON.stringify(process.env.MAPBOX_TOKEN || '')}};`) }
    const f = join(raiz, normalize(u.pathname === '/' ? '/index.html' : u.pathname));
    const c = await readFile(f); s.writeHead(200, { 'Content-Type': TIPO[extname(f)] || 'application/octet-stream' }); s.end(c);
  } catch { s.writeHead(404); s.end() }
}).listen(PUERTO, () => console.log(`http://localhost:${PUERTO}`));
