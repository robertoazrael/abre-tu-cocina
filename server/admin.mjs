// Panel de administración (/admin). Solo para el dueño del proyecto.
//
// Se entra igual que las cocineras: un código de 6 números al correo. Pero solo llega a los correos
// de ADMIN_CORREOS (separados por coma, punto y coma o espacio). A cualquier otro se le contesta lo mismo y no se manda nada.
//
//   admin/sesion-<token>   sesión del panel; vence en 12 horas
//   admin/bitacora         lo que se hizo desde el panel (las últimas 1000 acciones)
//
// Al borrar una cuenta, la bitácora NO guarda su correo ni su WhatsApp: guarda una huella de cada uno.
// Si esa persona vuelve a preguntar, se busca su huella y se comprueba que sí se borró, sin conservar su dato.

import { randomUUID, createHash } from 'node:crypto';
import { leer, guardar, borrar, cambiar, crear, listar } from './almacen.mjs';
import { mandarCodigo, comprobar } from './acceso.mjs';
import { limpiarCorreo, normalizarWhatsApp, soltarContacto, buscarContacto } from './prospectos.mjs';
import { borrarCocina } from './cocinas.mjs';
import { ponerInterruptores, quitarAsistente, cambiarVencimiento, asistentesConectados } from './salud.mjs';
import { pasarFotosAR2 } from './fotos.mjs';
import { limitesGenerales, limitesDe, cambiarGenerales, ponerExcepcion, excepcionDe, TOPE } from './limites.mjs';

const VIVE_MS = 12 * 3600 * 1000;
const MAX_BITACORA = 1000;
const falla = (mensaje, status = 400) => Object.assign(new Error(mensaje), { status });
const sha = (t) => createHash('sha256').update(t).digest('hex');

export const correosAdmin = () =>
  String(process.env.ADMIN_CORREOS || '')
    .split(/[,;\s]+/) // coma, punto y coma o espacios
    .map(limpiarCorreo)
    .filter(Boolean);

/** Huella para la bitácora: permite comprobar un borrado sin guardar el dato. */
export const huellaDato = (v) => (v ? sha(`borrado:${String(v).trim().toLowerCase()}`).slice(0, 16) : '');

// ---------- Entrar ----------

/** La respuesta es igual sea o no un correo de administración: así nadie averigua cuáles son. */
export async function pedirCodigoAdmin(e) {
  const correo = limpiarCorreo(e?.correo);
  if (!correo) throw falla('Escribe un correo válido.');
  if (correosAdmin().includes(correo)) await mandarCodigo('admin', correo);
  return { ok: true };
}

export async function entrarAdmin(e) {
  const correo = limpiarCorreo(e?.correo);
  if (!correo || !correosAdmin().includes(correo)) throw falla('Ese código no es. Revisa los 6 números.');
  await comprobar('admin', correo, e?.codigo);
  const token = randomUUID();
  await guardar('admin', `sesion-${token}`, { correo, vence: Date.now() + VIVE_MS });
  await anotar(correo, 'entró al panel');
  return { ok: true, token, correo };
}

/** { correo } si la sesión vale y ese correo sigue en ADMIN_CORREOS; si no, null. */
export async function sesionAdmin(token) {
  if (typeof token !== 'string' || !/^[a-f0-9-]{36}$/.test(token)) return null;
  const s = await leer('admin', `sesion-${token}`);
  if (!s || s.vence < Date.now() || !correosAdmin().includes(s.correo)) return null;
  return { token, correo: s.correo };
}

export const salirAdmin = (a) => borrar('admin', `sesion-${a.token}`);

// ---------- Bitácora ----------

export async function anotar(quien, que, detalle = {}) {
  const entrada = { cuando: new Date().toISOString(), quien, que, ...detalle };
  if (!(await crear('admin', 'bitacora', { lista: [entrada] }))) {
    await cambiar('admin', 'bitacora', (b) => ({ lista: [entrada, ...(b.lista || [])].slice(0, MAX_BITACORA) }));
  }
}

/** `q`: si es un correo o un WhatsApp, se busca por su huella (para comprobar un borrado). */
export async function verBitacora(q = '') {
  const lista = (await leer('admin', 'bitacora'))?.lista || [];
  const t = String(q || '').trim();
  if (!t) return { lista: lista.slice(0, 200) };
  const huellas = [huellaDato(limpiarCorreo(t)), huellaDato(normalizarWhatsApp(t))].filter(Boolean);
  return { lista: lista.filter((x) => huellas.some((h) => x.huellas?.includes(h)) || JSON.stringify(x).toLowerCase().includes(t.toLowerCase())).slice(0, 200) };
}

// ---------- Leer ----------

