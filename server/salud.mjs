// Salud técnica para el panel (/admin): versiones, avisos de seguridad, servicios conectados, vencimientos
// y lo que se puede apagar sin publicar.
//
//   admin/salud         la última revisión de versiones (se guarda para no consultar fuera cada vez)
//   admin/vencimientos  lo que vence y hay que renovar: cuentas gratis, tokens, dominios… (se anotan a mano)
//   ajustes/interruptores  { iaApagada }  apagar la IA para todos sin publicar
//
// Las llaves NUNCA salen de aquí: solo si están puestas y si el servicio contesta.

import { randomBytes } from 'node:crypto';
import { leer, guardar, listar, hayNetlify } from './almacen.mjs';
import { permisos } from './asistentes.mjs';
import paquete from '../package.json' with { type: 'json' };
import candado from '../package-lock.json' with { type: 'json' };

const falla = (mensaje, status = 400) => Object.assign(new Error(mensaje), { status });
const ESPERA = 6000;
const texto = (v, max) => String(v || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, max);

// ---------- Versiones ----------

/** Lo que trae este sitio: Node y cada librería (las que pedimos y las que llegan con ellas). */
export function versiones() {
  const directas = Object.keys(paquete.dependencies || {});
  const todas = Object.entries(candado.packages || {})
    .filter(([ruta]) => ruta.startsWith('node_modules/'))
    .map(([ruta, v]) => ({ nombre: ruta.replace(/^.*node_modules\//, ''), version: v.version, directa: directas.includes(ruta.slice(13)) }))
    .filter((x) => x.version);
  return {
    node: process.version,
    nodePide: paquete.engines?.node || '',
    donde: process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME ? 'Netlify' : process.env.DATOS_DIR === '/datos' ? 'Docker' : 'Servidor propio',
    repositorio: (paquete.repository?.url || paquete.repository || '').replace(/^git\+/, '').replace(/\.git$/, ''),
    paquetes: todas.filter((x) => x.directa).map((x) => ({ ...x, pide: paquete.dependencies[x.nombre] })),
    total: todas.length,
    todas,
  };
}

const traer = async (url, opciones = {}) => {
  const r = await fetch(url, { ...opciones, signal: AbortSignal.timeout(ESPERA) });
  if (!r.ok) throw new Error(`${new URL(url).hostname} contestó ${r.status}`);
  return r.json();
};

/** Node: ¿hay una versión más nueva de la misma serie? ¿alguna es de seguridad? ¿cuándo deja de tener soporte? */
async function revisarNode(actual) {
  const [lista, calendario] = await Promise.all([traer('https://nodejs.org/dist/index.json'), traer('https://raw.githubusercontent.com/nodejs/Release/main/schedule.json')]);
  const serie = actual.split('.')[0]; // v24
  const num = (v) => v.slice(1).split('.').map(Number);
  const mayor = (a, b) => { const [x, y] = [num(a), num(b)]; for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
  const nuevas = lista.filter((x) => x.version.startsWith(serie + '.') && mayor(x.version, actual));
  const lts = lista.find((x) => x.lts && !x.version.includes('-'));
  return {
    actual,
    ultimaDeSuSerie: nuevas[0]?.version || actual,
    deSeguridad: nuevas.filter((x) => x.security).map((x) => x.version),
    finDeSoporte: calendario[serie]?.end || null,
    ltsMasNueva: lts ? `${lts.version} (${lts.lts})` : null,
  };
}

/** La última versión publicada de cada librería que pedimos. */
async function revisarNpm(paquetes) {
  return Promise.all(
    paquetes.map(async (p) => {
      try {
        const d = await traer(`https://registry.npmjs.org/${p.nombre.replace('/', '%2f')}/latest`);
        return { nombre: p.nombre, instalada: p.version, ultima: d.version };
      } catch (e) {
        return { nombre: p.nombre, instalada: p.version, error: e.message };
      }
    }),
  );
}

/** Avisos de seguridad conocidos (osv.dev) para TODAS las librerías instaladas, también las que llegan con otras. */
async function revisarAvisos(todas) {
  const r = await traer('https://api.osv.dev/v1/querybatch', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ queries: todas.map((x) => ({ package: { name: x.nombre, ecosystem: 'npm' }, version: x.version })) }),
  });
  return (r.results || []).flatMap((x, i) => (x.vulns || []).map((v) => ({ paquete: todas[i].nombre, version: todas[i].version, id: v.id, url: `https://osv.dev/vulnerability/${v.id}` })));
}

/** Consulta fuera (npm, osv.dev, nodejs.org) y guarda el resultado. Cada fuente puede fallar sola. */
export async function revisarVersiones() {
  const v = versiones();
  const [node, npm, avisos] = await Promise.allSettled([revisarNode(v.node), revisarNpm(v.paquetes), revisarAvisos(v.todas)]);
  const valor = (x) => (x.status === 'fulfilled' ? x.value : { error: x.reason?.message || 'No contestó' });
  const r = { revisado: new Date().toISOString(), node: valor(node), npm: valor(npm), avisos: valor(avisos) };
  await guardar('admin', 'salud', r);
  return r;
}

export async function verVersiones() {
  const { todas, ...v } = versiones();
  return { ...v, ultimaRevision: await leer('admin', 'salud') };
}

// ---------- Servicios ----------

/** Variables que usa el sistema, para qué y si son secretas. Se muestran puestas o no, nunca su valor. */
export const VARIABLES = [
  ['GEMINI_API_KEY', 'IA que arma los menús (Google Gemini)', true],
  ['GEMINI_MODEL', 'Qué modelo de Gemini usar (opcional; si falta, el más barato)', false],
  ['RESEND_API_KEY', 'Manda los correos con el código para entrar (Resend)', true],
  ['CORREO_DE', 'Desde qué dirección salen los correos', false],
  ['CORREO_SOPORTE', 'A dónde llegan las peticiones de ayuda', false],
  ['ADMIN_CORREOS', 'Quién entra a este panel', false],
  ['CLAVE_ADMIN', 'Clave vieja: CSV de cuentas y cambio de correo por script', true],
  ['URL_PUBLICA', 'Dirección propia para los botones de los correos', false],
  ['LIMITE_COCINAS', 'Cuántas veces usa la IA cada cuenta (si falta: 10)', false],
  ['LIMITE_TOTAL', 'Tope de llamadas a Gemini por servidor (si falta: 300)', false],
  ['LIMITE_POR_IP', 'Usos de IA por IP cada 10 minutos (si falta: 20)', false],
  ['R2_CUENTA', 'Fotos en Cloudflare R2 (si falta, se guardan con lo demás)', false],
  ['R2_LLAVE', 'Llave de Cloudflare R2 para las fotos', true],
  ['R2_SECRETO', 'Secreto de Cloudflare R2 para las fotos', true],
  ['R2_ESPACIO', 'Espacio (bucket) de las fotos', false],
  ['FOTOS_URL', 'Dirección pública de las fotos', false],
  ['MODO_EJEMPLO', 'Si vale 1, todo funciona sin IA ni correos (solo para pruebas)', false],
];

async function probarGemini() {
  const llave = process.env.GEMINI_API_KEY;
  if (process.env.MODO_EJEMPLO === '1') return { estado: 'modo de prueba', detalle: 'MODO_EJEMPLO=1: no se usa la IA' };
  if (!llave) return { estado: 'sin llave' };
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': llave }, signal: AbortSignal.timeout(ESPERA) }).catch(() => null);
  if (!r) return { estado: 'no contestó' };
  return r.ok ? { estado: 'bien' } : { estado: r.status === 429 ? 'sin cuota' : 'llave rechazada', detalle: `Gemini contestó ${r.status}` };
}

async function probarResend() {
  const llave = process.env.RESEND_API_KEY;
  if (!llave) return { estado: process.env.MODO_EJEMPLO === '1' ? 'modo de prueba' : 'sin llave' };
  const r = await fetch('https://api.resend.com/domains', { headers: { authorization: `Bearer ${llave}` }, signal: AbortSignal.timeout(ESPERA) }).catch(() => null);
  if (!r) return { estado: 'no contestó' };
  if (r.ok) {
    const d = await r.json().catch(() => ({}));
    return { estado: 'bien', detalle: (d.data || []).map((x) => `${x.name}: ${x.status}`).join(' · ') };
  }
  const d = await r.json().catch(() => ({}));
  // Una llave «solo para mandar» no puede ver los dominios: es lo recomendado, y significa que sí es válida.
  if (r.status === 401 && /restricted/i.test(d.name || d.message || '')) return { estado: 'bien', detalle: 'Llave solo para mandar (lo recomendado)' };
  return { estado: 'llave rechazada', detalle: `Resend contestó ${r.status}` };
}

/** Cada asistente conectado (Muse, WhatsApp…) en todas las cocinas. */
export async function asistentesConectados() {
  const lista = (await listar('permisos')).filter((x) => x.clave.startsWith('cocina-') && x.valor?.lista?.length);
  const filas = [];
  for (const { clave, valor } of lista) {
    const id = clave.slice(7);
    const c = await leer('cocinas', id);
    const p = c && (await leer('prospectos', c.dueno));
    for (const a of valor.lista) filas.push({ id: a.id, nombre: a.nombre, creado: a.creado, cocina: id, cocinaNombre: c?.registro?.negocio?.nombre || '(cocina borrada)', cuenta: c?.dueno || null, alias: p?.alias || '' });
  }
  return filas.sort((a, b) => (a.creado < b.creado ? 1 : -1));
}

/** Desconecta un asistente: su llave deja de servir al momento. Igual que cuando ella lo quita. */
export async function quitarAsistente({ cocina, id }) {
  const c = /^[a-f0-9-]{20,40}$/i.test(cocina || '') && (await leer('cocinas', cocina));
  if (!c) throw falla('No encontramos esa cocina.', 404);
  await permisos({ clave: c.dueno }, { cocina, accion: 'quitar', id: String(id || '') });
  return { ok: true };
}

export async function interruptores() {
  return { iaApagada: false, ...((await leer('ajustes', 'interruptores')) || {}) };
}

/** Apagar la IA para todos: las cocineras siguen armando su menú a mano. Sirve si se dispara el gasto o falla Gemini. */
export async function ponerInterruptores(e) {
  const nuevo = { ...(await interruptores()), ...(typeof e?.iaApagada === 'boolean' ? { iaApagada: e.iaApagada } : {}), actualizado: new Date().toISOString() };
  await guardar('ajustes', 'interruptores', nuevo);
  return nuevo;
}

export async function servicios() {
  const [gemini, resend, avisos, netlify, asistentes, sw] = await Promise.all([probarGemini(), probarResend(), leer('ajustes', 'avisos'), hayNetlify(), asistentesConectados(), interruptores()]);
  const r2 = ['R2_LLAVE', 'R2_SECRETO', 'R2_ESPACIO'].every((k) => process.env[k]) && (process.env.R2_CUENTA || process.env.R2_ENDPOINT);
  const admins = String(process.env.ADMIN_CORREOS || '').split(/[,;\s]+/).filter(Boolean).length;
  return {
    lista: [
      { nombre: 'IA (Google Gemini)', ...gemini, ...(sw.iaApagada ? { estado: 'apagada', detalle: 'La apagaste desde este panel' } : {}), modelo: (process.env.GEMINI_MODEL || 'gemini-flash-lite-latest').split(',')[0] },
      { nombre: 'Correos (Resend)', ...resend },
      { nombre: 'Datos', estado: 'bien', detalle: netlify ? 'Netlify Blobs' : `Archivos en ${process.env.DATOS_DIR || '.datos'}` },
      { nombre: 'Fotos', estado: 'bien', detalle: r2 ? 'Cloudflare R2' : 'Con los demás datos (sin R2)' },
      { nombre: 'Avisos al celular', estado: avisos ? 'bien' : 'sin usar', detalle: avisos ? 'Llaves creadas' : 'Se crean con el primer aviso' },
      { nombre: 'Asistentes (Muse, WhatsApp…)', estado: asistentes.length ? 'bien' : 'sin usar', detalle: `${asistentes.length} conectado(s)` },
      { nombre: 'Panel de administración', estado: admins ? 'bien' : 'sin llave', detalle: `${admins} correo(s) en ADMIN_CORREOS${process.env.CLAVE_ADMIN ? ' · CLAVE_ADMIN puesta' : ''}` },
    ],
    variables: VARIABLES.map(([nombre, para, secreta]) => ({ nombre, para, secreta, puesta: Boolean(process.env[nombre]) })),
    asistentes,
    interruptores: sw,
  };
}

// ---------- Vencimientos ----------

const estadoDe = (vence) => {
  const dias = Math.ceil((new Date(`${vence}T12:00:00Z`) - Date.now()) / 864e5);
  return { dias, estado: dias < 0 ? 'vencido' : dias <= 30 ? 'pronto' : 'bien' };
};

export async function vencimientos() {
  const lista = (await leer('admin', 'vencimientos'))?.lista || [];
  return { lista: lista.map((x) => ({ ...x, ...estadoDe(x.vence) })).sort((a, b) => (a.vence < b.vence ? -1 : 1)) };
}

/** { servicio, que, vence: 'AAAA-MM-DD', nota } para agregar; { quitar: id } para quitar. */
export async function cambiarVencimiento(e) {
  let lista = (await leer('admin', 'vencimientos'))?.lista || [];
  if (e?.quitar) lista = lista.filter((x) => x.id !== e.quitar);
  else {
    const x = { id: randomBytes(5).toString('hex'), servicio: texto(e?.servicio, 60), que: texto(e?.que, 120), vence: String(e?.vence || ''), nota: texto(e?.nota, 200) };
    if (!x.servicio || !/^\d{4}-\d{2}-\d{2}$/.test(x.vence)) throw falla('Escribe el servicio y la fecha en que vence.');
    lista = [...lista, x].slice(-100);
  }
  await guardar('admin', 'vencimientos', { lista });
  return vencimientos();
}

/** Para la pestaña: cuántas cosas piden atención. */
export async function pendientesSalud() {
  const [v, s] = await Promise.all([vencimientos(), leer('admin', 'salud')]);
  return { vencimientos: v.lista.filter((x) => x.estado !== 'bien').length, avisos: Array.isArray(s?.avisos) ? s.avisos.length : 0 };
}
