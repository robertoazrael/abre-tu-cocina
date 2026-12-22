// Servidor completo y portátil: páginas, /api/* y /m/*. El mismo programa corre en tu computadora
// (npm run dev), en Docker o en cualquier máquina con Node 20+. En Netlify no se usa: ahí la página
// la sirve su CDN y netlify/functions/api.mjs llama al mismo manejar().
//
//   PORT            puerto (8788)
//   DATOS_DIR       carpeta donde se guardan los datos (en Docker: /datos)
//   DIR_PUBLICO     carpeta de la página (public; en Docker, la versión construida)
//   URL_PUBLICA     https://tudominio.com — para armar los enlaces detrás de un proxy
//   CONFIAR_PROXY=1 tomar la IP de la persona de x-forwarded-for. Solo si SIEMPRE hay un proxy tuyo enfrente.

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { manejar, MAX_FOTO_BYTES } from './http.mjs';

const MAX_CUERPO = MAX_FOTO_BYTES; // el más grande; cada ruta pone después su propio límite
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
};
const SEGURIDAD = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };

function leerCuerpo(req) {
  return new Promise((ok, mal) => {
    const partes = [];
    let largo = 0;
    req.on('data', (c) => {
      largo += c.length;
      if (largo <= MAX_CUERPO) partes.push(c); // lo que sobra se descarta sin guardarlo
    });
    req.on('end', () => ok(largo > MAX_CUERPO ? null : Buffer.concat(partes)));
    req.on('error', mal);
  });
}

// El proxy AGREGA la IP al final; lo que venga antes lo pudo inventar quien llama.
const ipDe = (req) => (process.env.CONFIAR_PROXY === '1' && req.headers['x-forwarded-for']?.split(',').pop().trim()) || req.socket.remoteAddress || 'anon';

export function crearServidor({ raiz = resolve(process.env.DIR_PUBLICO || fileURLToPath(new URL('../public/', import.meta.url))) } = {}) {
  const responder = (res, status, cuerpo, encabezados = {}) => res.writeHead(status, { ...SEGURIDAD, ...encabezados }).end(cuerpo);

  async function atender(req, res) {
    let url, camino;
    try {
      url = new URL(req.url, process.env.URL_PUBLICA || `http://${req.headers.host}`);
      camino = decodeURIComponent(url.pathname);
    } catch {
      return responder(res, 400, 'Dirección no válida');
    }
    if (camino === '/salud') return responder(res, 200, 'ok', { 'cache-control': 'no-store' });

    if (camino.startsWith('/api/') || camino.startsWith('/m/')) {
      const cuerpo = ['GET', 'HEAD'].includes(req.method) ? undefined : await leerCuerpo(req);
      if (cuerpo === null) return responder(res, 413, JSON.stringify({ error: 'Solicitud demasiado grande.' }), { 'content-type': 'application/json' });
      const r = await manejar(new Request(url, { method: req.method, headers: req.headers, body: cuerpo }), {
        ip: ipDe(req),
        plantilla: () => readFile(join(raiz, 'menu.html'), 'utf8'),
      });
      return responder(res, r.status, Buffer.from(await r.arrayBuffer()), Object.fromEntries(r.headers));
    }

    if (!['GET', 'HEAD'].includes(req.method)) return responder(res, 405, 'Método no permitido');
    let archivo = resolve(raiz, '.' + camino);
    if (archivo !== raiz && !archivo.startsWith(raiz + sep)) return responder(res, 403, 'No permitido');
    try {
      // Direcciones sin «.html», igual que en Netlify: /privacidad, /terminos, /eliminacion-datos.
      if (!extname(archivo) && (await stat(archivo + '.html').catch(() => null))) archivo += '.html';
      if ((await stat(archivo)).isDirectory()) archivo = join(archivo, 'index.html');
      const datos = await readFile(archivo);
      // Los archivos con ?v=<huella> nunca cambian; los demás se vuelven a pedir.
      const cache = url.searchParams.has('v') ? 'public, max-age=31536000, immutable' : 'no-cache';
      return responder(res, 200, datos, { 'content-type': TIPOS[extname(archivo)] || 'application/octet-stream', 'cache-control': cache });
    } catch {
      return responder(res, 404, 'No encontrado');
    }
  }

  return createServer((req, res) =>
    atender(req, res).catch((e) => {
      console.error(e);
      if (!res.headersSent) responder(res, 500, 'Algo falló. Intenta de nuevo.');
      else res.end();
    }),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const puerto = Number(process.env.PORT || 8788);
  const s = crearServidor().listen(puerto, () => console.log(`Abre tu cocina → http://localhost:${puerto}`));
  // Docker avisa con SIGTERM: se terminan las solicitudes en curso antes de cerrar.
  for (const senal of ['SIGTERM', 'SIGINT']) process.on(senal, () => { s.close(() => process.exit(0)); s.closeIdleConnections(); });
}