const RE_ID = /^[a-z0-9-]{20,64}$/i;

/** Pedidos y clientes de una cocina: los vigentes y los de los días ya cerrados. */
function cifrasPuesto(puesto) {
  const pedidos = puesto?.pedidos || [];
  const cortes = puesto?.cortes || [];
  const cerrados = cortes.flatMap((c) => c.lista || []);
  const activos = pedidos.filter((p) => !['entregado', 'cancelado'].includes(p.estado)).length;
  // Los días cerrados ya no guardan teléfonos: ahí se cuentan los nombres.
  const clientes = new Set([...pedidos.map((p) => p.tel || `n:${p.nombre}`), ...cerrados.map((p) => `n:${p.nombre}`)]);
  const vendido = cortes.reduce((t, c) => t + (c.vendido || 0), 0);
  const fechas = [...pedidos.map((p) => p.creado), ...cortes.map((c) => c.cerrado)].filter(Boolean).sort();
  return { pedidos: pedidos.length + cerrados.length, activos, clientes: clientes.size, vendido: Math.round(vendido * 100) / 100, diasCerrados: cortes.length, ultimoPedido: fechas.at(-1) || null };
}

async function resumenCocina(id, cuenta) {
  const c = await leer('cocinas', id);
  if (!c || c.dueno !== cuenta) return null;
  const r = c.registro || {};
  return {
    id,
    nombre: r.negocio?.nombre || '(sin nombre)',
    zona: r.negocio?.zona || '',
    productos: (r.productos || []).length,
    slug: c.slug || null,
    creado: c.creado,
    actualizado: c.actualizado,
    asistentes: ((await leer('permisos', `cocina-${id}`))?.lista || []).length,
    ...cifrasPuesto(await leer('puestos', id)),
  };
}

const fila = (clave, p) => ({ cuenta: clave, alias: p.alias, whatsapp: p.whatsapp || '', correo: p.correo || '', cocinas: (p.cocinasIds || []).length, creado: p.creado });

/** Busca por correo, WhatsApp, cómo le dicen o el nombre de su enlace. */
export async function buscar(q) {
  const t = String(q || '').trim().toLowerCase();
  if (t.length < 3) throw falla('Escribe al menos 3 letras o números.');
  // Correo o WhatsApp exactos: directo, sin recorrer todo.
  const exacto = (limpiarCorreo(t) && (await buscarContacto('correo', limpiarCorreo(t)))) || (normalizarWhatsApp(t) && (await buscarContacto('whatsapp', normalizarWhatsApp(t))));
  if (exacto) {
    const p = await leer('prospectos', exacto.cuenta);
    if (p) return { lista: [fila(exacto.cuenta, p)] };
  }
  const digitos = t.replace(/\D/g, '');
  const lista = (await listar('prospectos'))
    .filter(({ valor: p }) => p)
    .filter(({ valor: p }) =>
      [p.alias, p.correo, p.cambio?.correo, ...(p.menus || [])].some((x) => String(x || '').toLowerCase().includes(t)) || (digitos.length >= 4 && String(p.whatsapp || '').includes(digitos)),
    )
    .map(({ clave, valor }) => fila(clave, valor))
    .sort((a, b) => (a.creado < b.creado ? 1 : -1));
  return { lista: lista.slice(0, 50), mas: lista.length > 50 };
}

export async function verCuenta(cuenta) {
  if (!RE_ID.test(cuenta || '')) throw falla('Cuenta no válida.');
  const p = await leer('prospectos', cuenta);
  if (!p) throw falla('Esa cuenta ya no existe.', 404);
  const cocinas = (await Promise.all((p.cocinasIds || []).map((id) => resumenCocina(id, cuenta)))).filter(Boolean);
  const sesiones = (await listar('sesiones')).filter((x) => x.valor?.clave === cuenta).length;
  const suma = (k) => cocinas.reduce((t, c) => t + c[k], 0);
  return {
    cuenta,
    alias: p.alias,
    whatsapp: p.whatsapp || '',
    correo: p.correo || '',
    correoVerificado: Boolean(p.correoVerificado),
    cambioCorreo: p.cambio?.correo || null,
    aceptaContacto: Boolean(p.aceptaContacto),
    creado: p.creado,
    actualizado: p.actualizado,
    usosIA: p.cocinas || 0,
    menus: p.menus || [],
    sesiones,
    plan: excepcionDe(p) ? 'con excepción' : 'gratis',
    debe: 0,
    limites: await limitesDe(p),
    excepcion: p.limites || null,
    excepcionVigente: Boolean(excepcionDe(p)),
    totales: { cocinas: cocinas.length, pedidos: suma('pedidos'), activos: suma('activos'), clientes: suma('clientes'), vendido: suma('vendido') },
    cocinas,
  };
}

