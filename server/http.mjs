// Enrutador HTTP común (Netlify Function y servidor local).
//
//   GET  /api/agente            estado: ¿hay IA?, cupo de cocinas
//   POST /api/agente            corre el agente (entender | generar)
//   POST /api/codigo            manda un código de 6 números al correo (o al correo de la cuenta con ese WhatsApp)
//   POST /api/entrar            con el código → sesión, o un «pase» si ese correo todavía no tiene cuenta
//   POST /api/registro          cuenta nueva: pase + alias + WhatsApp → sesión
//   POST /api/ayuda             ya no tengo ese correo: le escribe a soporte
//   GET|POST /api/cuenta        ver o cambiar alias y WhatsApp (encabezado x-sesion)
//   POST /api/cuenta/correo     cambiar el correo: primero { correo }, luego { correo, codigo } · /api/cuenta/no-fui-yo
//   POST /api/cuenta/cerrar-otras · /api/cuenta/salir
//   GET  /api/cocinas           mis cocinas, completas (solo su dueña)
//   POST /api/cocina            guardar una cocina; si ya tenía enlace, su menú se actualiza solo
//   POST /api/publicar          darle enlace corto a una cocina guardada (o a un ejemplo)
//   POST /api/soporte/correo    cambiar el correo de quien perdió el suyo (encabezado x-clave-admin)
//   GET  /api/pedidos           mis pedidos (?cocina=<id>&v=<última versión vista>) o cuántos hay en cada cocina
//   POST /api/pedidos           cambiar estado, pagado, anotar, quedan, pausa, cerrar el día, avisos
//   GET  /api/avisos            llave pública para las notificaciones del celular
//   POST /m/<nombre>/pedido     un cliente hace su pedido · GET /m/<nombre>/pedido/<id> cómo va
//   POST /m/<nombre>/pedido/<id>/comprobante  ya transferí (foto o mensaje) · …/aviso  avisarme en mi celular
//   GET  /api/comprobante?cocina=&id=  foto del comprobante (solo su dueña)
//   GET  /m/<nombre>/estado     ¿hay pausa?, ¿qué se acabó?, ¿para qué días y horas se puede pedir?
//   POST /api/foto              foto de un producto o logo (solo su dueña) · GET /api/foto/<id>
//   POST /api/permisos          dar o quitar permiso a un asistente para una cocina
//   *    /api/v1/…              lo que usa el asistente con su llave (server/asistentes.mjs)
//   GET  /api/resumen           cifras anónimas: registros, cocinas, menús y qué venden (sin contactos)
//   GET  /api/prospectos?clave= CSV de prospectos para el dueño del proyecto (CLAVE_ADMIN)
//   *    /api/admin/…           panel de administración (server/admin.mjs, encabezado x-admin)
//   GET  /m/<nombre>            menú publicado (HTML)
//   GET  /m/<nombre>/menu.json  menú publicado en JSON (formato abre-tu-cocina/menu)
//
// Protección de cuota de IA: sesión de registro + LIMITE_COCINAS por contacto + límite por IP
// + tope por instancia. El "ejemplo" fijo (sin IA) no necesita registro.

