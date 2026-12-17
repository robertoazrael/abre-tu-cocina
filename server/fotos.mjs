// Fotos de productos y logos. Viven en Cloudflare R2 (o cualquier servicio compatible con S3) y, si no
// está configurado, en el mismo almacén que lo demás. Para mudarse solo cambian las variables:
//   R2_CUENTA (o R2_ENDPOINT completo) · R2_LLAVE · R2_SECRETO · R2_ESPACIO
//   FOTOS_URL  dirección pública del espacio, ej. https://fotos.abretucocina.com (opcional: si falta, las sirve el servidor)
//
// El celular las manda ya recortadas y en JPEG. El nombre empieza con la huella de su cocina: así
// nadie puede borrar ni cambiar la foto de otra.

import { createHash, createHmac, randomBytes } from 'node:crypto';
import { leer, guardar, borrar } from './almacen.mjs';

export const MAX_FOTO = 700_000; // caracteres en base64
const RE = /^[a-f0-9]{12}-[a-f0-9]{16}$/;
const sha = (x) => createHash('sha256').update(x).digest('hex');
const firma = (k, x) => createHmac('sha256', k).update(x).digest();
const falla = (mensaje, status = 400) => Object.assign(new Error(mensaje), { status });
const prefijo = (cocina) => sha(`foto:${cocina}`).slice(0, 12);

const r2 = () => {
  const e = process.env;
  const punto = e.R2_ENDPOINT || (e.R2_CUENTA && `https://${e.R2_CUENTA}.r2.cloudflarestorage.com`);
  return punto && e.R2_LLAVE && e.R2_SECRETO && e.R2_ESPACIO ? { punto: punto.replace(/\/+$/, ''), llave: e.R2_LLAVE, secreto: e.R2_SECRETO, espacio: e.R2_ESPACIO } : null;
};
export const baseFotos = () => (r2() && process.env.FOTOS_URL ? process.env.FOTOS_URL.replace(/\/+$/, '') : '/api/foto');

/** Solicitud firmada (AWS Signature v4), sin dependencias. */
export function firmar(c, metodo, clave, cuerpo = '', ahora = new Date()) {
  const url = new URL(`${c.punto}/${c.espacio}/${clave}`);
  const t = ahora.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const alcance = `${t.slice(0, 8)}/auto/s3/aws4_request`;
  const hash = sha(cuerpo);
  const enc = { host: url.host, 'x-amz-content-sha256': hash, 'x-amz-date': t };
  const nombres = Object.keys(enc).join(';');
  const solicitud = [metodo, url.pathname, '', ...Object.entries(enc).map(([k, v]) => `${k}:${v}`), '', nombres, hash].join('\n');
  const llave = ['auto', 's3', 'aws4_request'].reduce(firma, firma(`AWS4${c.secreto}`, t.slice(0, 8)));
  const { host, ...headers } = enc;
  return { url, headers: { ...headers, authorization: `AWS4-HMAC-SHA256 Credential=${c.llave}/${alcance}, SignedHeaders=${nombres}, Signature=${createHmac('sha256', llave).update(`AWS4-HMAC-SHA256\n${t}\n${alcance}\n${sha(solicitud)}`).digest('hex')}` } };
}
async function pedir(c, metodo, id, cuerpo) {
  const { url, headers } = firmar(c, metodo, `${id}.jpg`, cuerpo);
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
