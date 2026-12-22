// Límites de la cuenta gratis: se cambian desde el panel, quien ya tenía más lo conserva y hay excepciones por cuenta.
process.env.DATOS_DIR = ':memoria:';
process.env.ADMIN_CORREOS = 'jefe@ejemplo.com';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { manejar } from '../server/http.mjs';
import { abrirCuenta, ultimoCodigo } from './ayuda/cuenta.mjs';
import { PRESETS } from '../public/lib/ejemplos.js';

const llamar = async (ruta, cuerpo, { token, admin } = {}) => {
  const headers = { 'content-type': 'application/json', ...(token ? { 'x-sesion': token } : {}), ...(admin ? { 'x-admin': admin } : {}) };
  const r = await manejar(new Request('http://local' + ruta, { method: cuerpo ? 'POST' : 'GET', headers, body: cuerpo ? JSON.stringify(cuerpo) : undefined }), { ip: `ip-${Math.random()}`, plantilla: async () => '<title>Menú</title>' });
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
};
/** Una cocina con `n` productos. */
const registro = (nombre, n) => {
  const r = structuredClone(PRESETS.pozole);
  r.negocio.nombre = nombre;
  r.pedido.contacto = '9990000000';
  r.productos = Array.from({ length: n }, (_, i) => ({ ...structuredClone(PRESETS.pozole.productos[0]), id: `p${i}`, nombre: `Producto ${i + 1}` }));
  return r;
};
let admin;
const entrarAdmin = async () => {
  if (admin) return admin;
  await llamar('/api/admin/codigo', { correo: 'jefe@ejemplo.com' });
  return (admin = (await llamar('/api/admin/entrar', { correo: 'jefe@ejemplo.com', codigo: ultimoCodigo('jefe@ejemplo.com') })).token);
};
const limites = async (cocinas, productos) => assert.equal((await llamar('/api/admin/limites', { cocinas, productos, motivo: 'prueba' }, { admin: await entrarAdmin() })).status, 200);
const cuentaDe = async (wa) => (await llamar(`/api/admin/buscar?q=${wa}`, null, { admin: await entrarAdmin() })).lista[0].cuenta;

test('por defecto: 2 cocinas y 10 productos; la app y la cuenta lo saben', async () => {
  const { token } = await abrirCuenta((r, c) => llamar(r, c), { whatsapp: '9990001001' });
  assert.deepEqual((await llamar('/api/agente')).limites, { cocinas: 2, productos: 10 });
  const cuenta = await llamar('/api/cuenta', null, { token });
  assert.deepEqual([cuenta.limites.cocinas, cuenta.limites.productos, cuenta.limites.excepcion], [2, 10, false]);

  assert.equal((await llamar('/api/cocina', { id: randomUUID(), registro: registro('Diez', 10) }, { token })).status, 200);
  const r = await llamar('/api/cocina', { id: randomUUID(), registro: registro('Once', 11) }, { token });
  assert.deepEqual([r.status, r.limiteProductos], [409, 10]);
  assert.match(r.error, /quita 1/);
});

test('al bajar el límite, quien ya tenía más los conserva: edita y quita, pero no agrega', async () => {
  await limites(2, 30);
  const { token } = await abrirCuenta((r, c) => llamar(r, c), { whatsapp: '9990001002' });
  const id = randomUUID();
  assert.equal((await llamar('/api/cocina', { id, registro: registro('Grande', 12) }, { token })).status, 200);
  await limites(2, 10);

  const otroNombre = registro('Grande', 12);
  otroNombre.negocio.lema = 'Ahora con lema';
  assert.equal((await llamar('/api/cocina', { id, registro: otroNombre, version: 1 }, { token })).status, 200, 'se queda con 12 y edita');
  const trece = await llamar('/api/cocina', { id, registro: registro('Grande', 13), version: 2 }, { token });
  assert.deepEqual([trece.status, trece.limiteProductos], [409, 10]);
  assert.match(trece.error, /ya tenías 12/);
  assert.equal((await llamar('/api/cocina', { id, registro: registro('Grande', 11), version: 2 }, { token })).status, 200, 'puede quitar');
  assert.equal((await llamar('/api/cocina', { id, registro: registro('Grande', 12), version: 3 }, { token })).status, 409, 'lo que quitó ya no regresa');

  const n = await llamar('/api/admin/numeros', null, { admin: await entrarAdmin() });
  assert.ok(n.productos.masDelLimite >= 1);
});

