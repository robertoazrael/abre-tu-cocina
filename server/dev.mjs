// Servidor local: sirve /public, /api/* y /m/* (igual que en Netlify). Uso: npm run dev
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { manejar } from './http.mjs';

const raiz = fileURLToPath(new URL('../public/', import.meta.url));
const PUERTO = Number(process.env.PORT || 8788);
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
};

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/m/')) {
    const cuerpo = req.method === 'POST' ? await new Promise((ok) => {
      const partes = [];
      req.on('data', (c) => partes.push(c));
      req.on('end', () => ok(Buffer.concat(partes)));
    }) : undefined;
    const r = await manejar(new Request(url, { method: req.method, headers: req.headers, body: cuerpo }), {
      ip: req.socket.remoteAddress,
      plantilla: () => readFile(join(raiz, 'menu.html'), 'utf8'),
    });
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(await r.text());
    return;
  }
  let ruta = normalize(join(raiz, decodeURIComponent(url.pathname)));
  if (!ruta.startsWith(raiz)) return res.writeHead(403).end();
  try {
    if ((await stat(ruta)).isDirectory()) ruta = join(ruta, 'index.html');
    const datos = await readFile(ruta);
    res.writeHead(200, { 'content-type': TIPOS[extname(ruta)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(datos);
  } catch {
    res.writeHead(404).end('No encontrado');
  }
}).listen(PUERTO, () => console.log(`Abre tu cocina → http://localhost:${PUERTO}`));
