// Cuentas de las cocinas (el almacén se sigue llamando "prospectos" para conservar las que ya existen).
//
// Se entra con el correo y un código (acceso.mjs). Saber su WhatsApp NO alcanza: está a la vista en su menú.
//
//   prospectos/<cuenta>   alias, contactos, cupo, cocinas y menús. <cuenta> es un identificador al azar.
//   contactos/<huella>    a qué cuenta pertenece un WhatsApp o correo (para no duplicar ni regalar cupo)
//   sesiones/<token>      celulares que ya entraron
//   llaves/<huella>       las cuentas de antes entraban con una llave. Todavía abre, y se borra en cuanto
//                         registran su correo. Ya no se dan llaves nuevas.
//
// Cuentas aún más viejas: su identificador era la huella del contacto. También siguen funcionando.
// No se pide nombre completo ni se guarda la IP. El aviso de privacidad está en /privacidad.

import { randomUUID, createHash } from 'node:crypto';
import { leer, guardar, crear, borrar, cambiar, listar } from './almacen.mjs';

export const LIMITE_COCINAS = () => Number(process.env.LIMITE_COCINAS || 10);
const RE_CORREO = /^[^\s@<>]{1,64}@[^\s@<>]{1,190}\.[a-z]{2,}$/i;

const sha = (t) => createHash('sha256').update(t).digest('hex');

function limpiar(v, max) {
  return typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

/** 10 dígitos ⇒ México (+52). Devuelve solo dígitos con lada de país, o '' si no parece teléfono. */
export function normalizarWhatsApp(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length === 10) d = '52' + d;
  if (d.length === 13 && d.startsWith('521')) d = '52' + d.slice(3); // formato viejo de celulares MX
  return d.length >= 11 && d.length <= 15 ? d : '';
}

// ---------- Contactos ----------

const huellaContacto = (tipo, valor) => sha(`${tipo === 'whatsapp' ? 'wa' : 'mail'}:${valor}`).slice(0, 32);

/** ¿De qué cuenta es este contacto? { cuenta, desde } o null. `desde`: correo que todavía no abre (cambio por soporte). */
export async function buscarContacto(tipo, valor) {
  if (!valor) return null;
  const h = huellaContacto(tipo, valor);
  const c = await leer('contactos', h);
  if (c) return { cuenta: c.cuenta, desde: c.desde || 0 };
  const vieja = await leer('prospectos', h); // cuentas viejas: el identificador es la huella
  return vieja?.[tipo] === valor ? { cuenta: h, desde: 0 } : null;
}

export async function apartarContacto(tipo, valor, cuenta, desde = 0) {
  const duena = (await buscarContacto(tipo, valor))?.cuenta;
  if (duena) return duena === cuenta;
  return crear('contactos', huellaContacto(tipo, valor), desde ? { cuenta, desde } : { cuenta });
}

export async function soltarContacto(tipo, valor, cuenta) {
  const h = huellaContacto(tipo, valor);
  if ((await leer('contactos', h))?.cuenta === cuenta) await borrar('contactos', h);
}

/** El correo en minúsculas, o '' si no parece correo. */
export function limpiarCorreo(v) {
  const c = limpiar(v, 120).toLowerCase();
  return RE_CORREO.test(c) ? c : '';
}

function leerContacto(entrada, { alias, errores }) {
  const whatsapp = normalizarWhatsApp(entrada?.whatsapp);
  if (!alias) errores.push('Dinos cómo te llamamos.');
  if (entrada?.whatsapp && !whatsapp) errores.push('Ese WhatsApp no parece completo (10 dígitos).');
  else if (!whatsapp) errores.push('Escribe tu WhatsApp (10 dígitos).');
  return { whatsapp };
}

// ---------- Sesiones y llave de antes ----------