// ---------- Borrar ----------

/** Lo mismo que hace ella al borrar una cocina, más la nota en la bitácora. */
export async function borrarCocinaAdmin(a, { cuenta, cocina, motivo }) {
  const p = RE_ID.test(cuenta || '') && (await leer('prospectos', cuenta));
  if (!p) throw falla('Esa cuenta ya no existe.', 404);
  const datos = await resumenCocina(cocina, cuenta);
  if (!datos) throw falla('Esa cocina no es de esta cuenta.', 404);
  const r = await borrarCocina({ clave: cuenta, prospecto: p }, { id: cocina, conPedidos: true });
  if (!r.ok) throw falla(r.error, r.status || 400);
  await anotar(a.correo, 'borró una cocina', { cuenta, motivo: limpiarMotivo(motivo), cifras: { pedidos: datos.pedidos, clientes: datos.clientes, productos: datos.productos } });
  return { ok: true };
}

/**
 * Borra la cuenta y todo lo suyo: cocinas (con menú, pedidos, comprobantes, fotos y asistentes), enlaces sueltos,
 * sesiones abiertas, códigos, llave vieja y contactos. Al final, la cuenta. Si algo falla a la mitad, se puede repetir.
 */
export async function borrarCuentaAdmin(a, { cuenta, motivo }) {
  const p = RE_ID.test(cuenta || '') && (await leer('prospectos', cuenta));
  if (!p) throw falla('Esa cuenta ya no existe.', 404);
  const antes = await verCuenta(cuenta);
  const s = { clave: cuenta, prospecto: p };
  for (const id of p.cocinasIds || []) {
    const c = await leer('cocinas', id);
    if (c?.dueno === cuenta) {
      const r = await borrarCocina(s, { id, conPedidos: true });
      if (!r.ok) throw falla(`No se pudo borrar la cocina ${id}: ${r.error}`, 500);
    }
  }
  // Enlaces que quedaron a su nombre sin cocina (de antes de tener cocinas guardadas).
  for (const slug of p.menus || []) if ((await leer('menus', slug))?.dueno === cuenta) await borrar('menus', slug);
  for (const x of await listar('sesiones')) if (x.valor?.clave === cuenta) await borrar('sesiones', x.clave);
  for (const correo of [p.correo, p.cambio?.correo].filter(Boolean)) {
    await soltarContacto('correo', correo, cuenta);
    await borrar('codigos', sha(`entrar:${correo}`).slice(0, 40));
  }
  if (p.whatsapp) await soltarContacto('whatsapp', p.whatsapp, cuenta);
  if (p.llave) await borrar('llaves', p.llave);
  await borrar('prospectos', cuenta);
  await anotar(a.correo, 'borró una cuenta', {
    cuenta,
    motivo: limpiarMotivo(motivo),
    huellas: [huellaDato(p.correo), huellaDato(p.cambio?.correo), huellaDato(p.whatsapp)].filter(Boolean),
    cifras: { cocinas: antes.totales.cocinas, pedidos: antes.totales.pedidos, clientes: antes.totales.clientes, creada: p.creado },
  });
  return { ok: true };
}

const limpiarMotivo = (m) => String(m || '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);

// ---------- Números generales ----------

const semana = (iso) => {
  const d = new Date(iso);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); // lunes
  return d.toISOString().slice(0, 10);
};

