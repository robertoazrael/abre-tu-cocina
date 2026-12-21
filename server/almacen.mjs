// Almacenamiento clave-valor muy simple, para que el proyecto se pueda mudar de servidor.
// - En Netlify usa Netlify Blobs (sin configurar base de datos).
// - En cualquier otro lado (Docker, un servidor propio, npm run dev) guarda archivos JSON en DATOS_DIR.
// - En pruebas, DATOS_DIR=":memoria:".
// El resto del código no sabe dónde vive el dato: solo usa las funciones de aquí. Para mudarse:
// scripts/mudanza.mjs copia todo de un lado a otro (docs/mudanza.md).
//
// `marca` es la huella de lo que se leyó. reemplazar() solo escribe si nadie cambió el dato
// mientras tanto: así dos celulares a la vez no se borran cambios.

import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, readdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Todo lo que se guarda. La mudanza recorre esta lista: si agregas un almacén, agrégalo aquí. */
export const ALMACENES = ['prospectos', 'contactos', 'llaves', 'codigos', 'sesiones', 'cocinas', 'menus', 'dispositivos', 'puestos', 'comprobantes', 'ajustes', 'fotos', 'permisos', 'admin', 'uso'];

// Se lee en cada llamada (no al importar) para que las pruebas puedan elegir ':memoria:'.
const dirLocal = () => process.env.DATOS_DIR || fileURLToPath(new URL('../.datos/', import.meta.url));
const memoria = new Map();

let blobs; // undefined = no probado, null = no disponible
// Dentro de Netlify se conecta solo. Desde fuera (scripts/mudanza.mjs) necesita estas dos variables.
const conexion = (name) => ({
  name,
  consistency: 'strong',
  ...(process.env.NETLIFY_SITE_ID && process.env.NETLIFY_AUTH_TOKEN ? { siteID: process.env.NETLIFY_SITE_ID, token: process.env.NETLIFY_AUTH_TOKEN } : {}),
});

async function tienda(nombre) {
  if (process.env.DATOS_DIR) return null; // forzado a archivos o memoria
  if (blobs === undefined) {
    try {
      const m = await import('@netlify/blobs');
      m.getStore(conexion('prueba')); // lanza si no hay conexión; entonces usamos archivos locales
      blobs = m;
    } catch {
      blobs = null;
    }
  }
  return blobs ? blobs.getStore(conexion(nombre)) : null;
}

export const hayNetlify = async () => Boolean(await tienda('prueba'));

// ---------- Archivos y memoria ----------

const seguro = (k) => encodeURIComponent(k).replace(/_/g, '%5F').replace(/%/g, '_');
const original = (f) => decodeURIComponent(f.replace(/\.json$/, '').replace(/_/g, '%'));
const ruta = (nombre, clave) => join(dirLocal(), nombre, seguro(clave) + '.json');
const huella = (crudo) => createHash('sha256').update(crudo).digest('hex').slice(0, 24);

async function leerCrudo(nombre, clave) {
  if (dirLocal() === ':memoria:') return memoria.get(`${nombre}/${clave}`) ?? null;
  try {
    return await readFile(ruta(nombre, clave), 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw e;
  }
}

async function escribirCrudo(nombre, clave, crudo) {
  if (dirLocal() === ':memoria:') return void memoria.set(`${nombre}/${clave}`, crudo);
  await mkdir(join(dirLocal(), nombre), { recursive: true, mode: 0o700 });
  // Primero a un temporal y luego se renombra: si se va la luz, nunca queda un archivo a medias.
  const final = ruta(nombre, clave);
  const temporal = `${final}.${randomUUID()}.tmp`;
  await writeFile(temporal, crudo, { mode: 0o600 });
  await rename(temporal, final);
}

// Las escrituras condicionales se forman en fila: este modo corre en UN solo proceso.
let fila = Promise.resolve();
function enFila(fn) {
  const turno = fila.then(fn, fn);
  fila = turno.catch(() => {});
  return turno;
}

// ---------- Lo que usa el resto del código ----------

export async function leer(nombre, clave) {
  return (await leerConMarca(nombre, clave)).valor;
}

/** { valor, marca } — valor es null si no existe. */
export async function leerConMarca(nombre, clave) {
  const t = await tienda(nombre);
  if (t) {
    const r = await t.getWithMetadata(clave, { type: 'json' });
    return { valor: r?.data ?? null, marca: r?.etag ?? null };
  }
  const crudo = await leerCrudo(nombre, clave);
  return crudo === null ? { valor: null, marca: null } : { valor: JSON.parse(crudo), marca: huella(crudo) };
}

export async function guardar(nombre, clave, valor) {
  const t = await tienda(nombre);
  if (t) return void (await t.setJSON(clave, valor));
  return enFila(() => escribirCrudo(nombre, clave, JSON.stringify(valor, null, 2)));
}

/** Guarda solo si la clave no existía. Devuelve true si la creó. */
export async function crear(nombre, clave, valor) {
  const t = await tienda(nombre);
  if (t) return (await t.setJSON(clave, valor, { onlyIfNew: true })).modified;
  return enFila(async () => {
    if ((await leerCrudo(nombre, clave)) !== null) return false;
    await escribirCrudo(nombre, clave, JSON.stringify(valor, null, 2));
    return true;
  });
}

/** Guarda solo si el dato sigue igual que cuando se leyó. Devuelve true si se guardó. */
export async function reemplazar(nombre, clave, valor, marca) {
  if (!marca) return crear(nombre, clave, valor);
  const t = await tienda(nombre);
  if (t) return (await t.setJSON(clave, valor, { onlyIfMatch: marca })).modified;
  return enFila(async () => {
    const actual = await leerCrudo(nombre, clave);
    if (actual === null || huella(actual) !== marca) return false;
    await escribirCrudo(nombre, clave, JSON.stringify(valor, null, 2));
    return true;
  });
}

export async function borrar(nombre, clave) {
  const t = await tienda(nombre);
  if (t) return void (await t.delete(clave));
  return enFila(async () => {
    if (dirLocal() === ':memoria:') memoria.delete(`${nombre}/${clave}`);
    else await rm(ruta(nombre, clave), { force: true });
  });
}

/** Lee, cambia y guarda sin pisar cambios ajenos. `fn` recibe el valor y devuelve el nuevo (o null para no tocar). */
export async function cambiar(nombre, clave, fn) {
  for (let i = 0; i < 6; i++) {
    const { valor, marca } = await leerConMarca(nombre, clave);
    if (!valor) return null;
    const nuevo = fn(valor);
    if (!nuevo) return valor;
    if (await reemplazar(nombre, clave, nuevo, marca)) return nuevo;
  }
  throw new Error(`No se pudo guardar ${nombre}: demasiados cambios a la vez.`);
}

export async function listar(nombre) {
  const t = await tienda(nombre);
  if (t) {
    const { blobs: lista } = await t.list();
    return Promise.all(lista.map(async (b) => ({ clave: b.key, valor: await t.get(b.key, { type: 'json' }) })));
  }
  if (dirLocal() === ':memoria:') {
    return [...memoria.entries()].filter(([k]) => k.startsWith(nombre + '/')).map(([k, v]) => ({ clave: k.slice(nombre.length + 1), valor: JSON.parse(v) }));
  }
  let archivos;
  try {
    archivos = await readdir(join(dirLocal(), nombre));
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
  return Promise.all(
    archivos.filter((a) => a.endsWith('.json')).map(async (a) => ({ clave: original(a), valor: JSON.parse(await readFile(join(dirLocal(), nombre, a), 'utf8')) })),
  );
}
