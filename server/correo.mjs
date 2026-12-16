// Manda correos (códigos para entrar y avisos de la cuenta) con la API de Resend.
// Para cambiar de proveedor basta con reescribir mandar(). Sin RESEND_API_KEY no sale nada: en pruebas
// y en modo de ejemplo el correo se queda en `buzon` (y se ve en la consola); en un sitio real, avisa.

export const buzon = [];
export const SOPORTE = () => process.env.CORREO_SOPORTE || 'soporte@abcweb.mx';
const DE = () => process.env.CORREO_DE || 'Abre tu Cocina <acceso@abretucocina.com>';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** `lineas`: párrafos en texto. `destacado`: lo que debe verse grande (el código). `boton`: { texto, url, luego }. */
export async function mandar({ para, asunto, lineas, destacado = '', boton, responderA }, fetchImpl = fetch) {
  const texto = [lineas[0], boton && `${boton.texto}: ${boton.url}`, boton?.luego, destacado, ...lineas.slice(1), 'Abre tu Cocina · abretucocina.com'].filter(Boolean).join('\n\n');
  const p = (t) => `<p style="margin:0 0 14px;font:17px/1.5 Arial,sans-serif;color:#172448">${esc(t).replace(/\n/g, '<br>')}</p>`;
  const html = `<div style="max-width:460px;margin:0 auto;padding:20px">${p(lineas[0])}${boton ? `<p style="margin:0 0 18px"><a href="${esc(boton.url)}" style="display:block;padding:16px;background:#FFCF4A;border:2px solid #172448;border-radius:14px;text-align:center;text-decoration:none;font:700 20px/1.2 Arial,sans-serif;color:#172448">${esc(boton.texto)}</a></p>${p(boton.luego)}` : ''}${destacado ? `<p style="margin:0 0 16px;padding:14px;background:#FFF1CC;border-radius:12px;text-align:center;font:700 34px/1.2 Arial,sans-serif;letter-spacing:6px;color:#172448">${esc(destacado)}</p>` : ''}${lineas.slice(1).map(p).join('')}<p style="margin:20px 0 0;font:13px Arial,sans-serif;color:#4f587a">Abre tu Cocina · abretucocina.com</p></div>`;
  const clave = process.env.RESEND_API_KEY;
  if (!clave) {
    if (process.env.DATOS_DIR !== ':memoria:' && process.env.MODO_EJEMPLO !== '1') throw Object.assign(new Error('Por ahora no podemos mandar correos. Intenta más tarde.'), { status: 503, publico: true });
    buzon.push({ para, asunto, texto, responderA });
    if (process.env.MODO_EJEMPLO === '1') console.log(`[correo de prueba] ${para} · ${asunto}${boton ? ` · ${boton.url}` : ''}`);
    return;
  }
  const r = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${clave}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: DE(), to: [para], subject: asunto, text: texto, html, ...(responderA ? { reply_to: responderA } : {}) }),
    signal: AbortSignal.timeout(8000),
  }).catch((e) => ({ ok: false, status: e.name }));
  if (!r.ok) {
    console.error('[correo] no salió:', r.status); // sin la dirección ni el código
    throw Object.assign(new Error('No pudimos mandar el correo. Espera un momento e intenta otra vez.'), { status: 502, publico: true });
  }
}
