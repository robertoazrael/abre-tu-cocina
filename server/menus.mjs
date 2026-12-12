// Menús publicados con enlace corto: /m/<nombre>  y su JSON en /m/<nombre>/menu.json
// El menú se guarda ya "sanitizado" (solo campos públicos). Todo menú recibe su enlace corto
// automáticamente, con o sin registro: nadie debería ver ni mandar el enlace largo.
// Dueño del enlace (solo él lo actualiza): su sesión de registro, o si no hay registro, la
// "llave de dispositivo" anónima que el celular genera y guarda (x-dispositivo).

import { createHash } from 'node:crypto';
import { sanitizarMenu, slugNegocio } from '../public/lib/esquema.js';
import { leer, guardar, listar } from './almacen.mjs';
import { anotarMenu } from './prospectos.mjs';

const MAX_MENUS_POR_CONTACTO = 6;
const RESERVADOS = new Set(['api', 'admin', 'm', 'menu', 'privacidad', 'ejemplo', 'nuevo']);

/** Huella de la llave de dispositivo (no se guarda la llave tal cual). */
export function huellaDispositivo(llave) {
  if (typeof llave !== 'string' || !/^[a-f0-9-]{20,64}$/i.test(llave)) return null;
  return 'disp:' + createHash('sha256').update(llave).digest('hex').slice(0, 32);
}

/**
 * @param {{menu:object, slugPedido?:string, ejemplo?:boolean}} datos
 * @param {{sesion?:{clave:string, prospecto:object}|null, dispositivo?:string|null}} quien
 */
export async function publicar({ menu, slugPedido, ejemplo = false }, { sesion = null, dispositivo = null }) {
  const m = sanitizarMenu(menu);
  if (!m.nombre) return { ok: false, error: 'El menú no tiene nombre.' };
  if (!m.productos.length) return { ok: false, error: 'El menú no tiene productos con precio.' };
  const clave = sesion?.clave || dispositivo;
  if (!clave) return { ok: false, error: 'Falta identificar el dispositivo.' };
  const esMio = (r) => r && ((sesion && r.dueno === sesion.clave) || (dispositivo && r.dispositivo === dispositivo));

  // Si ya tiene un enlace con ese nombre, se actualiza; si el nombre lo usa otra cocina, se agrega un número.
  // Las cocinas de ejemplo llevan "ejemplo-" para no apartar nombres reales.
  let base = slugNegocio(slugPedido || m.nombre);
  if (ejemplo && !base.startsWith('ejemplo-')) base = `ejemplo-${base}`.slice(0, 40);
  if (RESERVADOS.has(base)) base = `${base}-cocina`;
  let slug = base;
  for (let n = 2; n < 50; n++) {
    const existente = await leer('menus', slug);
    if (!existente || esMio(existente)) break;
    slug = `${base}-${n}`;
  }
  const previo = await leer('menus', slug);
  if (!previo) {
    // Tope de menús nuevos por dueño (registro o dispositivo).
    const propios = sesion ? sesion.prospecto.menus || [] : ((await leer('dispositivos', dispositivo))?.menus || []);
    if (propios.length >= MAX_MENUS_POR_CONTACTO) return { ok: false, error: `Ya tienes ${MAX_MENUS_POR_CONTACTO} menús publicados.` };
  }
  const ahora = new Date().toISOString();
  await guardar('menus', slug, {
    menu: { ...m, slug, actualizado: ahora },
    dueno: sesion?.clave || previo?.dueno || dispositivo,
    dispositivo: dispositivo || previo?.dispositivo || null,
    ejemplo: Boolean(ejemplo),
    creado: previo?.creado || ahora,
    actualizado: ahora,
  });
  if (sesion) await anotarMenu(sesion.clave, slug);
  else {
    const d = (await leer('dispositivos', dispositivo)) || { menus: [] };
    d.menus = [...new Set([...d.menus, slug])].slice(-20);
    await guardar('dispositivos', dispositivo, d);
  }
  return { ok: true, slug };
}

/**
 * Resumen ANÓNIMO para el dueño del proyecto (y para el jurado si se quiere mostrar):
 * cuántas cocinas se registran y qué venden. Nunca incluye alias, teléfonos ni correos.
 */
export async function resumen() {
  const [prospectos, menus] = await Promise.all([listar('prospectos'), listar('menus')]);
  const reales = menus.map((x) => x.valor).filter((x) => x?.menu && !x.ejemplo);
  const ejemplos = menus.filter((x) => x.valor?.ejemplo).length;
  const ultimos = reales
    .sort((a, b) => (a.creado < b.creado ? 1 : -1))
    .slice(0, 50)
    .map((x, i, arr) => ({
      cocina: `Cocina ${arr.length - i}`,
      negocio: x.menu.nombre,
      vende: x.menu.productos.slice(0, 3).map((p) => `${p.emoji || ''} ${p.nombre}`.trim()),
      zona: x.menu.zona || '',
      registrada: x.dueno?.startsWith('disp:') ? 'sin registro' : 'con registro',
      fecha: x.creado,
    }));
  return {
    registros: prospectos.length,
    cocinasConIA: prospectos.reduce((t, x) => t + (x.valor?.cocinas || 0), 0),
    menusPublicados: reales.length,
    menusDeEjemplo: ejemplos,
    ultimos,
    generado: new Date().toISOString(),
  };
}

export async function obtener(slug) {
  if (!/^[a-z0-9-]{1,60}$/.test(slug || '')) return null;
  const r = await leer('menus', slug);
  return r?.menu || null;
}

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * Inserta el menú en la plantilla menu.html (la misma que usa el kit descargable) y agrega
 * título y etiquetas Open Graph: así WhatsApp y Facebook muestran «Tortas El Güero» con lo
 * que vende y una imagen, en lugar de solo «Menú».
 */
export function htmlMenu(plantilla, menu, origen = '') {
  const datos = `<script>window.__MENU__=${JSON.stringify(menu).replace(/</g, '\\u003c')};</script>`;
  const titulo = `${menu.nombre} · Menú`;
  const lista = menu.productos.slice(0, 4).map((p) => `${p.emoji || ''} ${p.nombre} $${p.precio}`.trim()).join(' · ');
  const descripcion = [lista, menu.cuando].filter(Boolean).join(' — ').slice(0, 200);
  const og = [
    `<meta property="og:title" content="${esc(titulo)}" />`,
    `<meta property="og:description" content="${esc(descripcion)}" />`,
    `<meta name="description" content="${esc(descripcion)}" />`,
    `<meta property="og:type" content="website" />`,
    origen ? `<meta property="og:url" content="${esc(`${origen}/m/${menu.slug}`)}" />` : '',
    origen ? `<meta property="og:image" content="${esc(origen)}/img/compartir-moviles.png" />` : '',
  ].filter(Boolean).join('\n    ');
  return plantilla.replace('<title>Menú</title>', `<title>${esc(titulo)}</title>\n    ${og}`).replace('<!--DATOS-->', datos);
}
