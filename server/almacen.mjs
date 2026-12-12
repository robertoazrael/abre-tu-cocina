// Almacenamiento clave-valor muy simple.
// - En Netlify usa Netlify Blobs (incluido y gratuito en el plan básico, sin configurar base de datos).
// - En local (npm run dev / pruebas) guarda archivos JSON en .datos/ (ignorada por git).
// Así el resto del código no sabe dónde vive el dato: solo llama a leer/guardar/listar.

import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Se lee en cada llamada (no al importar) para que las pruebas puedan elegir ':memoria:'.
const dirLocal = () => process.env.DATOS_DIR || fileURLToPath(new URL('../.datos/', import.meta.url));
const memoria = new Map(); // para pruebas: DATOS_DIR=":memoria:"

let blobs; // undefined = no probado, null = no disponible
async function tienda(nombre) {
  if (process.env.DATOS_DIR) return null; // forzado a local o memoria
  if (blobs === undefined) {
    try {
      const m = await import('@netlify/blobs');
      // Lanza si no estamos dentro de Netlify; entonces usamos archivos locales.
      m.getStore({ name: 'prueba', consistency: 'strong' });
      blobs = m;
    } catch {
      blobs = null;
    }
  }
  return blobs ? blobs.getStore({ name: nombre, consistency: 'strong' }) : null;
}

const seguro = (k) => encodeURIComponent(k).replace(/%/g, '_');

export async function leer(nombre, clave) {
  const t = await tienda(nombre);
  const DIR_LOCAL = dirLocal();
  if (t) return (await t.get(clave, { type: 'json' })) ?? null;
  if (DIR_LOCAL === ':memoria:') return structuredClone(memoria.get(`${nombre}/${clave}`) ?? null);
  try {
    return JSON.parse(await readFile(join(DIR_LOCAL, nombre, seguro(clave) + '.json'), 'utf8'));
  } catch {
    return null;
  }
}

export async function guardar(nombre, clave, valor) {
  const t = await tienda(nombre);
  const DIR_LOCAL = dirLocal();
  if (t) return t.setJSON(clave, valor);
  if (DIR_LOCAL === ':memoria:') return void memoria.set(`${nombre}/${clave}`, structuredClone(valor));
  await mkdir(join(DIR_LOCAL, nombre), { recursive: true });
  await writeFile(join(DIR_LOCAL, nombre, seguro(clave) + '.json'), JSON.stringify(valor, null, 2));
}

export async function listar(nombre) {
  const t = await tienda(nombre);
  const DIR_LOCAL = dirLocal();
  if (t) {
    const { blobs: lista } = await t.list();
    return Promise.all(lista.map(async (b) => ({ clave: b.key, valor: await t.get(b.key, { type: 'json' }) })));
  }
  if (DIR_LOCAL === ':memoria:') {
    return [...memoria.entries()].filter(([k]) => k.startsWith(nombre + '/')).map(([k, v]) => ({ clave: k.slice(nombre.length + 1), valor: v }));
  }
  try {
    const archivos = await readdir(join(DIR_LOCAL, nombre));
    return Promise.all(archivos.map(async (a) => ({ clave: decodeURIComponent(a.replace(/\.json$/, '').replace(/_/g, '%')), valor: JSON.parse(await readFile(join(DIR_LOCAL, nombre, a), 'utf8')) })));
  } catch {
    return [];
  }
}