import { ejecutarAgente, MAX_REGISTRO_BYTES } from './agente.mjs';
import { timingSafeEqual, createHash } from 'node:crypto';
import {
  entrarConLlave, salir, sesion, cerrarOtras, actualizarCuenta, datosCuenta, normalizarWhatsApp, quedanCocinas, contarCocina, exportarCSV, LIMITE_COCINAS,
} from './prospectos.mjs';
import { pedirCodigo, entrarConCodigo, entrarConEnlace, registrarConPase, pedirCambioCorreo, confirmarCambioCorreo, pedirAyuda, cambiarPorSoporte, quitarCambio } from './acceso.mjs';
import { misCocinas, guardarCocina, publicarCocina, cambiarContacto, borrarCocina } from './cocinas.mjs';
import { limitesDe, limitesGenerales } from './limites.mjs';
import { recibirPedido, recibirComprobante, avisarmeDe, verComprobante, verPedido, estadoPuesto, recibePedidos, pendientesPorCocina, verPuesto, accionPuesto } from './pedidos.mjs';
import { menuAlDia } from '../public/lib/esquema.js';
import { subirFoto, verFoto, baseFotos } from './fotos.mjs';
import { permisos, permisoDe, atenderAsistente, especificacion } from './asistentes.mjs';
import { llavePublica } from './avisos.mjs';
import { publicar, obtenerFicha, htmlMenu, huellaDispositivo, resumen } from './menus.mjs';
import { pedirCodigoAdmin, entrarAdmin, sesionAdmin, salirAdmin, buscar, verCuenta, borrarCocinaAdmin, borrarCuentaAdmin, numeros, verBitacora, cambiarLimitesAdmin, excepcionAdmin, interruptoresAdmin, quitarAsistenteAdmin, pasarFotosAdmin, vencimientoAdmin } from './admin.mjs';
import { anotarIA, anotarAsistente } from './uso.mjs';
import { interruptores, verVersiones, revisarVersiones, servicios, vencimientos, pendientesSalud, resumenUso, medirEspacio, verEspacio } from './salud.mjs';

const VENTANA_MS = 10 * 60 * 1000;
const POR_IP = Number(process.env.LIMITE_POR_IP || 20); // solicitudes con IA por IP cada 10 min
// Llamadas reales a Gemini por servidor y por día (UTC). En Netlify cada instancia vive poco; en un servidor
// propio vive meses, así que el tope se reinicia cada día en lugar de bloquear la IA para siempre.
const TOPE_DIA = () => Number(process.env.LIMITE_TOTAL || 300);
const visitas = new Map();
const gemini = { dia: '', n: 0 };
function quedaGemini() {
  const hoy = new Date().toISOString().slice(0, 10);
  if (gemini.dia !== hoy) Object.assign(gemini, { dia: hoy, n: 0 });
  if (gemini.n >= TOPE_DIA()) return false;
  gemini.n++;
  return true;
}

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
const entradasPorIp = new Map();
const codigosPorIp = new Map();
const ayudasPorIp = new Map();
const comprobantesPorIp = new Map();
const guardadosPorCuenta = new Map();
const pedidosPorIp = new Map();
const pedidosPorMenu = new Map();
const fotosPorCuenta = new Map();
const porAsistente = new Map();
const adminPorIp = new Map();

function esAdmin(dada) {
  const clave = process.env.CLAVE_ADMIN;
  if (!clave || !dada) return false;
  const h = (t) => createHash('sha256').update(t).digest();
  return timingSafeEqual(h(clave), h(dada));
}

function json(status, cuerpo, extra = {}) {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra },
  });
}

export const MAX_FOTO_BYTES = 950_000;
async function leerJSON(req, max = MAX_REGISTRO_BYTES + 2000) {
  const largo = Number(req.headers.get('content-length') || 0);
  if (largo > max) throw Object.assign(new Error('Solicitud demasiado grande.'), { status: 413 });
  const crudo = await req.text();
  if (crudo.length > max) throw Object.assign(new Error('Solicitud demasiado grande.'), { status: 413 });
  try {
    return JSON.parse(crudo);
  } catch {
    throw Object.assign(new Error('JSON inválido.'), { status: 400 });
  }
}

/** Dirección del sitio para identificarse ante los servicios de avisos: exigen https. */
const sitioPublico = (url) => (url.protocol === 'https:' ? url.origin : 'https://abretucocina.com');

/**
 * Dirección para los enlaces que abren una cuenta. Sale de la configuración: si se tomara de la solicitud,
 * alguien podría hacer que a ella le llegara un correo nuestro con un enlace a otra página.
 */
function direccionPropia(url, sitio) {
  const d = process.env.URL_PUBLICA || sitio || (['localhost', '127.0.0.1'].includes(url.hostname) ? url.origin : '');
  if (!d) console.warn('[acceso] falta URL_PUBLICA: los correos salen sin botón, solo con código.');
  return d.replace(/\/+$/, '');
}

