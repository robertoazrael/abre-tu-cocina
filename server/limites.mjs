// Cuánto cabe en una cuenta gratis: cocinas y productos por cocina. Se cambian desde el panel (/admin), sin publicar.
//
//   ajustes/limites      { cocinas, productos }  lo de todas las cuentas
//   prospectos/<cuenta>  .limites = { cocinas?, productos?, nota, hasta? }  excepción para una cuenta
//                        (alguien que paga, o un caso especial). `hasta`: fecha en que vuelve a lo normal.
//
// Quien ya tenía más de lo que ahora se permite lo conserva: puede editar y quitar, pero no agregar.
// MAX_PRODUCTOS (esquema.js) sigue siendo el tope duro para todos: ni una excepción lo pasa.

import { leer, guardar, cambiar } from './almacen.mjs';
import { MAX_PRODUCTOS } from '../public/lib/esquema.js';

export const BASE = { cocinas: 2, productos: 10 };
export const TOPE = { cocinas: 20, productos: MAX_PRODUCTOS };

const falla = (mensaje, status = 400) => Object.assign(new Error(mensaje), { status });
const entero = (v, max) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= max ? n : null;
};

/** Los de todas las cuentas. */
export async function limitesGenerales() {
  const g = await leer('ajustes', 'limites');
  return { cocinas: g?.cocinas || BASE.cocinas, productos: g?.productos || BASE.productos };
}

export async function cambiarGenerales(e) {
  const cocinas = entero(e?.cocinas, TOPE.cocinas);
  const productos = entero(e?.productos, TOPE.productos);
  if (!cocinas || !productos) throw falla(`Cocinas: de 1 a ${TOPE.cocinas}. Productos: de 1 a ${TOPE.productos}.`);
  const nuevo = { cocinas, productos, actualizado: new Date().toISOString() };
  await guardar('ajustes', 'limites', nuevo);
  return nuevo;
}

/** La excepción vigente de una cuenta, o null si no tiene o ya venció. */
export function excepcionDe(p) {
  const x = p?.limites;
  if (!x) return null;
  if (x.hasta && x.hasta < new Date().toISOString().slice(0, 10)) return null;
  return x;
}

/** Lo que le toca a esta cuenta: lo general, o su excepción donde la tenga. */
export async function limitesDe(p) {
  const g = await limitesGenerales();
  const x = excepcionDe(p);
  return { cocinas: x?.cocinas || g.cocinas, productos: x?.productos || g.productos, excepcion: Boolean(x) };
}

/** `e`: { cocinas, productos, nota, hasta } — un campo vacío usa lo general. Sin ninguno, se quita la excepción. */
export async function ponerExcepcion(cuenta, e) {
  const cocinas = e?.cocinas ? entero(e.cocinas, TOPE.cocinas) : null;
  const productos = e?.productos ? entero(e.productos, TOPE.productos) : null;
  if ((e?.cocinas && !cocinas) || (e?.productos && !productos)) throw falla(`Cocinas: de 1 a ${TOPE.cocinas}. Productos: de 1 a ${TOPE.productos}.`);
  const hasta = /^\d{4}-\d{2}-\d{2}$/.test(e?.hasta || '') ? e.hasta : null;
  const nota = String(e?.nota || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 200);
  const limites = cocinas || productos ? { ...(cocinas ? { cocinas } : {}), ...(productos ? { productos } : {}), nota, ...(hasta ? { hasta } : {}), desde: new Date().toISOString() } : null;
  const p = await cambiar('prospectos', cuenta, (x) => {
    const { limites: _, ...resto } = x;
    return limites ? { ...resto, limites } : resto;
  });
  if (!p) throw falla('Esa cuenta ya no existe.', 404);
  return limites;
}

/**
 * ¿Cabe esta lista de productos? Si ya tenía más de los permitidos, puede quedarse igual o quitar, no agregar.
 * Devuelve null si cabe, o el mensaje para ella.
 */
export function revisarProductos(nuevos, antes, max) {
  if (nuevos <= max || nuevos <= antes) return null;
  return antes > max
    ? `Tu cuenta gratis permite ${max} productos por cocina. Tú ya tenías ${antes} y los conservas, pero no puedes agregar más.`
    : `Tu cuenta gratis permite ${max} productos por cocina. Tienes ${nuevos}: quita ${nuevos - max} para guardar.`;
}
