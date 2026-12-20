// La cocina completa (costos, precios, horarios, datos de cobro) guardada en la cuenta de su dueña.
// Es la única copia que manda: el menú público SIEMPRE se calcula aquí a partir de ella, así que
// cambiar un precio cambia el menú sin que nadie tenga que volver a compartir nada.
//
// `version` sube con cada cambio. Si dos celulares editan la misma cocina, el que llega tarde recibe
// la versión vigente en lugar de borrar lo que hizo el otro.

import { normalizarRegistro, menuPublico, bloqueosPublicar } from '../public/lib/esquema.js';
import { leer, leerConMarca, crear, reemplazar, borrar } from './almacen.mjs';
import { limpiarFotos } from './fotos.mjs';
import { anotarCocina, quitarCocina } from './prospectos.mjs';
import { publicar, esDeQuien } from './menus.mjs';
import { limitesDe, revisarProductos } from './limites.mjs';

// Cuántas cocinas y productos caben: server/limites.mjs (se cambian desde /admin).
// Quien ya tenía más los conserva, pero no agrega.
const RE_ID = /^[a-f0-9-]{20,40}$/i;

const paraElla = ({ dueno, ...c }) => c;

export async function misCocinas(s) {
  const lista = await Promise.all((s.prospecto.cocinasIds || []).map((id) => leer('cocinas', id)));
  return lista.filter((c) => c?.dueno === s.clave).map(paraElla).sort((a, b) => (a.actualizado < b.actualizado ? 1 : -1));
}

/**
 * @param {object} s sesión
 * @param {{id:string, registro:object, version?:number, slug?:string}} entrada  `slug`: enlace que ya tenía antes de tener cuenta
 * @param {string|null} dispositivo huella del celular (para reclamar ese enlace)
 */
export async function guardarCocina(s, { id, registro, version = 0, slug }, dispositivo = null) {
  if (!RE_ID.test(id || '')) return { ok: false, error: 'Cocina no válida.' };
  const limpio = normalizarRegistro(registro).registro;
  const ahora = new Date().toISOString();
  const { valor: previa, marca } = await leerConMarca('cocinas', id);
  const lim = await limitesDe(s.prospecto);
  if (previa && previa.dueno !== s.clave) return { ok: false, error: 'Esa cocina no es de esta cuenta.', status: 403 };
  const sobran = revisarProductos(limpio.productos.length, previa?.registro?.productos?.length || 0, lim.productos);
  if (sobran) return { ok: false, limiteProductos: lim.productos, error: sobran, status: 409 };
  let cocina;
  if (!previa) {
    // Ya se había guardado y no está: la borró en otro celular. Que no reviva.
    if (version > 0) return { ok: false, borrada: true, error: 'Esta cocina ya se borró.', status: 410 };
    if ((await misCocinas(s)).length >= lim.cocinas) return { ok: false, lleno: true, error: `Ya tienes ${lim.cocinas} cocinas. Borra una para guardar esta.`, status: 409 };
    const suyo = slug && esDeQuien(await leer('menus', slug), { sesion: s, dispositivo, cocina: id });
    cocina = { id, dueno: s.clave, registro: limpio, slug: suyo ? slug : null, version: 1, creado: ahora, actualizado: ahora };
    // Primero se anota en la cuenta: si algo falla a la mitad, no queda una cocina que nadie encuentra.
    await anotarCocina(s.clave, id);
    if (!(await crear('cocinas', id, cocina))) return guardarCocina(s, { id, registro, version, slug }, dispositivo);
  } else {
    if (JSON.stringify(previa.registro) === JSON.stringify(limpio)) cocina = previa;
    else if (version !== previa.version) return { ok: false, conflicto: true, cocina: paraElla(previa) };
    else {
      cocina = { ...previa, registro: limpio, version: previa.version + 1, actualizado: ahora };
      if (!(await reemplazar('cocinas', id, cocina, marca))) return { ok: false, conflicto: true, cocina: paraElla(await leer('cocinas', id)) };
    }
  }
  if (previa && cocina !== previa) await limpiarFotos(id, previa.registro, limpio);
  // Si ya tenía enlace, el menú se pone al día. Si le falta algo (borró su número, por ejemplo),
  // se queda el último menú bueno y se le avisa.
  let pendientes = [];
  if (cocina.slug) {
    const r = await publicarCocina(s, id, dispositivo);
    if (!r.ok) pendientes = r.pendientes || [r.error];
  }
  return { ok: true, version: cocina.version, slug: cocina.slug, pendientes };
}

