// Notificación «pedido nuevo» al celular de la cocinera, aunque tenga la página cerrada (Web Push).
// Va SIN contenido: solo despierta al celular y public/sw.js muestra un texto fijo. Así los datos del
// cliente no pasan por Google ni Apple, y no hace falta ninguna librería.
//
// Las llaves del servicio se crean solas la primera vez y se guardan en el almacén (se mudan con todo).

import { generateKeyPairSync, createPrivateKey, sign } from 'node:crypto';
import { leer, crear } from './almacen.mjs';

// Solo servicios de avisos conocidos: el servidor no debe llamar a cualquier dirección que le manden.
const SERVICIOS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];

export function destinoValido(d) {
  try {
    const u = new URL(d);
    return typeof d === 'string' && d.length < 1000 && u.protocol === 'https:' && !u.port && SERVICIOS.some((r) => r.test(u.hostname));
  } catch {
    return false;
  }
}

async function llaves() {
  const ya = await leer('ajustes', 'avisos');
  if (ya) return ya;
  const jwk = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
  const publica = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64url');
  await crear('ajustes', 'avisos', { jwk, publica }); // si otra solicitud la creó antes, vale la suya
  return leer('ajustes', 'avisos');
}

export const llavePublica = async () => (await llaves()).publica;

export function firmar({ jwk, publica }, destino, sitio) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const cuerpo = `${b64({ typ: 'JWT', alg: 'ES256' })}.${b64({ aud: new URL(destino).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: sitio })}`;
  const firma = sign('sha256', Buffer.from(cuerpo), { key: createPrivateKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return `vapid t=${cuerpo}.${firma}, k=${publica}`;
}

/** Avisa a cada celular. Devuelve los que ya no existen, para borrarlos. */
export async function avisar(destinos, sitio, fetchImpl = fetch) {
  const ll = await llaves();
  const muertos = [];
  await Promise.all(
    destinos.map(async (d) => {
      try {
        const r = await fetchImpl(d, { method: 'POST', headers: { authorization: firmar(ll, d, sitio), ttl: '3600', urgency: 'high', 'content-length': '0' }, signal: AbortSignal.timeout(3000) });
        if (r.status === 404 || r.status === 410) muertos.push(d);
        else if (!r.ok) console.warn('[avisos] el servicio contestó', r.status);
      } catch (e) {
        console.warn('[avisos]', e.name);
      }
    }),
  );
  return muertos;
}