const limpiarLlave = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// Cada cuenta tiene una «ronda». Cerrar las demás sesiones es pasar a la ronda siguiente: las
// sesiones de rondas anteriores dejan de valer. (Con fechas, dos cosas en el mismo instante empatan.)
export const rondaDe = (x) => x?.ronda || 0;

export async function abrirSesion(cuenta, ronda = 0) {
  const token = randomUUID();
  await guardar('sesiones', token, { clave: cuenta, ronda, creado: new Date().toISOString() });
  return token;
}

export async function sesion(token) {
  if (!token || typeof token !== 'string' || token.length > 64) return null;
  const s = await leer('sesiones', token);
  if (!s) return null;
  const p = await leer('prospectos', s.clave);
  if (!p || rondaDe(s) !== rondaDe(p)) return null;
  return { token, clave: s.clave, prospecto: p };
}

export const salir = (token) => borrar('sesiones', token);

/** Deja abierta solo la sesión de este celular. */
export async function cerrarOtras(s) {
  const p = await cambiar('prospectos', s.clave, (x) => ({ ...x, ronda: rondaDe(x) + 1 }));
  await guardar('sesiones', s.token, { clave: s.clave, ronda: p.ronda, creado: new Date().toISOString() });
}

/** Entrar con la llave de antes. Al entrar se le pide registrar su correo. */
export async function entrarConLlave(llave) {
  const cruda = limpiarLlave(llave);
  const l = cruda.length === 12 ? await leer('llaves', sha(`llave:${cruda}`)) : null;
  const p = l && (await leer('prospectos', l.cuenta));
  // Si la llave se cambió, la huella guardada en la cuenta es la que manda.
  if (!p || p.llave !== sha(`llave:${cruda}`)) return { ok: false, error: 'Esa llave no abre ninguna cocina. Revisa que esté completa.' };
  return { ok: true, token: await abrirSesion(l.cuenta, rondaDe(p)), ...datosCuenta(p) };
}

// ---------- Cuenta ----------

export function datosCuenta(p) {
  return { alias: p.alias, whatsapp: p.whatsapp, correo: p.correo, aceptaContacto: p.aceptaContacto, correoVerificado: Boolean(p.correoVerificado), cambioCorreo: p.cambio && p.cambio.correo !== p.correo ? p.cambio : null, quedan: quedanCocinas(p), cocinasMax: LIMITE_COCINAS() };
}

/** `correo` ya viene comprobado (acceso.mjs). */
export async function registrar(entrada) {
  const alias = limpiar(entrada?.alias, 40);
  const errores = [];
  const { whatsapp } = leerContacto(entrada, { alias, errores });
  const correo = limpiarCorreo(entrada?.correo);
  if (!correo) errores.push('Primero confirma tu correo.');
  if (entrada?.acepta !== true) errores.push('Necesitamos que aceptes el aviso de privacidad.');
  if (errores.length) return { ok: false, errores };

  const cuenta = randomUUID();
  const apartados = [];
  for (const [tipo, valor] of [['whatsapp', whatsapp], ['correo', correo]]) {
    if (!(await apartarContacto(tipo, valor, cuenta))) {
      for (const [t, v] of apartados) await soltarContacto(t, v, cuenta);
      return { ok: false, existe: true, duena: tipo === 'whatsapp' ? (await buscarContacto(tipo, valor))?.cuenta : null, errores: ['Ese correo ya tiene una cuenta. Entra con él.'] };
    }
    apartados.push([tipo, valor]);
  }
  const ahora = new Date().toISOString();
  const p = { alias, whatsapp, correo, correoVerificado: true, aceptaContacto: entrada?.aceptaContacto === true, cocinas: 0, cocinasIds: [], menus: [], creado: ahora, actualizado: ahora };
  await guardar('prospectos', cuenta, p);
  return { ok: true, token: await abrirSesion(cuenta), ...datosCuenta(p) };
}