// La IA se puede apagar desde el panel (/admin → Salud) sin publicar: las cocineras siguen llenando a mano.
// Para contar en el panel qué hace cada asistente (server/uso.mjs). Los nombres son los de su especificación.
const TIPOS_ASISTENTE = {
  'GET /menu': 'verMenu', 'GET /pedidos': 'verPedidos', 'POST /pedidos': 'anotarPedido', 'POST /pedidos/estado': 'avanzarPedido',
  'POST /precio': 'cambiarPrecio', 'POST /destacar': 'destacarProducto', 'POST /existencias': 'ponerExistencias', 'POST /pausa': 'pausarPedidos',
};
const hayIA = async () => Boolean(process.env.GEMINI_API_KEY) && process.env.MODO_EJEMPLO !== '1' && !(await interruptores()).iaApagada;

/**
 * @param {Request} req
 * @param {{ip?:string, plantilla?:()=>Promise<string>}} opciones  plantilla: cómo obtener menu.html
 */
export async function manejar(req, { ip = 'local', plantilla, sitio } = {}) {
  const url = new URL(req.url);
  const ruta = url.pathname.replace(/\/+$/, '') || '/';
  // Durante una mudanza: se puede ver todo, pero nada se guarda, para que no se pierda nada entre las dos casas.
  if (process.env.SOLO_LECTURA === '1' && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return json(503, { error: 'Estamos cambiando de casa unos minutos. Intenta de nuevo en un rato: no se perdió nada.' }, { 'retry-after': '300' });
  }
  try {
    // ---------- Menús con enlace corto ----------
    const m = ruta.match(/^\/m\/([a-z0-9-]{1,60})(\/menu\.json)?$/);
    if (m && req.method === 'GET') {
      const ficha = await obtenerFicha(m[1]);
      const menu = menuAlDia(ficha?.menu);
      if (m[2]) {
        if (!menu) return json(404, { error: 'Menú no encontrado' }, { 'access-control-allow-origin': '*' });
        return json(200, menu, { 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=60' });
      }
      if (!menu) return new Response('<!doctype html><meta charset="utf-8"><title>Menú no encontrado</title><p style="font:18px system-ui;padding:30px">Este menú no existe o cambió de nombre. Pide el enlace nuevo a la cocina.</p>', { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' } });
      const base = plantilla ? await plantilla() : await (await fetch(new URL('/menu.html', url))).text();
      return new Response(htmlMenu(base, menu, url.origin, { pedidos: recibePedidos(ficha), fotos: baseFotos() }), { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=60' } });
    }

    // ---------- Pedidos del cliente ----------
    const pd = ruta.match(/^\/m\/([a-z0-9-]{1,60})\/(?:(estado)|pedido(?:\/([a-f0-9-]{20,40})(?:\/(comprobante|aviso))?)?)$/i);
    if (pd) {
      const [, slug, estado, id, que] = pd;
      if (estado && req.method === 'GET') return json(200, (await estadoPuesto(slug)) || { pausado: false, quedan: {}, dias: [{ dia: '', abierto: true, abre: '', horas: [] }], siguiente: null });
      if (que && req.method === 'POST') {
        if (!limitar(ip, comprobantesPorIp, 15)) return json(429, { error: 'Espera unos minutos e intenta otra vez.' });
        const e = await leerJSON(req, MAX_FOTO_BYTES);
        return json(200, que === 'aviso' ? await avisarmeDe(slug, id, e?.destino) : await recibirComprobante(slug, id, e, sitioPublico(url)));
      }
      if (id && !que && req.method === 'GET') {
        const p = await verPedido(slug, id);
        return p ? json(200, p) : json(404, { error: 'No encontramos ese pedido.' });
      }
      if (estado || id || req.method !== 'POST') return json(405, { error: 'Método no permitido' });
      if (!limitar(ip, pedidosPorIp, 20) || !limitar(slug, pedidosPorMenu, 200)) return json(429, { error: 'Van muchos pedidos seguidos. Espera unos minutos.' });
      return json(200, await recibirPedido(slug, await leerJSON(req), sitioPublico(url)));
    }

    const token = req.headers.get('x-sesion');

    // ---------- Fotos ----------
    const ft = ruta.match(/^\/api\/foto\/([a-f0-9-]{29})(?:\.jpg)?$/);
    if (ft && req.method === 'GET') {
      const foto = await verFoto(ft[1]);
      return foto ? new Response(foto, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } }) : json(404, { error: 'No encontramos esa foto.' });
    }
    if (ruta === '/api/foto' || ruta === '/api/permisos') {
      const s = await sesion(token);
      if (!s) return json(401, { error: 'Entra de nuevo con tu correo.', registro: true });
      if (req.method !== 'POST') return json(405, { error: 'Método no permitido' });
      if (ruta === '/api/permisos') return json(200, await permisos(s, (await leerJSON(req)) || {}));
      if (!limitar(s.clave, fotosPorCuenta, 60)) return json(429, { error: 'Van muchas fotos seguidas. Espera unos minutos.' });
      return json(200, await subirFoto(s, (await leerJSON(req, MAX_FOTO_BYTES)) || {}));
    }

    // ---------- Asistentes ----------
    if (ruta.startsWith('/api/v1')) {
      if (ruta === '/api/v1/openapi.json' && req.method === 'GET') return json(200, especificacion(direccionPropia(url, sitio) || url.origin), { 'access-control-allow-origin': '*' });
      if (!limitar(ip, porAsistente, 200)) return json(429, { error: 'Demasiadas solicitudes. Espera unos minutos.' });
      const a = await permisoDe(req.headers.get('authorization'));
      if (!a) return json(401, { error: 'Llave no válida o cancelada.' });
      const tipo = TIPOS_ASISTENTE[`${req.method} ${ruta.slice(7)}`] || 'otro';
      try {
        const r = await atenderAsistente(a, req.method, ruta.slice(7), req.method === 'POST' ? await leerJSON(req) : null);
        await anotarAsistente({ llave: a.llave, cocina: a.cocina.id, tipo, ok: true });
        return json(200, r);
      } catch (e) {
        await anotarAsistente({ llave: a.llave, cocina: a.cocina.id, tipo, ok: false });
        throw e;
      }
    }

    // ---------- Panel de pedidos ----------
    if (ruta === '/api/avisos' && req.method === 'GET') return json(200, { llave: await llavePublica() });
    if (ruta === '/api/comprobante' && req.method === 'GET') {
      const s = await sesion(token);
      const foto = s && (await verComprobante(s, url.searchParams.get('cocina'), url.searchParams.get('id')));
      return foto ? new Response(foto, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } }) : json(404, { error: 'No encontramos ese comprobante.' });
    }
    if (ruta === '/api/pedidos') {
      const s = await sesion(token);
      if (!s) return json(401, { error: 'Entra de nuevo con tu correo.', registro: true });
      if (req.method === 'POST') return json(200, await accionPuesto(s, await leerJSON(req), sitioPublico(url)));
      if (req.method !== 'GET') return json(405, { error: 'Método no permitido' });
      const cocina = url.searchParams.get('cocina');
      return json(200, cocina ? await verPuesto(s, cocina, Number(url.searchParams.get('v') ?? -1)) : { cocinas: await pendientesPorCocina(s) });
    }

    // ---------- Cuenta ----------
    if (ruta === '/api/registro' && req.method === 'POST') {
      if (!limitar(ip, registrosPorIp, 10)) return json(429, { error: 'Demasiados registros desde aquí. Intenta más tarde.' });
      const r = await registrarConPase(await leerJSON(req));
      if (!r.ok) return json(r.existe ? 409 : 400, { error: r.errores[0], errores: r.errores, existe: r.existe, conCorreo: r.conCorreo });
      return json(200, r);
    }
    if (ruta === '/api/codigo' && req.method === 'POST') {
      if (!limitar(ip, codigosPorIp, 12)) return json(429, { error: 'Pediste muchos códigos. Espera 10 minutos.' });
      return json(200, await pedirCodigo(await leerJSON(req), direccionPropia(url, sitio)));
    }
    if (ruta === '/api/ayuda' && req.method === 'POST') {
      if (!limitar(ip, ayudasPorIp, 3)) return json(429, { error: 'Ya recibimos tu mensaje. Te contestamos pronto.' });
      return json(200, await pedirAyuda(await leerJSON(req)));
    }
    if (ruta === '/api/entrar' && req.method === 'POST') {
      if (!limitar(ip, entradasPorIp, 30)) return json(429, { error: 'Demasiados intentos. Espera 10 minutos.' });
      const e = await leerJSON(req);
      const r = e?.llave ? await entrarConLlave(e.llave) : e?.enlace ? await entrarConEnlace(e.enlace) : await entrarConCodigo(e);
      return json(r.ok ? 200 : 401, r);
    }
    if (ruta.startsWith('/api/cuenta') || ruta === '/api/registro') {
      const s = await sesion(token);
      if (!s) return json(401, { ok: false, error: 'Entra de nuevo con tu correo.', registro: true });
      if (req.method === 'GET') return json(200, { ok: true, ...datosCuenta(s.prospecto), limites: await limitesDe(s.prospecto) });
      if (req.method !== 'POST') return json(405, { error: 'Método no permitido' });
      if (ruta === '/api/cuenta') {
        const r = await actualizarCuenta(s, await leerJSON(req));
        if (!r.ok) return json(r.existe ? 409 : 400, { error: r.errores[0], errores: r.errores });
        const menusCambiados = await cambiarContacto({ ...s, prospecto: r.prospecto }, r.whatsappAnterior, r.prospecto.whatsapp, normalizarWhatsApp);
        return json(200, { ok: true, ...datosCuenta(r.prospecto), menusCambiados });
      }
      if (ruta === '/api/cuenta/correo') {
        const e = await leerJSON(req);
        if (!e?.codigo && !limitar(ip, codigosPorIp, 12)) return json(429, { error: 'Pediste muchos códigos. Espera 10 minutos.' });
        return json(200, e?.codigo ? await confirmarCambioCorreo(s, e) : await pedirCambioCorreo(s, e));
      }
      if (ruta === '/api/cuenta/no-fui-yo') return json(200, { ok: true, ...datosCuenta(await quitarCambio(s.clave)) });
      if (ruta === '/api/cuenta/cerrar-otras') return json(200, { ok: true, hecho: (await cerrarOtras(s), true) });
      if (ruta === '/api/cuenta/salir') return json(200, { ok: true, hecho: (await salir(token), true) });
      return json(404, { error: 'No encontrado' });
    }

    // ---------- Cocinas guardadas en la cuenta ----------
    if (['/api/cocinas', '/api/cocina', '/api/cocina/borrar'].includes(ruta)) {
      const s = await sesion(token);
      if (!s) return json(401, { error: 'Entra de nuevo con tu correo.', registro: true });
      if (ruta === '/api/cocinas' && req.method === 'GET') return json(200, { ok: true, max: (await limitesDe(s.prospecto)).cocinas, cocinas: (await misCocinas(s)).map((c) => ({ ...c, url: c.slug ? `${url.origin}/m/${c.slug}` : null })) });
      if (ruta === '/api/cocina/borrar' && req.method === 'POST') {
        const r = await borrarCocina(s, (await leerJSON(req)) || {});
        return json(r.ok ? 200 : r.status, r);
      }
      if (ruta !== '/api/cocina' || req.method !== 'POST') return json(405, { error: 'Método no permitido' });
      if (!limitar(s.clave, guardadosPorCuenta, 300)) return json(429, { error: 'Vas muy rápido. Espera unos minutos.' });
      const r = await guardarCocina(s, (await leerJSON(req)) || {}, huellaDispositivo(req.headers.get('x-dispositivo')));
      if (!r.ok) return json(r.conflicto ? 409 : r.status || 400, r.conflicto ? { ...r, url: r.cocina.slug ? `${url.origin}/m/${r.cocina.slug}` : null } : r);
      return json(200, { ...r, url: r.slug ? `${url.origin}/m/${r.slug}` : null });
    }

    // ---------- Publicar menú ----------
    if (ruta === '/api/publicar') {
      if (req.method !== 'POST') return json(405, { error: 'Método no permitido' });
      if (!limitar(ip, publicacionesPorIp, 40)) return json(429, { error: 'Vas muy rápido. Espera unos minutos.' });
      const dispositivo = huellaDispositivo(req.headers.get('x-dispositivo'));
      const entrada = await leerJSON(req);
      let r;
      if (entrada?.ejemplo === true) {
        // Ejemplos: sin cuenta, con nombre «ejemplo-…» y el menú que manda la pantalla.
        if (!dispositivo) return json(400, { error: 'Falta identificar el dispositivo.' });
        r = await publicar({ menu: entrada.menu, slugPedido: entrada.slug, ejemplo: true }, { dispositivo });
      } else {
        const s = await sesion(token);
        if (!s) return json(401, { error: 'Crea tu cuenta gratis para tener tu enlace.', registro: true });
        r = await publicarCocina(s, entrada?.cocina, dispositivo);
      }
      if (!r.ok) return json(r.status || 400, { error: r.error, pendientes: r.pendientes });
      return json(200, { ok: true, slug: r.slug, url: `${url.origin}/m/${r.slug}` });
    }

    // ---------- Panel de administración (solo los correos de ADMIN_CORREOS) ----------
    if (ruta.startsWith('/api/admin/')) {
      const que = ruta.slice(11);
      if (req.method === 'POST' && (que === 'codigo' || que === 'entrar')) {
        if (!limitar(ip, adminPorIp, 10)) return json(429, { error: 'Demasiados intentos. Espera 10 minutos.' });
        const e = await leerJSON(req);
        return json(200, que === 'codigo' ? await pedirCodigoAdmin(e) : await entrarAdmin(e));
      }
      const a = await sesionAdmin(req.headers.get('x-admin'));
      if (!a) return json(401, { error: 'Entra de nuevo.', entrar: true });
      if (req.method === 'GET') {
        if (que === 'yo') return json(200, { ok: true, correo: a.correo });
        if (que === 'numeros') return json(200, await numeros());
        if (que === 'buscar') return json(200, await buscar(url.searchParams.get('q')));
        if (que === 'cuenta') return json(200, await verCuenta(url.searchParams.get('id')));
        if (que === 'bitacora') return json(200, await verBitacora(url.searchParams.get('q')));
        if (que === 'limites') return json(200, await limitesGenerales());
        if (que === 'salud/versiones') return json(200, await verVersiones());
        if (que === 'salud/servicios') return json(200, await servicios());
        if (que === 'salud/vencimientos') return json(200, await vencimientos());
        if (que === 'salud/pendientes') return json(200, await pendientesSalud());
        if (que === 'uso') return json(200, await resumenUso());
        if (que === 'uso/espacio') return json(200, { espacio: await verEspacio() });
      }
      if (req.method === 'POST') {
        if (que === 'salir') return json(200, { ok: true, hecho: (await salirAdmin(a), true) });
        if (que === 'borrar-cocina') return json(200, await borrarCocinaAdmin(a, (await leerJSON(req)) || {}));
        if (que === 'borrar-cuenta') return json(200, await borrarCuentaAdmin(a, (await leerJSON(req)) || {}));
        if (que === 'limites') return json(200, await cambiarLimitesAdmin(a, (await leerJSON(req)) || {}));
        if (que === 'excepcion') return json(200, await excepcionAdmin(a, (await leerJSON(req)) || {}));
        if (que === 'salud/revisar') return json(200, await revisarVersiones());
        if (que === 'uso/pasar-fotos') return json(200, await pasarFotosAdmin(a));
        if (que === 'uso/espacio') return json(200, { espacio: await medirEspacio() });
        if (que === 'salud/interruptores') return json(200, await interruptoresAdmin(a, (await leerJSON(req)) || {}));
        if (que === 'salud/quitar-asistente') return json(200, await quitarAsistenteAdmin(a, (await leerJSON(req)) || {}));
        if (que === 'salud/vencimiento') return json(200, await vencimientoAdmin(a, (await leerJSON(req)) || {}));
      }
      return json(404, { error: 'No encontrado' });
    }

    // ---------- Soporte: cambiar el correo de quien perdió el suyo (solo el dueño del proyecto) ----------
    if (ruta === '/api/soporte/correo' && req.method === 'POST') {
      if (!esAdmin(req.headers.get('x-clave-admin')) || !limitar(ip, entradasPorIp, 10)) return json(404, { error: 'No encontrado' });
      return json(200, await cambiarPorSoporte((await leerJSON(req)) || {}));
    }

    // ---------- Resumen anónimo ----------
    // CORS abierto: lo lee la página del proyecto (proyecto.abretucocina.com). No trae contactos.
    if (ruta === '/api/resumen' && req.method === 'GET') return json(200, await resumen(), { 'access-control-allow-origin': '*', 'cache-control': 'no-store' });

    // ---------- Prospectos (solo el dueño del proyecto) ----------
    if (ruta === '/api/prospectos') {
      if (!esAdmin(url.searchParams.get('clave'))) return json(404, { error: 'No encontrado' });
      return new Response(await exportarCSV(), {
        headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="prospectos-abre-tu-cocina.csv"', 'cache-control': 'no-store' },
      });
    }

    // ---------- Agente ----------
    if (ruta === '/api/agente') {
      if (req.method === 'GET') {
        return json(200, { ok: true, ia: await hayIA(), cocinasMax: LIMITE_COCINAS(), limites: await limitesGenerales(), modelo: (process.env.GEMINI_MODEL || 'gemini-flash-lite-latest').split(',')[0] });
      }
      if (req.method !== 'POST') return json(405, { error: 'Método no permitido' });
      const entrada = await leerJSON(req);
      const conIA = entrada?.ejemplo !== true && (await hayIA());
      // Para el panel: sin IA, ¿por qué? (la app manda «ejemplo» cuando la IA está apagada o si ella prefiere llenarlo)
      if (!conIA) await anotarIA((await interruptores()).iaApagada ? 'apagada' : !process.env.GEMINI_API_KEY || process.env.MODO_EJEMPLO === '1' ? 'sinLlave' : 'manual');

      let s = null;
      if (conIA) {
        s = await sesion(token);
        if (!s) return json(401, { error: 'Déjanos tu WhatsApp o correo para armar tu menú.', registro: true });
        if (entrada?.accion === 'entender' && quedanCocinas(s.prospecto) <= 0) {
          return json(403, { error: `Ya armaste tus ${LIMITE_COCINAS()} cocinas gratis con este contacto. Puedes seguir corrigiéndolas, o registrar otro número.`, cupo: true });
        }
        if (!limitar(ip)) return json(429, (await anotarIA('limitada'), { error: 'Vas muy rápido. Espera unos minutos.', manual: true }));
        if (!quedaGemini()) return json(429, (await anotarIA('limitada'), { error: 'Hay mucha gente usando el servicio ahora.', manual: true }));
      }

      try {
        const r = await ejecutarAgente(entrada, {
          apiKey: process.env.GEMINI_API_KEY,
          modelo: process.env.GEMINI_MODEL,
          ejemplo: !conIA,
          limiteMs: Number(process.env.LIMITE_MS || 24000),
        });
        if (conIA && entrada.accion === 'entender') await contarCocina(s.clave);
        const quedan = s ? quedanCocinas((await sesion(token))?.prospecto || s.prospecto) : null;
        if (r.intentos?.some((x) => !x.ok)) console.warn('[agente] hubo relevo', JSON.stringify(r.intentos));
        if (conIA) await anotarIA(r.intentos?.some((x) => !x.ok) ? 'relevo' : 'ok');
        return json(200, { ...r, quedan });
      } catch (e) {
        // Nunca se registran llaves ni el cuerpo completo.
        console.error('[agente]', e.message, e.status || '', e.upstream ? 'gemini' : '');
        if (conIA) await anotarIA('falla');
        if (e.upstream) return json(502, { error: 'No pudimos leer tu texto ahora. Puedes llenar tu menú a mano.', manual: true });
        throw e;
      }
    }

    return json(404, { error: 'No encontrado' });
  } catch (e) {
    const status = e.status && (e.status < 500 || e.publico) ? e.status : 500;
    if (status === 500) console.error('[http]', e.message);
    return json(status, { error: status === 500 ? 'Algo falló. Intenta de nuevo.' : e.message, ...e.extra });
  }
}
