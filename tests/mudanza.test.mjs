// Portabilidad: lo mismo funciona con archivos, con Netlify Blobs y al mudar de uno a otro.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BlobsServer } from '@netlify/blobs/server';

const base = await mkdtemp(join(tmpdir(), 'cocina-'));
// Un Netlify Blobs de mentiras, en esta computadora.
const falso = new BlobsServer({ directory: join(base, 'blobs'), token: 'prueba', port: 0 });
const { port } = await falso.start();
const direccion = `http://127.0.0.1:${port}`;
delete process.env.DATOS_DIR;
process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({ edgeURL: direccion, uncachedEdgeURL: direccion, siteID: 'sitio', token: 'prueba' })).toString('base64');

const A = await import('../server/almacen.mjs');
const { mudar } = await import('../scripts/mudanza.mjs');
const { crearServidor } = await import('../server/servidor.mjs');
after(async () => {
  await falso.stop();
  await rm(base, { recursive: true, force: true });
});

async function contrato({ aLaVez }) {
  assert.equal(await A.leer('menus', 'nada'), null);
  assert.equal(await A.crear('menus', 'a', { n: 1 }), true);
  assert.equal(await A.crear('menus', 'a', { n: 2 }), false);
  const { valor, marca } = await A.leerConMarca('menus', 'a');
  assert.deepEqual(valor, { n: 1 });
  assert.equal(await A.reemplazar('menus', 'a', { n: 3 }, marca), true);
  assert.equal(await A.reemplazar('menus', 'a', { n: 4 }, marca), false, 'una marca vieja no pisa el cambio');
  const sumar = () => A.cambiar('menus', 'a', (x) => ({ n: x.n + 1 }));
  if (aLaVez) await Promise.all([sumar(), sumar(), sumar()]);
  else for (let i = 0; i < 3; i++) await sumar(); // el servidor de mentiras revisa y escribe en dos pasos
  assert.deepEqual(await A.leer('menus', 'a'), { n: 6 });
  await A.guardar('menus', 'b_ñ', { hola: true });
  assert.deepEqual((await A.listar('menus')).map((x) => x.clave).sort(), ['a', 'b_ñ']);
  await A.borrar('menus', 'a');
  assert.equal(await A.leer('menus', 'a'), null);
}

test('almacén en Netlify Blobs', async () => {
  assert.equal(await A.hayNetlify(), true);
  await contrato({ aLaVez: false });
});

test('almacén en archivos, sin dejar archivos a medias', async () => {
  process.env.DATOS_DIR = join(base, 'archivos');
  await contrato({ aLaVez: true });
  assert.ok((await readdir(join(base, 'archivos/menus'))).every((f) => f.endsWith('.json')));
  delete process.env.DATOS_DIR;
});

test('mudanza: Netlify → carpeta → Netlify, sin pisar lo que ya está', async () => {
  for (const n of A.ALMACENES) await A.guardar(n, 'x', { de: n });
  const copia = join(base, 'respaldo');
  const ida = await mudar('netlify', copia);
  assert.equal(ida.copiados, ida.leidos);
  process.env.DATOS_DIR = copia;
  for (const n of A.ALMACENES) assert.deepEqual(await A.leer(n, 'x'), { de: n });
  await A.guardar('menus', 'x', { de: 'cambiado' });
  delete process.env.DATOS_DIR;
  assert.equal((await mudar(copia, 'netlify')).copiados, 0);
  assert.deepEqual(await A.leer('menus', 'x'), { de: 'menus' });
  await mudar(copia, 'netlify', { reemplazar: true });
  assert.deepEqual(await A.leer('menus', 'x'), { de: 'cambiado' });
});

test('servidor portátil: página, límites y rutas raras', async () => {
  process.env.DATOS_DIR = ':memoria:';
  const s = crearServidor();
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  const u = `http://127.0.0.1:${s.address().port}`;
  try {
    assert.equal(await (await fetch(u + '/salud')).text(), 'ok');
    assert.match(await (await fetch(u + '/')).text(), /Abre tu cocina/);
    assert.match((await fetch(u + '/app.js?v=1')).headers.get('cache-control'), /immutable/);
    assert.equal((await fetch(u + '/%E0%A4%A')).status, 400);
    assert.equal((await fetch(u + '/..%2fserver%2fhttp.mjs')).status, 403);
    assert.equal((await fetch(u + '/api/registro', { method: 'POST', body: 'x'.repeat(300000) })).status, 413);
    assert.equal((await fetch(u + '/api/cocinas')).status, 401);
  } finally {
    s.close();
    s.closeAllConnections();
  }
});