/** Cambiar cómo le dicen o su WhatsApp (el correo pide código: acceso.mjs). La cuenta y sus menús siguen siendo los mismos. */
export async function actualizarCuenta(s, entrada) {
  const alias = limpiar(entrada?.alias, 40);
  const errores = [];
  const nuevo = leerContacto(entrada, { alias, errores });
  if (errores.length) return { ok: false, errores };
  const previo = s.prospecto;
  const { whatsapp } = nuevo;
  if (whatsapp !== previo.whatsapp && !(await apartarContacto('whatsapp', whatsapp, s.clave))) return { ok: false, existe: true, errores: ['Ese WhatsApp ya está en otra cuenta.'] };
  const p = await cambiar('prospectos', s.clave, (x) => ({ ...x, alias, whatsapp, aceptaContacto: entrada?.aceptaContacto === true, actualizado: new Date().toISOString() }));
  if (previo.whatsapp && previo.whatsapp !== whatsapp) await soltarContacto('whatsapp', previo.whatsapp, s.clave);
  return { ok: true, prospecto: p, whatsappAnterior: previo.whatsapp };
}

/** Deja ese correo como el de la cuenta, ya comprobado. Desde aquí la llave vieja ya no hace falta. */
export async function ponerCorreo(cuenta, correo, { cerrarTodo = false } = {}) {
  if (!(await apartarContacto('correo', correo, cuenta))) return null;
  let previo;
  const p = await cambiar('prospectos', cuenta, (x) => {
    previo = x;
    const { llave, cambio, ...resto } = x;
    return { ...resto, correo, correoVerificado: true, ronda: rondaDe(x) + (cerrarTodo ? 1 : 0), actualizado: new Date().toISOString() };
  });
  await cambiar('contactos', huellaContacto('correo', correo), (c) => (c.desde ? { cuenta: c.cuenta } : null));
  if (previo.llave) await borrar('llaves', previo.llave);
  for (const viejo of [previo.correo, previo.cambio?.correo]) if (viejo && viejo !== correo) await soltarContacto('correo', viejo, cuenta);
  return p;
}

// ---------- Cupo y pertenencias ----------

export function quedanCocinas(p) {
  return Math.max(0, LIMITE_COCINAS() - (p.cocinas || 0));
}

export const contarCocina = (cuenta) => cambiar('prospectos', cuenta, (p) => ({ ...p, cocinas: (p.cocinas || 0) + 1, actualizado: new Date().toISOString() }));

const agregarA = (campo) => (cuenta, id) =>
  cambiar('prospectos', cuenta, (p) => ((p[campo] || []).includes(id) ? null : { ...p, [campo]: [...(p[campo] || []), id].slice(-20) }));
export const anotarMenu = agregarA('menus');
export const anotarCocina = agregarA('cocinasIds');
/** Al borrar una cocina deja de contar, ella y su enlace. */
export const quitarCocina = (cuenta, id, slug) =>
  cambiar('prospectos', cuenta, (p) => ({ ...p, cocinasIds: (p.cocinasIds || []).filter((x) => x !== id), menus: (p.menus || []).filter((x) => x !== slug) }));

/** CSV para Roberto (se abre en Excel o Google Sheets). */
export async function exportarCSV() {
  const filas = [['alias', 'whatsapp', 'correo', 'acepta_contacto', 'cocinas', 'menus', 'creado', 'actualizado']];
  const todos = await listar('prospectos');
  todos
    .map((x) => x.valor)
    .filter(Boolean)
    .sort((a, b) => (a.creado < b.creado ? 1 : -1))
    .forEach((p) => filas.push([p.alias, p.whatsapp, p.correo, p.aceptaContacto ? 'sí' : 'no', p.cocinas, (p.menus || []).join(' '), p.creado, p.actualizado]));
  // Un alias que empiece con = + - @ se ejecutaría como fórmula en Excel: se le antepone un apóstrofo.
  const celda = (v) => `"${String(v ?? '').replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
  return '﻿' + filas.map((f) => f.map(celda).join(',')).join('\n');
}
