// Menús publicados con enlace corto: /m/<nombre>  y su JSON en /m/<nombre>/menu.json
// El menú se guarda ya "sanitizado" (solo campos públicos).
// Dueño del enlace (solo él lo actualiza): la cuenta. Las cocinas de ejemplo no tienen cuenta: son de
// la "llave de dispositivo" anónima que el celular genera y guarda (x-dispositivo).

import { createHash } from 'node:crypto';
import { sanitizarMenu, slugNegocio } from '../public/lib/esquema.js';
import { leer, guardar, crear, listar } from './almacen.mjs';
import { anotarMenu } from './prospectos.mjs';

const MAX_MENUS_POR_CONTACTO = 6;
const RESERVADOS = new Set(['api', 'admin', 'm', 'menu', 'privacidad', 'ejemplo', 'nuevo']);

/** Huella de la llave de dispositivo (no se guarda la llave tal cual). */
export function huellaDispositivo(llave) {
  if (typeof llave !== 'string' || !/^[a-f0-9-]{20,64}$/i.test(llave)) return null;
  return 'disp:' + createHash('sha256').update(llave).digest('hex').slice(0, 32);
}

/**
 * ¿Este enlace es de quien lo pide?
 * - De una cuenta: solo esa cuenta, y solo para la misma cocina (puede tener dos con el mismo nombre).
 * - De un celular sin cuenta: ese celular. Al crear su cuenta, el enlace pasa a ser de la cuenta.
 */
export function esDeQuien(r, { sesion = null, dispositivo = null, cocina = null }) {
  if (!r) return false;
  if (r.dueno?.startsWith('disp:')) return Boolean(dispositivo) && r.dueno === dispositivo;
  return Boolean(sesion) && r.dueno === sesion.clave && (!r.cocina || r.cocina === cocina);
}

/**
 * @param {{menu:object, slugPedido?:string, ejemplo?:boolean, cocina?:string}} datos
 * @param {{sesion?:{clave:string, prospecto:object}|null, dispositivo?:string|null}} quien
 */
export async function publicar({ menu, slugPedido, ejemplo = false, cocina = null }, { sesion = null, dispositivo = null }) {
  const m = sanitizarMenu(menu);
  if (!m.nombre) return { ok: false, error: 'El menú no tiene nombre.' };
  if (!m.productos.length) return { ok: false, error: 'El menú no tiene productos con precio.' };
  const dueno = sesion?.clave || dispositivo;
  if (!dueno) return { ok: false, error: 'Falta identificar el dispositivo.' };
  const quien = { sesion, dispositivo, cocina };

  // Si ya tiene un enlace con ese nombre, se actualiza; si el nombre lo usa otra cocina, se agrega un número.
  // Las cocinas de ejemplo llevan "ejemplo-" para no apartar nombres reales.
  let base = slugNegocio(slugPedido || m.nombre);
  if (ejemplo && !base.startsWith('ejemplo-')) base = `ejemplo-${base}`.slice(0, 40);
  if (RESERVADOS.has(base)) base = `${base}-cocina`;
  const propios = sesion ? sesion.prospecto.menus || [] : ((await leer('dispositivos', dispositivo))?.menus || []);
  const ahora = new Date().toISOString();
  const ficha = (slug, previo) => ({
    menu: { ...m, slug, actualizado: ahora },
    dueno,
    cocina,
    ejemplo: Boolean(ejemplo),
    creado: previo?.creado || ahora,
    actualizado: ahora,
  });

  let slug = null;
  for (let n = 1; n < 100 && !slug; n++) {
    const candidato = n === 1 ? base : `${base}-${n}`;
    const previo = await leer('menus', candidato);
    if (previo) {
      if (!esDeQuien(previo, quien)) continue;
      await guardar('menus', candidato, ficha(candidato, previo));
      slug = candidato;
    } else {
      if (propios.length >= MAX_MENUS_POR_CONTACTO) return { ok: false, error: `Ya tienes ${MAX_MENUS_POR_CONTACTO} menús publicados.` };
      // crear() falla si otra cocina tomó el nombre en este instante; entonces se prueba el siguiente.
      if (await crear('menus', candidato, ficha(candidato))) slug = candidato;
    }
  }
  if (!slug) return { ok: false, error: 'Ese nombre está muy usado. Agrégale algo, como tu colonia.' };

  if (sesion) await anotarMenu(sesion.clave, slug);
  else if (!propios.includes(slug)) await guardar('dispositivos', dispositivo, { menus: [...propios, slug].slice(-20) });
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

/** { menu, dueno, cocina, ejemplo… } tal como está guardado, o null. */
export async function obtenerFicha(slug) {
  return /^[a-z0-9-]{1,60}$/.test(slug || '') ? leer('menus', slug) : null;
}

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * Inserta el menú en la plantilla menu.html y agrega
 * título y etiquetas Open Graph: así WhatsApp y Facebook muestran «Tortas El Güero» con lo
 * que vende y una imagen, en lugar de solo «Menú».
 */
export function htmlMenu(plantilla, menu, origen = '', { pedidos = false, fotos = '/api/foto' } = {}) {
  const datos = `<script>window.__MENU__=${JSON.stringify(menu).replace(/</g, '\\u003c')};window.__FOTOS__=${JSON.stringify(fotos)};${pedidos ? 'window.__PEDIDOS__=true;' : ''}</script>`;
  // Al mandar el enlace por WhatsApp se ve su comida, si ya puso foto.
  const id = menu.productos.find((p) => p.foto)?.foto || menu.logo;
  const foto = id && `${fotos.startsWith('/') ? origen : ''}${fotos}/${id}.jpg`;
  const titulo = `${menu.nombre} · Menú`;
  const lista = menu.productos.slice(0, 4).map((p) => `${p.emoji || ''} ${p.nombre} $${p.precio}`.trim()).join(' · ');
  const descripcion = [lista, menu.cuando].filter(Boolean).join(' — ').slice(0, 200);
  const og = [
    `<meta property="og:title" content="${esc(titulo)}" />`,
    `<meta property="og:description" content="${esc(descripcion)}" />`,
    `<meta name="description" content="${esc(descripcion)}" />`,
    `<meta property="og:type" content="website" />`,
    origen ? `<meta property="og:url" content="${esc(`${origen}/m/${menu.slug}`)}" />` : '',
    origen ? `<meta property="og:image" content="${esc(foto || `${origen}/img/compartir-moviles.png`)}" />` : '',
  ].filter(Boolean).join('\n    ');
  return plantilla.replace('<title>Menú</title>', `<title>${esc(titulo)}</title>\n    ${og}`).replace('<!--DATOS-->', datos);
}
