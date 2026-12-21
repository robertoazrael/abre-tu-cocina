// Fotos de productos y logos. Viven en Cloudflare R2 (o cualquier servicio compatible con S3) y, si no
// está configurado, en el mismo almacén que lo demás. Para mudarse solo cambian las variables:
//   R2_CUENTA (o R2_ENDPOINT completo) · R2_LLAVE · R2_SECRETO · R2_ESPACIO
//   FOTOS_URL  dirección pública del espacio, ej. https://fotos.abretucocina.com (opcional: si falta, las sirve el servidor)
//
// El celular las manda ya recortadas y en JPEG. El nombre empieza con la huella de su cocina: así
// nadie puede borrar ni cambiar la foto de otra. En R2 quedan ordenadas por cocina:
//   cocinas/<huella de la cocina>/<foto>.jpg
// Las que se guardaron antes de conectar R2 se pasan desde el panel (/admin → Uso → Espacio).

import { createHash, createHmac, randomBytes } from 'node:crypto';
import { leer, guardar, borrar, listar } from './almacen.mjs';


export const MAX_FOTO = 700_000; // caracteres en base64
const RE = /^[a-f0-9]{12}-[a-f0-9]{16}$/;
const sha = (x) => createHash('sha256').update(x).digest('hex');
const firma = (k, x) => createHmac('sha256', k).update(x).digest();
const falla = (mensaje, status = 400) => Object.assign(new Error(mensaje), { status });
const prefijo = (cocina) => sha(`foto:${cocina}`).slice(0, 12);

export const r2 = () => {
  const e = process.env;
  const punto = e.R2_ENDPOINT || (e.R2_CUENTA && `https://${e.R2_CUENTA}.r2.cloudflarestorage.com`);
  return punto && e.R2_LLAVE && e.R2_SECRETO && e.R2_ESPACIO ? { punto: punto.replace(/\/+$/, ''), llave: e.R2_LLAVE, secreto: e.R2_SECRETO, espacio: e.R2_ESPACIO } : null;
};
export const baseFotos = () => (r2() && process.env.FOTOS_URL ? process.env.FOTOS_URL.replace(/\/+$/, '') : '/api/foto');

