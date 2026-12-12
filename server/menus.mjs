// Menús publicados con enlace corto: /m/<nombre>  y su JSON en /m/<nombre>/menu.json
// El menú se guarda ya "sanitizado" (solo campos públicos). Solo quien lo publicó puede
// actualizarlo: el dueño se identifica por su sesión de registro.

import { sanitizarMenu, slugNegocio } from '../public/lib/esquema.js';
import { leer, guardar } from './almacen.mjs';
import { anotarMenu } from './prospectos.mjs';

const MAX_MENUS_POR_CONTACTO = 6;
const RESERVADOS = new Set(['api', 'admin', 'm', 'menu', 'privacidad', 'ejemplo', 'nuevo']);

export async function publicar({ menu, slugPedido }, { clave, prospecto }) {
  const m = sanitizarMenu(menu);
  if (!m.nombre) return { ok: false, error: 'El menú no tiene nombre.' };
  if (!m.productos.length) return { ok: false, error: 'El menú no tiene productos con precio.' };

  // Si ya tiene un enlace con ese nombre, se actualiza; si el nombre lo usa otra cocina, se agrega un número.
  let base = slugNegocio(slugPedido || m.nombre);
  if (RESERVADOS.has(base)) base = `${base}-cocina`;
  let slug = base;
  for (let n = 2; n < 50; n++) {
    const existente = await leer('menus', slug);
    if (!existente || existente.dueno === clave) break;
    slug = `${base}-${n}`;
  }
  const propios = prospecto.menus || [];
  if (!propios.includes(slug) && propios.length >= MAX_MENUS_POR_CONTACTO) {
    return { ok: false, error: `Ya tienes ${MAX_MENUS_POR_CONTACTO} menús publicados.` };
  }
  const ahora = new Date().toISOString();
  const previo = await leer('menus', slug);
  await guardar('menus', slug, { menu: { ...m, slug, actualizado: ahora }, dueno: clave, creado: previo?.creado || ahora, actualizado: ahora });
  await anotarMenu(clave, slug);
  return { ok: true, slug };
}

export async function obtener(slug) {
  if (!/^[a-z0-9-]{1,60}$/.test(slug || '')) return null;
  const r = await leer('menus', slug);
  return r?.menu || null;
}

/** Inserta el menú en la plantilla menu.html (la misma que usa el kit descargable). */
export function htmlMenu(plantilla, menu) {
  const datos = `<script>window.__MENU__=${JSON.stringify(menu).replace(/</g, '\\u003c')};</script>`;
  return plantilla.replace('<!--DATOS-->', datos);
}
