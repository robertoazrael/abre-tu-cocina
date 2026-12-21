// Fotos, destacados, color propio y la conexión para asistentes.
process.env.DATOS_DIR = ':memoria:';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { manejar } from '../server/http.mjs';
import { firmar } from '../server/fotos.mjs';
import { legible, coloresDe } from '../public/lib/color.js';
import { abrirCuenta } from './ayuda/cuenta.mjs';

const llamar = async (ruta, cuerpo, headers = {}) => {
  const r = await manejar(new Request('http://local' + ruta, { method: cuerpo ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...headers }, body: cuerpo ? JSON.stringify(cuerpo) : undefined }), { ip: `ip-${Math.random()}`, plantilla: async () => '<title>Menú</title><!--DATOS-->' });
  const crudo = Buffer.from(await r.arrayBuffer());
  let d = crudo;
  try { d = JSON.parse(crudo); } catch {}
  return { status: r.status, d, tipo: r.headers.get('content-type') };
};
const post = async (ruta, c) => { const r = await llamar(ruta, c); return { status: r.status, ...r.d }; };
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 7)]).toString('base64');
const id = randomUUID();
let yo, otra, slug, version, llave, permiso;
const registro = (extra = {}, raiz = {}) => ({ negocio: { nombre: 'Carnes Beto', ...raiz }, horario: { tipo: 'semanal', dias: ['sábado'], horas: '10 a 2' }, pedido: { canal: 'whatsapp', contacto: '9990000061', pagos: ['efectivo', 'transferencia'], transferencia: { clabe: '032180000118359719', titular: 'Beto' } }, cartel: { color: '#ffee00' }, productos: [{ id: 'agua', nombre: 'Agua', precioManual: 20 }, { id: 'carne', nombre: 'Paquete de carne', precioManual: 100, ingredientes: [{ nombre: 'res', costo: 50 }], opciones: [], ...extra }] });
const guardar = async (r) => { const g = await llamar('/api/cocina', { id, version, registro: r }, yo); version = g.d.version; return g; };
const menu = async () => (await llamar(`/m/${slug}/menu.json`)).d;
const bot = (ruta, cuerpo) => llamar(`/api/v1${ruta}`, cuerpo, { authorization: `Bearer ${llave}` });
const orden = () => `orden-${randomUUID()}`;

test('la foto: la sube su dueña, sale en el menú y se borra al quitarla', async () => {
  yo = { 'x-sesion': (await abrirCuenta(post, { alias: 'Beto', whatsapp: '9990000061' })).token };
  otra = { 'x-sesion': (await abrirCuenta(post, { alias: 'Otra', whatsapp: '9990000062' })).token };
  await guardar(registro());
  slug = (await llamar('/api/publicar', { cocina: id }, yo)).d.slug;
  assert.equal((await llamar('/api/foto', { cocina: id, imagen: JPG })).status, 401);
  assert.equal((await llamar('/api/foto', { cocina: id, imagen: JPG }, otra)).status, 404);
  assert.equal((await llamar('/api/foto', { cocina: id, imagen: Buffer.from('<svg onload=alert(1)>').toString('base64') }, yo)).status, 400);
  const { foto } = (await llamar('/api/foto', { cocina: id, imagen: JPG }, yo)).d;
  await guardar(registro({ foto, destacado: 'oferta', precioAntes: 130 }));
  const m = await menu();
  assert.deepEqual([m.productos[0].nombre, m.productos[0].foto, m.productos[0].destacado, m.productos[0].precioAntes], ['Paquete de carne', foto, 'oferta', 130], 'lo destacado va primero');
  assert.match(String((await llamar(`/m/${slug}`)).d), new RegExp(`og:image" content="http://local/api/foto/${foto}.jpg`));
  const f = await llamar(`/api/foto/${foto}.jpg`);
  assert.deepEqual([f.status, f.tipo, f.d.toString('base64')], [200, 'image/jpeg', JPG]);
  await guardar(registro({ precioAntes: 90, destacado: 'oferta' }));
  assert.equal((await menu()).productos[0].precioAntes, undefined, 'una oferta que no baja no se anuncia');
  assert.equal((await llamar(`/api/foto/${foto}`)).status, 404, 'ya no se usa: se borró');
});

test('el color propio siempre se puede leer', async () => {
  const m = await menu();
  assert.notEqual(m.color, '#ffee00');
  assert.equal(legible(m.color), m.color);
  assert.equal(legible('rojo'), '');
  const px = (n, ...c) => Array(n).fill([...c, 255]).flat();
  assert.deepEqual(coloresDe([...px(90, 255, 255, 255), ...px(20, 200, 30, 40), ...px(5, 20, 60, 180)]), ['#c81e28', '#143cb4']);
});

