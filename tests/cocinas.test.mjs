// Máximo de cocinas por cuenta y borrar una con todo lo suyo.
process.env.DATOS_DIR = ':memoria:';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { manejar } from '../server/http.mjs';
import { leer, listar } from '../server/almacen.mjs';
import { abrirCuenta } from './ayuda/cuenta.mjs';
import { PRESETS } from '../public/lib/ejemplos.js';

const llamar = async (ruta, cuerpo, token) => {
  const r = await manejar(new Request('http://local' + ruta, { method: cuerpo ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(token ? { 'x-sesion': token } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined }), { ip: `ip-${Math.random()}`, plantilla: async () => '<title>Menú</title>' });
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
};
const registro = (nombre) => {
  const r = structuredClone(PRESETS.pozole);
  r.negocio.nombre = nombre;
  r.pedido.contacto = '9990000000';
  Object.assign(r.horario, { tipo: 'semanal', dias: ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'], abre: '00:00', cierra: '23:59', horas: '' });
  return r;
};
const FOTO = '/9j/' + 'A'.repeat(40);

test('dos cocinas por cuenta; al borrar una cabe otra y no queda nada suyo', async () => {
  const { token } = await abrirCuenta((r, c) => llamar(r, c), { whatsapp: '9990000501' });
  const ajena = (await abrirCuenta((r, c) => llamar(r, c), { whatsapp: '9990000502' })).token;
  const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()];
  const guardar = (id, nombre, version = 0) => llamar('/api/cocina', { id, registro: registro(nombre), version }, token);
  assert.equal((await guardar(a, 'Uno')).status, 200);
  assert.equal((await guardar(b, 'Dos')).status, 200);
  const r = await guardar(c, 'Tres');
  assert.deepEqual([r.status, r.lleno], [409, true]);
  assert.equal((await guardar(a, 'Uno bis', 1)).status, 200, 'las que tiene se siguen editando');

  const { foto } = await llamar('/api/foto', { cocina: a, imagen: FOTO }, token);
  const conFoto = registro('Uno bis');
  conFoto.negocio.logo = foto;
  assert.equal((await llamar('/api/cocina', { id: a, registro: conFoto, version: 2 }, token)).status, 200);
  const { slug } = await llamar('/api/publicar', { cocina: a }, token);
  const { llave } = await llamar('/api/permisos', { cocina: a, accion: 'crear', nombre: 'Muse' }, token);
  assert.ok(slug && llave && (await leer('fotos', foto)));
  const producto = (await leer('menus', slug)).menu.productos[0];
  const { dias } = await llamar(`/m/${slug}/estado`);
  const pedido = await llamar(`/m/${slug}/pedido`, { id: randomUUID(), nombre: 'Ana', tel: '9991112233', dia: dias[0].dia, hora: dias[0].horas.at(-1), items: [{ id: producto.id, cant: 1, opcion: producto.opciones?.[0]?.nombre }] });
  assert.equal(pedido.status, 200, pedido.error);

  assert.equal((await llamar('/api/cocina/borrar', { id: a }, ajena)).status, 404, 'nadie borra la de otra');
  assert.equal((await llamar('/api/cocina/borrar', { id: a })).status, 401);
  const aviso = await llamar('/api/cocina/borrar', { id: a }, token);
  assert.deepEqual([aviso.status, aviso.activos], [409, 1], 'primero avisa que hay pedidos');
  assert.ok(await leer('cocinas', a));
  assert.equal((await llamar('/api/cocina/borrar', { id: a, conPedidos: true }, token)).status, 200);

  for (const [n, k] of [['cocinas', a], ['menus', slug], ['puestos', a], ['fotos', foto], ['permisos', `cocina-${a}`]]) assert.equal(await leer(n, k), null, n);
  assert.deepEqual(await listar('permisos'), [], 'la llave del asistente deja de servir');
  assert.equal((await llamar(`/m/${slug}`)).status, 404);
  const lista = await llamar('/api/cocinas', null, token);
  assert.deepEqual([lista.max, lista.cocinas.map((x) => x.id)], [2, [b]]);

  const tarde = await guardar(a, 'Uno otra vez', 3);
  assert.deepEqual([tarde.status, tarde.borrada], [410, true], 'otro celular no la revive');
  assert.equal((await guardar(c, 'Tres')).status, 200);
});
