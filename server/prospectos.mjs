// Cuentas de las cocinas (el almacén se sigue llamando "prospectos" para conservar las que ya existen).
//
// La persona deja cómo le dicen y su WhatsApp o correo, y recibe la LLAVE de su cocina: un código
// que abre su cuenta desde cualquier celular. Saber su número NO alcanza para entrar: el número
// está a la vista en su menú.
//
//   prospectos/<cuenta>   alias, contactos, cupo, cocinas y menús. <cuenta> es un identificador al azar.
//   contactos/<huella>    a qué cuenta pertenece un WhatsApp o correo (para no duplicar ni regalar cupo)
//   llaves/<huella>       a qué cuenta abre una llave (nunca se guarda la llave, solo su huella)
//   sesiones/<token>      celulares que ya entraron
//
// Cuentas viejas (antes de la llave): su identificador era la huella del contacto. Siguen funcionando
// en el celular donde están abiertas, y desde ahí crean su llave.
// No se pide nombre completo ni se guarda la IP. El aviso de privacidad está en /privacidad.

import { randomUUID, randomInt, createHash } from 'node:crypto';
import { leer, guardar, crear, borrar, cambiar, listar } from './almacen.mjs';

export const LIMITE_COCINAS = () => Number(process.env.LIMITE_COCINAS || 2);
const RE_CORREO = /^[^\s@<>]{1,64}@[^\s@<>]{1,190}\.[a-z]{2,}$/i;
const ALFABETO = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'; // sin letras y números que se confunden (0 O, 1 I L, U V)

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

/** ¿De qué cuenta es este contacto? null si de nadie. */
async function cuentaDe(tipo, valor) {
  const h = huellaContacto(tipo, valor);
  const c = await leer('contactos', h);
  if (c) return c.cuenta;
  const vieja = await leer('prospectos', h); // cuentas viejas: el identificador es la huella
  return vieja?.[tipo] === valor ? h : null;
}

async function apartarContacto(tipo, valor, cuenta) {
  const duena = await cuentaDe(tipo, valor);
  if (duena) return duena === cuenta;
  return crear('contactos', huellaContacto(tipo, valor), { cuenta });
}

async function soltarContacto(tipo, valor, cuenta) {
  const h = huellaContacto(tipo, valor);
  if ((await leer('contactos', h))?.cuenta === cuenta) await borrar('contactos', h);
}

function leerContacto(entrada, { alias, errores }) {
  const whatsapp = normalizarWhatsApp(entrada?.whatsapp);
  const correo = limpiar(entrada?.correo, 120).toLowerCase();
  if (!alias) errores.push('Dinos cómo te llamamos.');
  if (entrada?.whatsapp && !whatsapp) errores.push('Ese WhatsApp no parece completo (10 dígitos).');
  else if (!whatsapp && !correo) errores.push('Déjanos tu WhatsApp o tu correo.');
  if (correo && !RE_CORREO.test(correo)) errores.push('Ese correo no parece válido.');
  return { whatsapp, correo };
}

// ---------- Llave y sesiones ----------

const limpiarLlave = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Crea una llave nueva para la cuenta. La anterior deja de servir. Solo aquí se conoce completa. */
export async function nuevaLlave(cuenta) {
  const cruda = Array.from({ length: 12 }, () => ALFABETO[randomInt(ALFABETO.length)]).join('');
  const huella = sha(`llave:${cruda}`);
  await guardar('llaves', huella, { cuenta });
  let anterior;
  const p = await cambiar('prospectos', cuenta, (x) => {
    anterior = x.llave;
    return { ...x, llave: huella, actualizado: new Date().toISOString() };
  });
  if (!p) {
    await borrar('llaves', huella);
    return null;
  }
  if (anterior) await borrar('llaves', anterior);
  return cruda.match(/.{4}/g).join('-');
}

// Cada cuenta tiene una «ronda». Cerrar las demás sesiones es pasar a la ronda siguiente: las
// sesiones de rondas anteriores dejan de valer. (Con fechas, dos cosas en el mismo instante empatan.)
const rondaDe = (x) => x?.ronda || 0;