const enc3986 = (x) => encodeURIComponent(x).replace(/[!'()*]/g, (ch) => '%' + ch.charCodeAt(0).toString(16).toUpperCase());
/** Solicitud firmada (AWS Signature v4), sin dependencias. `consulta`: parámetros de la dirección (para listar). */
export function firmar(c, metodo, clave, cuerpo = '', ahora = new Date(), consulta = {}) {
  const url = new URL(`${c.punto}/${c.espacio}/${clave}`);
  const qs = Object.keys(consulta).sort().map((k) => `${enc3986(k)}=${enc3986(String(consulta[k]))}`).join('&');
  url.search = qs;
  const t = ahora.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const alcance = `${t.slice(0, 8)}/auto/s3/aws4_request`;
  const hash = sha(cuerpo);
  const enc = { host: url.host, 'x-amz-content-sha256': hash, 'x-amz-date': t };
  const nombres = Object.keys(enc).join(';');
  const solicitud = [metodo, url.pathname, qs, ...Object.entries(enc).map(([k, v]) => `${k}:${v}`), '', nombres, hash].join('\n');
  const llave = ['auto', 's3', 'aws4_request'].reduce(firma, firma(`AWS4${c.secreto}`, t.slice(0, 8)));
  const { host, ...headers } = enc;
  return { url, headers: { ...headers, authorization: `AWS4-HMAC-SHA256 Credential=${c.llave}/${alcance}, SignedHeaders=${nombres}, Signature=${createHmac('sha256', llave).update(`AWS4-HMAC-SHA256\n${t}\n${alcance}\n${sha(solicitud)}`).digest('hex')}` } };
}
/** Dónde vive cada foto dentro del espacio de R2: una carpeta por cocina. */
export const claveR2 = (id) => `cocinas/${id.slice(0, 12)}/${id.slice(13)}.jpg`;
async function pedir(c, metodo, id, cuerpo) {
  const { url, headers } = firmar(c, metodo, claveR2(id), cuerpo);
  const r = await fetch(url, { method: metodo, body: cuerpo, headers: cuerpo ? { ...headers, 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable' } : headers });
  if (!r.ok && r.status !== 404) throw new Error(`R2 contestó ${r.status}`);
  return r;
}

export async function subirFoto(s, { cocina, imagen } = {}) {
  if ((await leer('cocinas', String(cocina || '')))?.dueno !== s.clave) throw falla('No encontramos esa cocina en tu cuenta.', 404);
  if (typeof imagen !== 'string' || imagen.length > MAX_FOTO || !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(imagen)) throw falla('No pudimos leer esa foto. Prueba con otra.');
  const id = `${prefijo(cocina)}-${randomBytes(8).toString('hex')}`;
  const c = r2();
  if (c) await pedir(c, 'PUT', id, Buffer.from(imagen, 'base64'));
  else await guardar('fotos', id, { imagen });
  return { ok: true, foto: id };
}

export async function verFoto(id) {
  if (!RE.test(id || '')) return null;
  const c = r2();
  if (c) {
    const r = await pedir(c, 'GET', id);
    if (r.ok) return Buffer.from(await r.arrayBuffer());
  }
  const f = await leer('fotos', id); // también las de antes de conectar R2
  return f ? Buffer.from(f.imagen, 'base64') : null;
}

const usadas = (reg) => [reg?.negocio?.logo, ...(reg?.productos || []).map((p) => p.foto)].filter(Boolean);
/** Al guardar la cocina se borran las fotos que ya no usa. Si falla, no detiene nada. */
export async function limpiarFotos(cocina, antes, ahora) {
  const siguen = new Set(usadas(ahora));
  const c = r2();
  await Promise.all(usadas(antes).filter((id) => !siguen.has(id) && RE.test(id) && id.startsWith(prefijo(cocina))).map(async (id) => {
    if (c) await pedir(c, 'DELETE', id);
    await borrar('fotos', id);
  })).catch((e) => console.error('[fotos]', e.message));
}

// ---------- Para el panel ----------

/** Lista el espacio de R2 (todas las páginas, o solo una si `max`). Devuelve { cuantos, bytes }. */
export async function medirR2({ max } = {}) {
  const c = r2();
  if (!c) return null;
  let cuantos = 0, bytes = 0, sigue = null;
  do {
    const q = { 'list-type': 2, 'max-keys': max || 1000, ...(sigue ? { 'continuation-token': sigue } : {}) };
    const { url, headers } = firmar(c, 'GET', '', '', new Date(), q);
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`R2 contestó ${r.status}`);
    const xml = await r.text();
    for (const m of xml.matchAll(/<Size>(\d+)<\/Size>/g)) (cuantos++, (bytes += Number(m[1])));
    sigue = /<IsTruncated>true<\/IsTruncated>/.test(xml) && !max ? xml.match(/<NextContinuationToken>([^<]+)</)?.[1] : null;
  } while (sigue);
  return { cuantos, bytes };
}

/**
 * Pasa a R2 las fotos guardadas con los demás datos y las borra de ahí. Por tandas, para no pasarse
 * del tiempo de la función: devuelve cuántas pasó y cuántas quedan; se vuelve a tocar hasta que queden 0.
 */
export async function pasarFotosAR2({ segundos = 15 } = {}) {
  const c = r2();
  if (!c) throw falla('Faltan las variables de R2 en este sitio.', 409);
  const fin = Date.now() + segundos * 1000;
  const lista = (await listar('fotos')).filter((x) => RE.test(x.clave) && x.valor?.imagen);
  let pasadas = 0, fallas = 0;
  for (const { clave, valor } of lista) {
    if (Date.now() > fin) break;
    try {
      await pedir(c, 'PUT', clave, Buffer.from(valor.imagen, 'base64'));
      await borrar('fotos', clave);
      pasadas++;
    } catch (e) {
      fallas++;
      console.error('[fotos] no se pasó a R2:', e.message);
    }
  }
  return { pasadas, fallas, quedan: lista.length - pasadas };
}
