// Conteos de uso para el panel: IA (y por qué no se usó), correos contra el límite de Resend, llamadas de cada
// llave de asistente y espacio. Solo cantidades: nunca contactos ni lo que se escribió.
process.env.DATOS_DIR = ':memoria:';
process.env.ADMIN_CORREOS = 'jefe@ejemplo.com';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { manejar } from '../server/http.mjs';
import { listar } from '../server/almacen.mjs';
import { abrirCuenta, ultimoCodigo } from './ayuda/cuenta.mjs';
import { PRESETS } from '../public/lib/ejemplos.js';

const llamar = async (ruta, cuerpo, { token, admin, headers = {} } = {}) => {
  const h = { 'content-type': 'application/json', ...headers, ...(token ? { 'x-sesion': token } : {}), ...(admin ? { 'x-admin': admin } : {}) };
  const r = await manejar(new Request('http://local' + ruta, { method: cuerpo ? 'POST' : 'GET', headers: h, body: cuerpo ? JSON.stringify(cuerpo) : undefined }), { ip: `ip-${Math.random()}`, plantilla: async () => '<title>Menú</title>' });
  return { status: r.status, ...(await r.json().catch(() => ({}))) };
};
let admin;
const entrarAdmin = async () => {
  if (admin) return admin;
  await llamar('/api/admin/codigo', { correo: 'jefe@ejemplo.com' });
  return (admin = (await llamar('/api/admin/entrar', { correo: 'jefe@ejemplo.com', codigo: ultimoCodigo('jefe@ejemplo.com') })).token);
};
const uso = async () => llamar('/api/admin/uso', null, { admin: await entrarAdmin() });

test('correos: se cuentan hoy y en el mes, contra el límite de Resend', async () => {
  const antes = (await uso()).correos;
  await abrirCuenta((r, c) => llamar(r, c), { whatsapp: '9990003001' });
  const despues = (await uso()).correos;
  assert.equal(despues.hoy, antes.hoy + 1, 'el código para entrar cuenta');
  assert.equal(despues.mes, antes.mes + 1);
  assert.deepEqual(despues.limite, { dia: 100, mes: 3000 });
  assert.ok(despues.porHora.reduce((a, b) => a + b, 0) >= 1);
});

test('IA: cuenta las llamadas bien y las que fallan, y por qué no se usó', async () => {
  const a = await entrarAdmin();
  const { token } = await abrirCuenta((r, c) => llamar(r, c), { whatsapp: '9990003002' });
  const fetchReal = globalThis.fetch;
  process.env.GEMINI_API_KEY = 'llave-de-prueba';
  try {
    // Gemini no contesta bien: es una falla.
    globalThis.fetch = async (url, op) => (String(url).includes('generativelanguage') ? new Response('{}', { status: 500 }) : fetchReal(url, op));
    const r = await llamar('/api/agente', { accion: 'entender', relato: 'Vendo tamales los domingos' }, { token });
    assert.equal(r.status, 502);
    // Ella prefirió llenarlo a mano.
    await llamar('/api/agente', { accion: 'entender', relato: 'Vendo tamales', ejemplo: true }, { token });
    // La IA está apagada desde el panel: la app manda «ejemplo».
    await llamar('/api/admin/salud/interruptores', { iaApagada: true }, { admin: a });
    await llamar('/api/agente', { accion: 'entender', relato: 'Vendo tamales', ejemplo: true }, { token });
    await llamar('/api/admin/salud/interruptores', { iaApagada: false }, { admin: a });
  } finally {
    globalThis.fetch = fetchReal;
    delete process.env.GEMINI_API_KEY;
  }
  const u = await uso();
  assert.deepEqual([u.ia.hoy.falla, u.ia.hoy.manual, u.ia.hoy.apagada], [1, 1, 1]);
  assert.equal(u.ia.porHora.reduce((s, n) => s + n, 0), 1, 'por hora solo cuentan las llamadas a Gemini');
  assert.equal(u.dias.length, 30);
  assert.equal(u.dias.at(-1).dia, u.hoy);
});

test('asistentes: cada llave cuenta sus llamadas por tipo; las llaves sin uso se ven', async () => {
  const a = await entrarAdmin();
  const { token } = await abrirCuenta((r, c) => llamar(r, c), { alias: 'Doña Uso', whatsapp: '9990003003' });
  const id = randomUUID();
  await llamar('/api/cocina', { id, registro: structuredClone(PRESETS.pozole) }, { token });
  const { llave } = await llamar('/api/permisos', { cocina: id, accion: 'crear', nombre: 'Muse' }, { token });
  await llamar('/api/permisos', { cocina: id, accion: 'crear', nombre: 'Dots' }, { token }); // otra que no se usa
  const auth = { headers: { authorization: `Bearer ${llave}` } };
  await llamar('/api/v1/menu', null, auth);
  await llamar('/api/v1/menu', null, auth);
  await llamar('/api/v1/pedidos', null, auth);
  assert.notEqual((await llamar('/api/v1/precio', { producto: 'no existe', precio: 10 }, auth)).status, 200);

  const { asistentes } = await llamar('/api/admin/salud/servicios', null, { admin: a });
  const deEsta = asistentes.filter((x) => x.cocina === id);
  assert.equal(deEsta.length, 2);
  assert.ok(deEsta.every((x) => x.llavesEnLaCocina === 2));
  const usada = deEsta.find((x) => x.uso.n);
  assert.deepEqual([usada.uso.n, usada.uso.falla, usada.uso.tipos], [4, 1, { verMenu: 2, verPedidos: 1, cambiarPrecio: 1 }]);
  assert.ok(usada.uso.ultimo);
  assert.equal(deEsta.find((x) => x !== usada).uso.n, 0, 'la otra llave no se ha usado');
  assert.equal((await uso()).asistentes.total >= 4, true);

  // Volver a crear la de Muse la reemplaza: la vieja deja de servir y no se juntan llaves.
  const otra = await llamar('/api/permisos', { cocina: id, accion: 'crear', nombre: 'muse' }, { token });
  assert.equal(otra.reemplazo, true);
  assert.deepEqual(otra.permisos.map((x) => x.nombre).sort(), ['Dots', 'muse']);
  assert.equal((await llamar('/api/v1/menu', null, auth)).status, 401);
  assert.equal((await llamar('/api/v1/menu', null, { headers: { authorization: `Bearer ${otra.llave}` } })).status, 200);
});

test('espacio: cuenta y mide cada almacén cuando se pide; los conteos no guardan contactos', async () => {
  const a = await entrarAdmin();
  assert.equal((await llamar('/api/admin/uso/espacio', null, { admin: a })).espacio, null, 'no se mide solo');
  const { espacio } = await llamar('/api/admin/uso/espacio', {}, { admin: a });
  const cuentas = espacio.almacenes.find((x) => x.nombre === 'prospectos');
  assert.ok(cuentas.cuantos >= 3 && cuentas.bytes > 0);
  assert.equal(espacio.fotosEnR2, false);
  assert.equal(espacio.capaR2.bytes, 10 * 1024 ** 3);
  assert.ok((await llamar('/api/admin/uso/espacio', null, { admin: a })).espacio.medido);

  const crudo = JSON.stringify(await listar('uso'));
  assert.ok(!/9990003|@ejemplo\.com|tamales/.test(crudo), 'ni WhatsApp, ni correo, ni lo que escribió');
});
