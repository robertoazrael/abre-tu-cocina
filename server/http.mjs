// Enrutador HTTP común (Netlify Function y servidor local).
//
//   GET  /api/agente            estado: ¿hay IA?, cupo de cocinas
//   POST /api/agente            corre el agente (entender | generar)
//   POST /api/registro          registro ligero: alias + WhatsApp o correo → sesión
//   GET  /api/registro          estado de la sesión (encabezado x-sesion)
//   POST /api/publicar          guarda el menú público con enlace corto (sesión o llave de dispositivo)
//   GET  /api/resumen           cifras anónimas: registros, cocinas, menús y qué venden (sin contactos)
//   GET  /api/prospectos?clave= CSV de prospectos para el dueño del proyecto (CLAVE_ADMIN)
//   GET  /m/<nombre>            menú publicado (HTML)
//   GET  /m/<nombre>/menu.json  menú publicado en JSON (formato abre-tu-cocina/menu)
//
// Protección de cuota de IA: sesión de registro + LIMITE_COCINAS por contacto + límite por IP
// + tope por instancia. El "ejemplo" fijo (sin IA) no necesita registro.

import { ejecutarAgente, MAX_REGISTRO_BYTES } from './agente.mjs';
import { registrar, sesion, quedanCocinas, contarCocina, exportarCSV, LIMITE_COCINAS } from './prospectos.mjs';
import { publicar, obtener, htmlMenu, huellaDispositivo, resumen } from './menus.mjs';

const VENTANA_MS = 10 * 60 * 1000;
const POR_IP = Number(process.env.LIMITE_POR_IP || 20); // solicitudes con IA por IP cada 10 min
const TOPE_INSTANCIA = Number(process.env.LIMITE_TOTAL || 300); // llamadas reales a Gemini por instancia
const visitas = new Map();
let usadasGemini = 0;

function limitar(ip, mapa = visitas, max = POR_IP) {
  const ahora = Date.now();
  const lista = (mapa.get(ip) || []).filter((t) => ahora - t < VENTANA_MS);
  if (lista.length >= max) return false;
  lista.push(ahora);
  mapa.set(ip, lista);
  if (mapa.size > 5000) mapa.clear();
  return true;
}
const registrosPorIp = new Map();
const publicacionesPorIp = new Map();

function json(status, cuerpo, extra = {}) {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra },
  });
}

async function leerJSON(req) {
  const largo = Number(req.headers.get('content-length') || 0);
  if (largo > MAX_REGISTRO_BYTES + 2000) throw Object.assign(new Error('Solicitud demasiado grande.'), { status: 413 });
  const crudo = await req.text();
  if (crudo.length > MAX_REGISTRO_BYTES + 2000) throw Object.assign(new Error('Solicitud demasiado grande.'), { status: 413 });
  try {
    return JSON.parse(crudo);
  } catch {
    throw Object.assign(new Error('JSON inválido.'), { status: 400 });
  }
}

const hayIA = () => Boolean(process.env.GEMINI_API_KEY) && process.env.MODO_EJEMPLO !== '1';

/**
 * @param {Request} req
 * @param {{ip?:string, plantilla?:()=>Promise<string>}} opciones  plantilla: cómo obtener menu.html
 */