test('límite de cocinas desde el panel y excepción por cuenta (con fecha de vencimiento)', async () => {
  await limites(1, 10);
  const { token } = await abrirCuenta((r, c) => llamar(r, c), { whatsapp: '9990001003' });
  assert.equal((await llamar('/api/cocina', { id: randomUUID(), registro: registro('Una', 3) }, { token })).status, 200);
  const segunda = { id: randomUUID(), registro: registro('Dos', 15) };
  assert.equal((await llamar('/api/cocina', segunda, { token })).lleno, undefined, 'primero choca con los productos');
  assert.equal((await llamar('/api/cocina', { ...segunda, registro: registro('Dos', 3) }, { token })).lleno, true);
  assert.equal((await llamar('/api/cocinas', null, { token })).max, 1);

  const cuenta = await cuentaDe('9990001003');
  const a = await entrarAdmin();
  assert.equal((await llamar('/api/admin/excepcion', { cuenta, cocinas: 99 }, { admin: a })).status, 400, 'no pasa del tope');
  assert.equal((await llamar('/api/admin/excepcion', { cuenta, cocinas: 3, productos: 20, nota: 'pagó diciembre' }, { admin: a })).status, 200);
  assert.equal((await llamar('/api/cocina', segunda, { token })).status, 200, 'con su excepción caben 2 cocinas y 15 productos');
  const v = await llamar(`/api/admin/cuenta?id=${cuenta}`, null, { admin: a });
  assert.deepEqual([v.limites.cocinas, v.limites.productos, v.excepcionVigente, v.plan], [3, 20, true, 'con excepción']);

  // Vencida: vuelve a lo general (conserva lo que ya tiene).
  assert.equal((await llamar('/api/admin/excepcion', { cuenta, cocinas: 3, productos: 20, hasta: '2020-01-01', nota: 'venció' }, { admin: a })).status, 200);
  const vencida = await llamar(`/api/admin/cuenta?id=${cuenta}`, null, { admin: a });
  assert.deepEqual([vencida.limites.cocinas, vencida.excepcionVigente], [1, false]);
  assert.equal((await llamar('/api/cocina', { id: randomUUID(), registro: registro('Tres', 2) }, { token })).lleno, true);

  assert.equal((await llamar('/api/admin/excepcion', { cuenta, nota: '' }, { admin: a })).status, 200, 'sin números se quita');
  assert.equal((await llamar(`/api/admin/cuenta?id=${cuenta}`, null, { admin: a })).excepcion, null);

  const b = await llamar('/api/admin/bitacora?q=excepción', null, { admin: a });
  assert.ok(b.lista.some((x) => x.que === 'puso una excepción de límites' && x.motivo === 'pagó diciembre'));
  assert.equal((await llamar('/api/admin/limites', { cocinas: 0, productos: 10 }, { admin: a })).status, 400);
  await limites(2, 10);
});

test('modo SOLO_LECTURA: se puede ver, pero nada se guarda', async () => {
  process.env.SOLO_LECTURA = '1';
  try {
    const escribir = await manejar(new Request('http://x/api/codigo', { method: 'POST', body: JSON.stringify({ correo: 'a@b.mx' }) }), { ip: 'sl' });
    assert.equal(escribir.status, 503);
    assert.match((await escribir.json()).error, /cambiando de casa/);
    assert.equal(escribir.headers.get('retry-after'), '300');
    const ver = await manejar(new Request('http://x/api/agente'), { ip: 'sl' });
    assert.notEqual(ver.status, 503);
  } finally {
    delete process.env.SOLO_LECTURA;
  }
});
