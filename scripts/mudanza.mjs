// Copia TODOS los datos (cuentas, cocinas, menús) de un lugar a otro. Sirve para mudarse y para respaldar.
//
//   node scripts/mudanza.mjs netlify ./respaldo     de Netlify a una carpeta
//   node scripts/mudanza.mjs ./respaldo netlify     de una carpeta a Netlify
//   node scripts/mudanza.mjs ./datos ./respaldo     de una carpeta a otra
//
// La carpeta que resulta se puede usar directo como DATOS_DIR. Para Netlify desde tu computadora hacen
// falta NETLIFY_SITE_ID y NETLIFY_AUTH_TOKEN. No borra nada del origen. Si el destino ya tiene un dato
// con esa clave, lo respeta; con --reemplazar gana el origen.
// Ojo: la copia tiene teléfonos y datos de cobro. No la subas al repositorio ni la mandes por chat.

import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ALMACENES, listar, crear, guardar, hayNetlify } from '../server/almacen.mjs';

async function usar(lugar) {
  if (lugar !== 'netlify') return void (process.env.DATOS_DIR = resolve(lugar));
  delete process.env.DATOS_DIR;
  // Sin esta revisión, almacen.mjs usaría la carpeta local y parecería que sí se conectó.
  if (!(await hayNetlify())) throw new Error('No hay conexión con Netlify: faltan NETLIFY_SITE_ID y NETLIFY_AUTH_TOKEN.');
}

export async function mudar(origen, destino, { reemplazar = false } = {}) {
  const antes = process.env.DATOS_DIR;
  try {
    await usar(origen);
    const todo = [];
    for (const nombre of ALMACENES) for (const x of await listar(nombre)) todo.push([nombre, x.clave, x.valor]);
    await usar(destino);
    const cuenta = { leidos: todo.length, copiados: 0, respetados: 0 };
    for (const [nombre, clave, valor] of todo) {
      if (reemplazar) await guardar(nombre, clave, valor);
      else if (!(await crear(nombre, clave, valor))) {
        cuenta.respetados++;
        continue;
      }
      cuenta.copiados++;
    }
    return cuenta;
  } finally {
    if (antes === undefined) delete process.env.DATOS_DIR;
    else process.env.DATOS_DIR = antes;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [origen, destino] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  if (!origen || !destino) {
    console.error('Uso: node scripts/mudanza.mjs <netlify|carpeta> <netlify|carpeta> [--reemplazar]');
    process.exit(1);
  }
  try {
    const c = await mudar(origen, destino, { reemplazar: process.argv.includes('--reemplazar') });
    console.log(`Listo: ${c.copiados} de ${c.leidos} datos copiados${c.respetados ? `; ${c.respetados} ya estaban en el destino y se respetaron` : ''}.`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