export async function manejar(req, { ip = 'local', plantilla } = {}) {
  const url = new URL(req.url);
  const ruta = url.pathname.replace(/\/+$/, '') || '/';
  try {
    // ---------- Menús con enlace corto ----------
    const m = ruta.match(/^\/m\/([a-z0-9-]{1,60})(\/menu\.json)?$/);
    if (m && req.method === 'GET') {
      const menu = await obtener(m[1]);
      if (m[2]) {
        if (!menu) return json(404, { error: 'Menú no encontrado' }, { 'access-control-allow-origin': '*' });
        return json(200, menu, { 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=60' });
      }
      if (!menu) return new Response('<!doctype html><meta charset="utf-8"><title>Menú no encontrado</title><p style="font:18px system-ui;padding:30px">Este menú no existe o cambió de nombre. Pide el enlace nuevo a la cocina.</p>', { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
      const base = plantilla ? await plantilla() : await (await fetch(new URL('/menu.html', url))).text();
      return new Response(htmlMenu(base, menu, url.origin), { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=60' } });
    }

    // ---------- Registro ligero ----------
    if (ruta === '/api/registro') {
      if (req.method === 'GET') {
        const s = await sesion(req.headers.get('x-sesion'));
        if (!s) return json(401, { ok: false });
        return json(200, { ok: true, alias: s.prospecto.alias, quedan: quedanCocinas(s.prospecto), cocinasMax: LIMITE_COCINAS() });
      }
      if (req.method !== 'POST') return json(405, { error: 'Método no permitido' });
      if (!limitar(ip, registrosPorIp, 10)) return json(429, { error: 'Demasiados registros desde aquí. Intenta más tarde.' });
      const r = await registrar(await leerJSON(req));
      if (!r.ok) return json(400, { error: r.errores[0], errores: r.errores });
      return json(200, { ...r, quedan: Math.max(0, r.cocinasMax - r.cocinasUsadas) });
    }

    // ---------- Publicar menú ----------
    if (ruta === '/api/publicar') {
      if (req.method !== 'POST') return json(405, { error: 'Método no permitido' });
      const s = await sesion(req.headers.get('x-sesion'));
      const dispositivo = huellaDispositivo(req.headers.get('x-dispositivo'));
      if (!s && !dispositivo) return json(400, { error: 'Falta identificar el dispositivo.' });
      if (!limitar(ip, publicacionesPorIp, 40)) return json(429, { error: 'Vas muy rápido. Espera unos minutos.' });
      const entrada = await leerJSON(req);
      const r = await publicar({ menu: entrada?.menu, slugPedido: entrada?.slug, ejemplo: entrada?.ejemplo === true }, { sesion: s, dispositivo });
      if (!r.ok) return json(400, { error: r.error });
      return json(200, { ok: true, slug: r.slug, url: `${url.origin}/m/${r.slug}` });
    }

    // ---------- Resumen anónimo ----------
    // CORS abierto: lo lee la página del proyecto (proyecto.abretucocina.com). No trae contactos.
    if (ruta === '/api/resumen' && req.method === 'GET') return json(200, await resumen(), { 'access-control-allow-origin': '*', 'cache-control': 'no-store' });

    // ---------- Prospectos (solo el dueño del proyecto) ----------
    if (ruta === '/api/prospectos') {
      const clave = process.env.CLAVE_ADMIN;
      if (!clave || url.searchParams.get('clave') !== clave) return json(404, { error: 'No encontrado' });
      return new Response(await exportarCSV(), {
        headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="prospectos-abre-tu-cocina.csv"', 'cache-control': 'no-store' },
      });
    }

    // ---------- Agente ----------
    if (ruta === '/api/agente') {
      if (req.method === 'GET') {
        return json(200, { ok: true, ia: hayIA(), cocinasMax: LIMITE_COCINAS(), modelo: (process.env.GEMINI_MODEL || 'gemini-flash-lite-latest').split(',')[0] });
      }
      if (req.method !== 'POST') return json(405, { error: 'Método no permitido' });
      const entrada = await leerJSON(req);
      const conIA = entrada?.ejemplo !== true && hayIA();

      let s = null;
      if (conIA) {
        s = await sesion(req.headers.get('x-sesion'));
        if (!s) return json(401, { error: 'Déjanos tu WhatsApp o correo para armar tu menú.', registro: true });
        if (entrada?.accion === 'entender' && quedanCocinas(s.prospecto) <= 0) {
          return json(403, { error: `Ya armaste tus ${LIMITE_COCINAS()} cocinas gratis con este contacto. Puedes seguir corrigiéndolas, o registrar otro número.`, cupo: true });
        }
        if (!limitar(ip)) return json(429, { error: 'Vas muy rápido. Espera unos minutos.', manual: true });
        if (usadasGemini >= TOPE_INSTANCIA) return json(429, { error: 'Hay mucha gente usando el servicio ahora.', manual: true });
        usadasGemini++;
      }

      try {
        const r = await ejecutarAgente(entrada, {
          apiKey: process.env.GEMINI_API_KEY,
          modelo: process.env.GEMINI_MODEL,
          ejemplo: !conIA,
          limiteMs: Number(process.env.LIMITE_MS || 24000),
        });
        if (conIA && entrada.accion === 'entender') await contarCocina(s.clave);
        const quedan = s ? quedanCocinas((await sesion(req.headers.get('x-sesion')))?.prospecto || s.prospecto) : null;
        return json(200, { ...r, quedan });
      } catch (e) {
        // Nunca se registran llaves ni el cuerpo completo.
        console.error('[agente]', e.message, e.status || '', e.upstream ? 'gemini' : '');
        if (e.upstream) return json(502, { error: 'No pudimos leer tu texto ahora. Puedes llenar tu menú a mano.', manual: true });
        throw e;
      }
    }

    return json(404, { error: 'No encontrado' });
  } catch (e) {
    const status = e.status && e.status < 500 ? e.status : 500;
    if (status === 500) console.error('[http]', e.message);
    return json(status, { error: status === 500 ? 'Algo falló. Intenta de nuevo.' : e.message });
  }
}