async function abrirSesion(cuenta, ronda = 0) {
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

/** Entrar con la llave desde otro celular. */
export async function entrar(llave) {
  const cruda = limpiarLlave(llave);
  const l = cruda.length === 12 ? await leer('llaves', sha(`llave:${cruda}`)) : null;
  const p = l && (await leer('prospectos', l.cuenta));
  // Si la llave se cambió, la huella guardada en la cuenta es la que manda.
  if (!p || p.llave !== sha(`llave:${cruda}`)) return { ok: false, error: 'Esa llave no abre ninguna cocina. Revisa que esté completa.' };
  return { ok: true, token: await abrirSesion(l.cuenta, rondaDe(p)), ...datosCuenta(p) };
}

// ---------- Cuenta ----------

export function datosCuenta(p) {
  return { alias: p.alias, whatsapp: p.whatsapp, correo: p.correo, aceptaContacto: p.aceptaContacto, tieneLlave: Boolean(p.llave), quedan: quedanCocinas(p), cocinasMax: LIMITE_COCINAS() };
}

const YA_EXISTE = 'Ya hay una cuenta con ese contacto. Entra con la llave de tu cocina.';

export async function registrar(entrada) {
  const alias = limpiar(entrada?.alias, 40);
  const errores = [];
  const { whatsapp, correo } = leerContacto(entrada, { alias, errores });
  if (entrada?.acepta !== true) errores.push('Necesitamos que aceptes el aviso de privacidad.');
  if (errores.length) return { ok: false, errores };

  const cuenta = randomUUID();
  const apartados = [];
  for (const [tipo, valor] of [['whatsapp', whatsapp], ['correo', correo]]) {
    if (!valor) continue;
    if (!(await apartarContacto(tipo, valor, cuenta))) {
      for (const [t, v] of apartados) await soltarContacto(t, v, cuenta);
      return { ok: false, existe: true, errores: [YA_EXISTE] };
    }
    apartados.push([tipo, valor]);
  }
  const ahora = new Date().toISOString();
  const p = { alias, whatsapp, correo, aceptaContacto: entrada?.aceptaContacto === true, cocinas: 0, cocinasIds: [], menus: [], creado: ahora, actualizado: ahora };
  await guardar('prospectos', cuenta, p);
  const llave = await nuevaLlave(cuenta);
  return { ok: true, token: await abrirSesion(cuenta), llave, ...datosCuenta({ ...p, llave }) };
}

/** Cambiar cómo le dicen, su WhatsApp o su correo. La cuenta y sus menús siguen siendo los mismos. */
export async function actualizarCuenta(s, entrada) {
  const alias = limpiar(entrada?.alias, 40);
  const errores = [];
  const nuevo = leerContacto(entrada, { alias, errores });
  if (errores.length) return { ok: false, errores };
  const previo = s.prospecto;
  const apartados = [];
  for (const tipo of ['whatsapp', 'correo']) {
    if (!nuevo[tipo] || nuevo[tipo] === previo[tipo]) continue;
    if (!(await apartarContacto(tipo, nuevo[tipo], s.clave))) {
      for (const t of apartados) await soltarContacto(t, nuevo[t], s.clave);
      return { ok: false, existe: true, errores: ['Ese contacto ya está en otra cuenta.'] };
    }
    apartados.push(tipo);
  }
  const p = await cambiar('prospectos', s.clave, (x) => ({ ...x, alias, ...nuevo, aceptaContacto: entrada?.aceptaContacto === true, actualizado: new Date().toISOString() }));
  for (const tipo of ['whatsapp', 'correo']) {
    if (previo[tipo] && previo[tipo] !== nuevo[tipo]) await soltarContacto(tipo, previo[tipo], s.clave);
  }
  return { ok: true, prospecto: p, whatsappAnterior: previo.whatsapp };
}

/**
 * Soporte: la cocinera perdió su celular y su llave. El dueño del proyecto comprueba en persona o por
 * llamada que es ella, y aquí le saca una llave nueva. Se cierran todas las sesiones anteriores.
 */
export async function llavePorSoporte({ whatsapp, correo }) {
  const wa = normalizarWhatsApp(whatsapp);
  const mail = limpiar(correo, 120).toLowerCase();
  const cuenta = (wa && (await cuentaDe('whatsapp', wa))) || (mail && (await cuentaDe('correo', mail)));
  if (!cuenta) return null;
  const llave = await nuevaLlave(cuenta);
  const p = await cambiar('prospectos', cuenta, (x) => ({ ...x, ronda: rondaDe(x) + 1 }));
  return { alias: p.alias, llave };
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