export async function numeros() {
  const [cuentas, cocinas, menus, puestos] = await Promise.all(['prospectos', 'cocinas', 'menus', 'puestos'].map((n) => listar(n)));
  const hace30 = new Date(Date.now() - 30 * 864e5).toISOString();
  const cifras = puestos.filter((x) => x.valor).map((x) => cifrasPuesto(x.valor));
  const altas = new Map();
  for (const { valor: p } of cuentas) if (p?.creado) altas.set(semana(p.creado), (altas.get(semana(p.creado)) || 0) + 1);
  const productos = cocinas.map((x) => (x.valor?.registro?.productos || []).length);
  const lim = await limitesGenerales();
  // Quién usa su asistente (Muse, Dots…) y quién no: para saber a quién ofrecerle qué.
  const porCocina = new Map();
  for (const x of await asistentesConectados()) {
    const c = porCocina.get(x.cocina) || { cocina: x.cocina, cocinaNombre: x.cocinaNombre, alias: x.alias, cuenta: x.cuenta, asistentes: [], llamadas: 0, fallas: 0, tipos: {}, ultimo: null };
    c.asistentes.push({ nombre: x.nombre, llamadas: x.uso.n });
    c.llamadas += x.uso.n;
    c.fallas += x.uso.falla;
    for (const [t, n] of Object.entries(x.uso.tipos)) c.tipos[t] = (c.tipos[t] || 0) + n;
    if (x.uso.ultimo && (!c.ultimo || x.uso.ultimo > c.ultimo)) c.ultimo = x.uso.ultimo;
    porCocina.set(x.cocina, c);
  }
  const asistentes = [...porCocina.values()].sort((a, b) => b.llamadas - a.llamadas || (a.cocinaNombre < b.cocinaNombre ? -1 : 1));
  return {
    asistentes,
    cocinasConAsistente: asistentes.length,
    cocinasQueUsanAsistente: asistentes.filter((x) => x.llamadas).length,
    cuentas: cuentas.filter((x) => x.valor).length,
    cuentasConCorreo: cuentas.filter((x) => x.valor?.correoVerificado).length,
    cocinas: cocinas.filter((x) => x.valor).length,
    menusPublicados: menus.filter((x) => x.valor && !x.valor.ejemplo).length,
    menusDeEjemplo: menus.filter((x) => x.valor?.ejemplo).length,
    cocinasConPedidos: cifras.filter((c) => c.pedidos).length,
    cocinasActivas30: cifras.filter((c) => c.ultimoPedido && c.ultimoPedido >= hace30).length,
    pedidos: cifras.reduce((t, c) => t + c.pedidos, 0),
    pedidosActivos: cifras.reduce((t, c) => t + c.activos, 0),
    clientes: cifras.reduce((t, c) => t + c.clientes, 0),
    vendido: Math.round(cifras.reduce((t, c) => t + c.vendido, 0) * 100) / 100,
    // Para decidir los límites: cuántas cocinas pasan del de productos y cuántas cuentas están llenas.
    productos: { masDelLimite: productos.filter((n) => n > lim.productos).length, max: Math.max(0, ...productos) },
    cuentasLlenas: cuentas.filter((x) => x.valor && (x.valor.cocinasIds || []).length >= lim.cocinas).length,
    cuentasConExcepcion: cuentas.filter((x) => excepcionDe(x.valor)).length,
    limites: { ...lim, tope: TOPE },
    altasPorSemana: [...altas.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 12).map(([desde, n]) => ({ desde, n })),
    generado: new Date().toISOString(),
  };
}

// ---------- Límites ----------

export async function cambiarLimitesAdmin(a, e) {
  const antes = await limitesGenerales();
  const nuevo = await cambiarGenerales(e);
  await anotar(a.correo, 'cambió los límites', { motivo: limpiarMotivo(e?.motivo), cifras: { cocinas: `${antes.cocinas} → ${nuevo.cocinas}`, productos: `${antes.productos} → ${nuevo.productos}` } });
  return { ok: true, ...nuevo };
}

/** Excepción para una cuenta: { cuenta, cocinas, productos, nota, hasta }. Sin cocinas ni productos, se quita. */
export async function excepcionAdmin(a, e) {
  if (!RE_ID.test(e?.cuenta || '')) throw falla('Cuenta no válida.');
  const x = await ponerExcepcion(e.cuenta, e);
  await anotar(a.correo, x ? 'puso una excepción de límites' : 'quitó la excepción de límites', { cuenta: e.cuenta, motivo: x?.nota || limpiarMotivo(e?.nota), cifras: x ? { cocinas: x.cocinas || 'general', productos: x.productos || 'general', hasta: x.hasta || 'sin fecha' } : undefined });
  return { ok: true, excepcion: x };
}

// ---------- Salud técnica (server/salud.mjs) ----------

export async function interruptoresAdmin(a, e) {
  const x = await ponerInterruptores(e);
  await anotar(a.correo, x.iaApagada ? 'apagó la IA' : 'prendió la IA', { motivo: limpiarMotivo(e?.motivo) });
  return { ok: true, ...x };
}

export async function quitarAsistenteAdmin(a, e) {
  const r = await quitarAsistente(e);
  await anotar(a.correo, 'desconectó un asistente', { cuenta: e?.cuenta, motivo: limpiarMotivo(e?.motivo), cifras: { asistente: limpiarMotivo(e?.nombre).slice(0, 40) } });
  return r;
}

export async function pasarFotosAdmin(a) {
  const r = await pasarFotosAR2();
  if (r.pasadas || r.fallas) await anotar(a.correo, 'pasó fotos a R2', { cifras: r });
  return r;
}

export async function vencimientoAdmin(a, e) {
  const r = await cambiarVencimiento(e);
  await anotar(a.correo, e?.quitar ? 'quitó un vencimiento' : 'anotó un vencimiento', e?.quitar ? {} : { cifras: { servicio: limpiarMotivo(e?.servicio).slice(0, 60), vence: e?.vence } });
  return r;
}
