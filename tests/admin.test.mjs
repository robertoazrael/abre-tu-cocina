// Panel de administración: solo entran los correos de ADMIN_CORREOS; buscar, ver, borrar y la bitácora.
process.env.DATOS_DIR = ':memoria:';
process.env.ADMIN_CORREOS = 'jefe@ejemplo.com; Otra@Ejemplo.com';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { manejar } from '../server/http.mjs';
import { leer, listar } from '../server/almacen.mjs';
import { buzon } from '../server/correo.mjs';
import { abrirCuenta, ultimoCodigo } from './ayuda/cuenta.mjs';
import { PRESETS } from '../public/lib/ejemplos.js';

const llamar = async (ruta, cuerpo, { token, admin } = {}) => {
  const headers = { 'content-type': 'application/json', ...(token ? { 'x-sesion': token } : {}), ...(admin ? { 'x-admin': admin } : {}) };
  const r = await manejar(new Request('http://local' + ruta, { method: cuerpo ? 'POST' : 'GET', headers, body: cuerpo ? JSON.stringify(cuerpo) : undefined }), { ip: `ip-${Math.random()}`, plantilla: async () => '<title>Menú</title>' });
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
};
const registro = (nombre) => {
  const r = structuredClone(PRESETS.pozole);
  r.negocio.nombre = nombre;
  r.pedido.contacto = '9990000000';
  Object.assign(r.horario, { tipo: 'semanal', dias: ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'], abre: '00:00', cierra: '23:59', horas: '' });
  return r;
};

async function entrarAdmin(correo = 'jefe@ejemplo.com') {
  await llamar('/api/admin/codigo', { correo });
  return (await llamar('/api/admin/entrar', { correo, codigo: ultimoCodigo(correo) })).token;
}

test('solo los correos de ADMIN_CORREOS reciben código y entran', async () => {
  const antes = buzon.length;
  const r = await llamar('/api/admin/codigo', { correo: 'intruso@ejemplo.com' });
  assert.equal(r.status, 200, 'contesta igual: no revela qué correos son de administración');
  assert.equal(buzon.length, antes, 'pero no manda nada');
  assert.equal((await llamar('/api/admin/entrar', { correo: 'intruso@ejemplo.com', codigo: '123456' })).status, 400);

  // Una cocinera con cuenta no entra al panel con su sesión.
  const { token } = await abrirCuenta((ruta, c) => llamar(ruta, c), { whatsapp: '9990000701' });
  assert.equal((await llamar('/api/admin/numeros', null, { token })).status, 401);
  assert.equal((await llamar('/api/admin/numeros', null, { admin: token })).status, 401);

  const admin = await entrarAdmin('otra@ejemplo.com');
  assert.ok(admin);
  const yo = await llamar('/api/admin/yo', null, { admin });
  assert.equal(yo.correo, 'otra@ejemplo.com');

  // Si lo quitan de ADMIN_CORREOS, su sesión deja de valer.
  const previo = process.env.ADMIN_CORREOS;
  process.env.ADMIN_CORREOS = 'jefe@ejemplo.com';
  assert.equal((await llamar('/api/admin/yo', null, { admin })).status, 401);
  process.env.ADMIN_CORREOS = previo;
  await llamar('/api/admin/salir', {}, { admin });
  assert.equal((await llamar('/api/admin/yo', null, { admin })).status, 401, 'salir cierra la sesión');
});

test('buscar, ver una cuenta con sus cifras y borrarla con todo lo suyo', async () => {
  const admin = await entrarAdmin();
  const correo = 'lupita@ejemplo.com';
  const { token } = await abrirCuenta((ruta, c) => llamar(ruta, c), { alias: 'Lupita', whatsapp: '9990000801', correo });
  const otra = await abrirCuenta((ruta, c) => llamar(ruta, c), { alias: 'Vecina', whatsapp: '9990000802' });

  const id = randomUUID();
  assert.equal((await llamar('/api/cocina', { id, registro: registro('Tamales Lupita') }, { token })).status, 200);
  const { slug } = await llamar('/api/publicar', { cocina: id }, { token });
  await llamar('/api/permisos', { cocina: id, accion: 'crear', nombre: 'Muse' }, { token });
  const producto = (await leer('menus', slug)).menu.productos[0];
  const { dias } = await llamar(`/m/${slug}/estado`);
  for (const [nombre, tel] of [['Ana', '9991110001'], ['Beto', '9991110002'], ['Ana', '9991110001']]) {
    const p = await llamar(`/m/${slug}/pedido`, { id: randomUUID(), nombre, tel, dia: dias[0].dia, hora: dias[0].horas.at(-1), items: [{ id: producto.id, cant: 1, opcion: producto.opciones?.[0]?.nombre }] });
    assert.equal(p.status, 200, p.error);
  }

  for (const q of [correo, '999 000 0801', 'lupi', slug]) {
    const r = await llamar(`/api/admin/buscar?q=${encodeURIComponent(q)}`, null, { admin });
    assert.deepEqual(r.lista.map((x) => x.alias), ['Lupita'], q);
  }
  assert.equal((await llamar('/api/admin/buscar?q=ab', null, { admin })).status, 400);

  const { lista } = await llamar(`/api/admin/buscar?q=${correo}`, null, { admin });
  const cuenta = lista[0].cuenta;
  const v = await llamar(`/api/admin/cuenta?id=${cuenta}`, null, { admin });
  assert.equal(v.cocinas.length, 1);
  assert.deepEqual([v.cocinas[0].pedidos, v.cocinas[0].clientes, v.cocinas[0].activos, v.cocinas[0].asistentes], [3, 2, 3, 1]);
  assert.deepEqual([v.plan, v.debe, v.totales.pedidos], ['gratis', 0, 3]);

  const n = await llamar('/api/admin/numeros', null, { admin });
  assert.ok(n.cuentas >= 2 && n.cocinas >= 1 && n.pedidos >= 3 && n.menusPublicados >= 1);
  assert.ok(n.altasPorSemana.length >= 1);

  assert.equal((await llamar('/api/admin/borrar-cuenta', { cuenta, motivo: 'pidió borrado por correo' }, { admin })).status, 200);

  assert.equal(await leer('prospectos', cuenta), null);
  for (const [almacen, clave] of [['cocinas', id], ['menus', slug], ['puestos', id], ['permisos', `cocina-${id}`]]) assert.equal(await leer(almacen, clave), null, almacen);
  assert.ok(!(await listar('sesiones')).some((x) => x.valor?.clave === cuenta), 'sin sesiones abiertas');
  assert.equal((await llamar('/api/cocinas', null, { token })).status, 401, 'su celular ya no entra');
  assert.ok((await llamar('/api/cuenta', null, { token: otra.token })).ok, 'las demás cuentas siguen');

  // Puede volver a registrarse con el mismo correo y WhatsApp: ya no están apartados.
  assert.ok((await abrirCuenta((ruta, c) => llamar(ruta, c), { alias: 'Lupita otra vez', whatsapp: '9990000801', correo })).token);

  // La bitácora no guarda su correo ni su WhatsApp, pero se puede comprobar el borrado con ellos.
  const crudo = JSON.stringify(await leer('admin', 'bitacora'));
  assert.ok(!crudo.includes(correo) && !crudo.includes('9990000801'));
  for (const q of [correo, '9990000801']) {
    const b = await llamar(`/api/admin/bitacora?q=${encodeURIComponent(q)}`, null, { admin });
    assert.equal(b.lista.filter((x) => x.que === 'borró una cuenta').length, 1, q);
    assert.deepEqual(b.lista[0].cifras.pedidos, 3);
  }
});

test('borrar solo una cocina desde el panel', async () => {
  const admin = await entrarAdmin();
  const { token } = await abrirCuenta((ruta, c) => llamar(ruta, c), { alias: 'Doña Mary', whatsapp: '9990000901' });
  const [a, b] = [randomUUID(), randomUUID()];
  await llamar('/api/cocina', { id: a, registro: registro('Pozole Mary') }, { token });
  await llamar('/api/cocina', { id: b, registro: registro('Tacos Mary') }, { token });
  const { lista } = await llamar('/api/admin/buscar?q=Mary', null, { admin });
  const cuenta = lista[0].cuenta;
  assert.equal((await llamar('/api/admin/borrar-cocina', { cuenta, cocina: randomUUID() }, { admin })).status, 404);
  assert.equal((await llamar('/api/admin/borrar-cocina', { cuenta, cocina: a, motivo: 'prueba' }, { admin })).status, 200);
  const v = await llamar(`/api/admin/cuenta?id=${cuenta}`, null, { admin });
  assert.deepEqual(v.cocinas.map((c) => c.nombre), ['Tacos Mary']);
  assert.equal(await leer('cocinas', a), null);
  assert.ok(await leer('cocinas', b));
});