export async function publicarCocina(s, id, dispositivo = null) {
  const cocina = RE_ID.test(id || '') ? await leer('cocinas', id) : null;
  if (cocina?.dueno !== s.clave) return { ok: false, error: 'No encontramos esa cocina en tu cuenta.', status: 404 };
  const pendientes = bloqueosPublicar(cocina.registro);
  if (pendientes.length) return { ok: false, error: pendientes[0].texto, pendientes: pendientes.map((p) => p.texto) };
  const r = await publicar({ menu: menuPublico(cocina.registro).menu, slugPedido: cocina.slug, cocina: id }, { sesion: s, dispositivo });
  if (!r.ok) return r;
  if (cocina.slug !== r.slug) {
    for (let i = 0; i < 5; i++) {
      const { valor, marca } = await leerConMarca('cocinas', id);
      if (await reemplazar('cocinas', id, { ...valor, slug: r.slug }, marca)) break;
    }
  }
  return r;
}

/**
 * Borra la cocina y todo lo suyo: menú público, pedidos, comprobantes, fotos y permisos de asistentes.
 * La cocina se borra casi al final: si algo falla a la mitad, sigue en su lista y puede intentarlo otra vez.
 * `conPedidos`: ya le avisamos que hay pedidos sin entregar y aun así quiere borrarla.
 */
export async function borrarCocina(s, { id, conPedidos = false } = {}) {
  const cocina = RE_ID.test(id || '') ? await leer('cocinas', id) : null;
  if (cocina?.dueno !== s.clave) return { ok: false, error: 'No encontramos esa cocina en tu cuenta.', status: 404 };
  const puesto = await leer('puestos', id);
  const activos = (puesto?.pedidos || []).filter((p) => !['entregado', 'cancelado'].includes(p.estado)).length;
  if (activos && conPedidos !== true) return { ok: false, activos, error: 'Esta cocina tiene pedidos sin entregar.', status: 409 };

  if (cocina.slug && esDeQuien(await leer('menus', cocina.slug), { sesion: s, cocina: id })) await borrar('menus', cocina.slug);
  const permisos = await leer('permisos', `cocina-${id}`);
  await Promise.all((permisos?.lista || []).map((p) => borrar('permisos', p.huella)));
  await borrar('permisos', `cocina-${id}`);
  await Promise.all((puesto?.pedidos || []).filter((p) => p.pago === 'transferencia').map((p) => borrar('comprobantes', p.id)));
  await borrar('puestos', id);
  await limpiarFotos(id, cocina.registro, null);
  await borrar('cocinas', id);
  await quitarCocina(s.clave, id, cocina.slug);
  return { ok: true };
}

/** Cambió su WhatsApp en la cuenta: se cambia también en las cocinas que usaban el número anterior. */
export async function cambiarContacto(s, anterior, nuevo, mismoNumero) {
  if (!anterior || !nuevo || anterior === nuevo) return 0;
  let n = 0;
  for (const c of await misCocinas(s)) {
    if (!['whatsapp', 'telefono'].includes(c.registro.pedido.canal) || mismoNumero(c.registro.pedido.contacto) !== anterior) continue;
    const registro = { ...c.registro, pedido: { ...c.registro.pedido, contacto: nuevo.replace(/^52(?=\d{10}$)/, '') } };
    const r = await guardarCocina(s, { id: c.id, registro, version: c.version });
    if (r.ok) n++;
  }
  return n;
}