test('el asistente entra solo con su llave y no ve datos privados', async () => {
  assert.equal((await llamar('/api/permisos', { cocina: id, accion: 'crear' }, otra)).status, 404);
  const p = (await llamar('/api/permisos', { cocina: id, accion: 'crear', nombre: 'Muse' }, yo)).d;
  ({ llave } = p);
  permiso = p.permisos[0];
  assert.equal(permiso.huella, undefined);
  assert.equal((await llamar('/api/v1/menu')).status, 401);
  const m = await bot('/menu');
  assert.equal(m.status, 200);
  assert.doesNotMatch(JSON.stringify(m.d), /032180|ingredientes|res/);
  const spec = (await llamar('/api/v1/openapi.json')).d;
  for (const [ruta, x] of Object.entries(spec.paths)) if (x.post) assert.notEqual((await bot(ruta, { idempotency: orden() })).status, 404, ruta);
});

test('el asistente anota un pedido una sola vez', async () => {
  const c = { idempotency: orden(), cliente: 'Nora', telefono: '9990000077', productos: [{ producto: 'carne', cantidad: 2 }], dia: '2027-01-09', hora: '10:00' };
  const r = await bot('/pedidos', c);
  assert.deepEqual([r.status, r.d.pedido.total, r.d.pedido.estado], [200, 200, 'confirmado']);
  assert.equal((await bot('/pedidos', c)).d.duplicado, true);
  const l = (await bot('/pedidos')).d;
  assert.deepEqual([l.pedidos.length, l.porPreparar], [1, { 'Paquete de carne': 2 }]);
  assert.deepEqual([l.porAceptar, l.pedidoTotal], [{}, { 'Paquete de carne': 2 }]);
  assert.doesNotMatch(JSON.stringify(l), /9990000077/);
  assert.equal((await bot('/pedidos/estado', { idempotency: orden(), folio: 1, estado: 'listo' })).d.pedido.estado, 'listo');
  assert.equal((await bot('/pedidos/estado', { idempotency: orden(), folio: 1, estado: 'cancelado' })).status, 400);
  assert.match((await bot('/pedidos', { idempotency: orden(), cliente: 'X', productos: [{ producto: 'pizza', cantidad: 1 }] })).d.error, /Paquete de carne, Agua/);
});

test('el asistente cambia el precio y el menú se entera', async () => {
  const c = { idempotency: orden(), producto: 'Paquete de carne', cambio: 5 };
  assert.deepEqual((await bot('/precio', c)).d, { ok: true, producto: 'Paquete de carne', antes: 100, precio: 105, menuPublicado: true });
  await bot('/precio', c);
  assert.equal((await menu()).productos.find((p) => p.id === 'carne').precio, 105, 'repetir no sube dos veces');
  assert.equal((await bot('/precio', { idempotency: orden(), producto: 'carne', precio: 1050 })).status, 409, 'se confundió al oír: pregunta');
  assert.equal((await bot('/precio', { idempotency: orden(), producto: 'carne', precio: 200, confirmar: true })).status, 200);
  assert.equal((await bot('/destacar', { idempotency: orden(), producto: 'agua', destacado: 'dia' })).status, 200);
  assert.equal((await menu()).productos.find((p) => p.id === 'agua').destacado, 'dia');
  await bot('/existencias', { idempotency: orden(), producto: 'agua', quedan: 0 });
  assert.equal((await llamar(`/m/${slug}/estado`)).d.quedan.Agua, 0);
  assert.equal((await bot('/menu')).d.quedan.Agua, 0, 'el asistente ve cuántos quedan al leer el menú');
  assert.equal((await bot('/pedidos')).d.quedan.Agua, 0);
});

test('al quitar el permiso, la llave deja de servir', async () => {
  assert.deepEqual((await llamar('/api/permisos', { cocina: id, accion: 'quitar', id: permiso.id }, yo)).d.permisos, []);
  assert.equal((await bot('/menu')).status, 401);
});

test('la firma para Cloudflare R2 es la de AWS v4', () => {
  // Mismo resultado que `curl --aws-sigv4 aws:amz:auto:s3` para una solicitud igual; aquí se fija para que no cambie.
  const c = { punto: 'https://cuenta.r2.cloudflarestorage.com', llave: 'LLAVE', secreto: 'SECRETO', espacio: 'fotos' };
  const { headers, url } = firmar(c, 'PUT', 'a.jpg', 'hola', new Date('2026-12-16T12:00:00Z'));
  assert.equal(url.href, 'https://cuenta.r2.cloudflarestorage.com/fotos/a.jpg');
  assert.match(headers.authorization, /SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=67d9b42f9262daefe5382134b37fb617ac0f80ecb6c78842054ad78635fbd965$/);
});
