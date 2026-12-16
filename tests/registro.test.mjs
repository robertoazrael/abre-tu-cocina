// Registro ligero, cupo de cocinas y menús con enlace corto (almacén en memoria).
process.env.DATOS_DIR = ':memoria:';
process.env.LIMITE_COCINAS = '2';
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizarWhatsApp } from '../server/prospectos.mjs';
import { manejar } from '../server/http.mjs';
import { PRESETS } from '../public/lib/ejemplos.js';
import { normalizarRegistro, menuPublico, sanitizarMenu, FORMATO_MENU } from '../public/lib/esquema.js';

const llamar = (ruta, metodo = 'GET', cuerpo, encabezados = {}) =>
  manejar(new Request('http://local' + ruta, { method: metodo, headers: { 'content-type': 'application/json', ...encabezados }, body: cuerpo ? JSON.stringify(cuerpo) : undefined }), {
    ip: `ip-${Math.random()}`,
    plantilla: async () => '<html><head><title>Menú</title><!--DATOS--></head></html>',
  });

const menuPozole = () => menuPublico(normalizarRegistro(PRESETS.pozole).registro).menu;

test('normaliza WhatsApp de México', () => {
  assert.equal(normalizarWhatsApp('999 000 0000'), '529990000000');
  assert.equal(normalizarWhatsApp('+52 1 999 000 0000'), '529990000000');
  assert.equal(normalizarWhatsApp('123'), '');
});

test('registro: pide alias, contacto y aceptar el aviso', async () => {
  let r = await llamar('/api/registro', 'POST', { alias: 'Doña Prueba', whatsapp: '999 000 0001' });
  assert.equal(r.status, 400);
  r = await llamar('/api/registro', 'POST', { alias: 'Doña Prueba', acepta: true });
  assert.match((await r.json()).error, /WhatsApp o tu correo/);
  r = await llamar('/api/registro', 'POST', { alias: 'Doña Prueba', correo: 'no-es-correo', acepta: true });
  assert.equal(r.status, 400);
  r = await llamar('/api/registro', 'POST', { alias: 'Doña Prueba', correo: 'prueba@ejemplo.com', acepta: true });
  const d = await r.json();
  assert.equal(r.status, 200);
  assert.ok(d.token);
  assert.equal(d.quedan, 2);
});

test('la IA exige sesión; el ejemplo fijo no', async () => {
  const antes = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'llave-falsa';
  try {
    let r = await llamar('/api/agente', 'POST', { accion: 'entender', relato: 'Vendo pozole los domingos' });
    assert.equal(r.status, 401);
    assert.equal((await r.json()).registro, true);
    r = await llamar('/api/agente', 'POST', { accion: 'entender', relato: 'Vendo pozole a 90 el litro', ejemplo: true });
    assert.equal(r.status, 200);
  } finally {
    if (antes === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = antes;
  }
});

test('cupo: sin cocinas nuevas responde 403 antes de llamar a la IA', async () => {
  const { contarCocina } = await import('../server/prospectos.mjs');
  const { leer } = await import('../server/almacen.mjs');
  const d = await (await llamar('/api/registro', 'POST', { alias: 'Tacos Prueba', whatsapp: '999 000 0002', acepta: true })).json();
  const { clave } = await leer('sesiones', d.token);
  await contarCocina(clave);
  await contarCocina(clave);
  const antes = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'llave-falsa';
  try {
    const r = await llamar('/api/agente', 'POST', { accion: 'entender', relato: 'Vendo tacos los sábados' }, { 'x-sesion': d.token });
    assert.equal(r.status, 403);
    assert.equal((await r.json()).cupo, true);
    // Volver a registrar el mismo número no regala cupo ni deja entrar a la cuenta.
    const otra = await llamar('/api/registro', 'POST', { alias: 'Otro alias', whatsapp: '9990000002', acepta: true });
    assert.equal(otra.status, 409);
    assert.equal((await otra.json()).token, undefined);
  } finally {
    if (antes === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = antes;
  }
});

const registroPozole = (cambios = {}) => {
  const { registro } = normalizarRegistro(PRESETS.pozole);
  registro.pedido.contacto = '999 000 0000';
  return { ...registro, ...cambios };
};
const cuentaNueva = async (n, alias = 'Cocina de prueba') => (await llamar('/api/registro', 'POST', { alias, whatsapp: `999 000 ${n}`, acepta: true })).json();
const nuevoId = () => crypto.randomUUID();
const post = async (ruta, cuerpo, enc) => {
  const r = await llamar(ruta, 'POST', cuerpo, enc);
  return { status: r.status, ...(await r.json()) };
};
const verMenu = async (slug) => (await llamar(`/m/${slug}/menu.json`)).json();

async function cocinaPublicada(cuenta, registro = registroPozole()) {
  const id = nuevoId();
  const g = await post('/api/cocina', { id, registro }, { 'x-sesion': cuenta.token });
  assert.equal(g.status, 200, g.error);
  const p = await post('/api/publicar', { cocina: id }, { 'x-sesion': cuenta.token });
  assert.equal(p.status, 200, p.error);
  return { id, slug: p.slug, version: g.version };
}

test('publicar: enlace corto, menú sin datos privados y solo la dueña lo cambia', async () => {
  const a = await cuentaNueva('0003');
  const b = await cuentaNueva('0004');
  assert.equal((await post('/api/publicar', { cocina: nuevoId() })).status, 401);

  const privado = registroPozole();
  privado.pedido.pagos = ['transferencia'];
  privado.pedido.transferencia = { clabe: '032180000118359719', banco: 'Banco Prueba', titular: 'Titular Secreta' };
  const ca = await cocinaPublicada(a, privado);
  const json = await verMenu(ca.slug);
  assert.equal(json.formato, FORMATO_MENU);
  const html = await (await llamar(`/m/${ca.slug}`)).text();
  assert.doesNotMatch(JSON.stringify(json) + html, /ingredientes|Carne de cerdo|margen|clabe|Titular Secreta|032180000118359719/);
  assert.match(html, /window\.__MENU__=/);
  assert.match(html, /<title>[^<]+ · Menú<\/title>/);
  assert.match(html, /og:description" content="[^"]*\$\d+/);

  // Otra cocina con el mismo nombre recibe otro enlace.
  const cb = await cocinaPublicada(b);
  assert.notEqual(cb.slug, ca.slug);
  // B no puede leer, guardar ni publicar la cocina de A, ni pedir su enlace.
  assert.equal((await post('/api/cocina', { id: ca.id, registro: registroPozole(), version: 1 }, { 'x-sesion': b.token })).status, 403);
  assert.equal((await post('/api/publicar', { cocina: ca.id }, { 'x-sesion': b.token })).status, 404);
  const robo = await post('/api/cocina', { id: nuevoId(), registro: registroPozole(), slug: ca.slug }, { 'x-sesion': b.token });
  assert.equal(robo.slug, null);
  assert.equal((await llamar('/m/no-existe')).status, 404);
});

test('seguridad: saber el WhatsApp de una cocina no deja entrar a su cuenta', async () => {
  const duena = await cuentaNueva('0010');
  const c = await cocinaPublicada(duena);
  const extrano = await llamar('/api/registro', 'POST', { alias: 'Extraño', whatsapp: '9990000010', acepta: true });
  assert.equal(extrano.status, 409);
  assert.doesNotMatch(await extrano.text(), /token|llave":/);
  assert.equal((await verMenu(c.slug)).contacto, '999 000 0000');
});

test('llave: abre la cuenta en otro celular; la vieja deja de servir y se pueden cerrar los demás', async () => {
  const a = await cuentaNueva('0011');
  assert.match(a.llave, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  const c = await cocinaPublicada(a);
  const otro = await post('/api/entrar', { llave: ` ${a.llave.toLowerCase().replaceAll('-', ' ')} ` });
  assert.equal(otro.status, 200);
  const suyas = await (await llamar('/api/cocinas', 'GET', undefined, { 'x-sesion': otro.token })).json();
  assert.equal(suyas.cocinas[0].id, c.id);
  assert.ok(suyas.cocinas[0].registro.productos[0].ingredientes.length, 'ella sí ve sus costos');

  const nueva = await post('/api/cuenta/llave', {}, { 'x-sesion': a.token });
  assert.equal((await post('/api/entrar', { llave: a.llave })).status, 401);
  assert.equal((await post('/api/entrar', { llave: nueva.llave })).status, 200);

  await post('/api/cuenta/cerrar-otras', {}, { 'x-sesion': a.token });
  assert.equal((await llamar('/api/cuenta', 'GET', undefined, { 'x-sesion': otro.token })).status, 401);
  assert.equal((await llamar('/api/cuenta', 'GET', undefined, { 'x-sesion': a.token })).status, 200);
  await post('/api/cuenta/salir', {}, { 'x-sesion': a.token });
  assert.equal((await llamar('/api/cuenta', 'GET', undefined, { 'x-sesion': a.token })).status, 401);
});

test('la llave no se guarda en claro', async () => {
  const { listar, ALMACENES } = await import('../server/almacen.mjs');
  const a = await cuentaNueva('0012');
  const todo = JSON.stringify(await Promise.all(ALMACENES.map(listar)));
  assert.ok(!todo.includes(a.llave) && !todo.includes(a.llave.replaceAll('-', '')));
});

test('cambiar de número conserva la cuenta y actualiza el menú', async () => {
  const a = await cuentaNueva('0013');
  await cuentaNueva('0014');
  const reg = registroPozole();
  reg.pedido.contacto = '999 000 0013';
  const c = await cocinaPublicada(a, reg);
  assert.equal((await post('/api/cuenta', { alias: 'X', whatsapp: '9990000014' }, { 'x-sesion': a.token })).status, 409);
  const r = await post('/api/cuenta', { alias: 'X', whatsapp: '999 000 0015' }, { 'x-sesion': a.token });
  assert.equal(r.menusCambiados, 1);
  assert.equal((await verMenu(c.slug)).contacto, '9990000015');
  // El número que dejó queda libre para quien lo tenga ahora.
  assert.ok((await cuentaNueva('0013')).token);
});

test('cambiar un precio actualiza el menú publicado sin volver a compartir', async () => {
  const a = await cuentaNueva('0016');
  const c = await cocinaPublicada(a);
  const reg = registroPozole();
  reg.productos[0].precioManual = 199;
  const g = await post('/api/cocina', { id: c.id, registro: reg, version: c.version }, { 'x-sesion': a.token });
  assert.equal(g.status, 200);
  assert.equal((await verMenu(c.slug)).productos[0].precio, 199);
  // Cambiar el nombre no rompe el enlace que ya compartió.
  reg.negocio.nombre = 'Otro nombre';
  const g2 = await post('/api/cocina', { id: c.id, registro: reg, version: g.version }, { 'x-sesion': a.token });
  assert.equal(g2.slug, c.slug);
  assert.equal((await verMenu(c.slug)).nombre, 'Otro nombre');
});

test('sin WhatsApp no se publica, y borrarlo después no rompe el menú', async () => {
  const a = await cuentaNueva('0017');
  const reg = registroPozole();
  reg.pedido.contacto = '999 000';
  const id = nuevoId();
  await post('/api/cocina', { id, registro: reg }, { 'x-sesion': a.token });
  const p = await post('/api/publicar', { cocina: id }, { 'x-sesion': a.token });
  assert.equal(p.status, 400);
  assert.match(p.error, /10 dígitos/);

  const c = await cocinaPublicada(a);
  const g = await post('/api/cocina', { id: c.id, registro: reg, version: c.version }, { 'x-sesion': a.token });
  assert.equal(g.pendientes.length, 1);
  assert.equal((await verMenu(c.slug)).contacto, '999 000 0000');
});

test('dos celulares a la vez: el que llega tarde no borra al otro', async () => {
  const a = await cuentaNueva('0018');
  const c = await cocinaPublicada(a);
  const con = (precio) => {
    const x = registroPozole();
    x.productos[0].precioManual = precio;
    return { id: c.id, registro: x, version: c.version };
  };
  const rs = await Promise.all([post('/api/cocina', con(170), { 'x-sesion': a.token }), post('/api/cocina', con(180), { 'x-sesion': a.token })]);
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409]);
  const perdio = rs.find((r) => r.status === 409);
  assert.equal(perdio.conflicto, true);
  assert.equal((await verMenu(c.slug)).productos[0].precio, perdio.cocina.registro.productos[0].precioManual);
});

test('dos cocinas toman el mismo nombre al mismo tiempo: cada una con su enlace', async () => {
  const cuentas = await Promise.all(['0020', '0021', '0022'].map((n) => cuentaNueva(n)));
  const reg = registroPozole({ negocio: { nombre: 'Nombre Repetido', lema: '', zona: '' } });
  const slugs = (await Promise.all(cuentas.map((c) => cocinaPublicada(c, reg)))).map((c) => c.slug);
  assert.equal(new Set(slugs).size, 3);
});

test('cuenta vieja (identificada por su contacto): sigue abierta en su celular y crea su llave', async () => {
  const { guardar } = await import('../server/almacen.mjs');
  const { createHash } = await import('node:crypto');
  const clave = createHash('sha256').update('wa:529990000030').digest('hex').slice(0, 32);
  await guardar('prospectos', clave, { alias: 'Vieja', whatsapp: '529990000030', correo: '', cocinas: 1, menus: ['mi-fonda-vieja'], creado: '2026-12-11T00:00:00.000Z' });
  await guardar('sesiones', 'token-viejo', { clave, creado: '2026-12-11T00:00:00.000Z' });
  await guardar('menus', 'mi-fonda-vieja', { menu: menuPozole(), dueno: clave, creado: '2026-12-11T00:00:00.000Z' });
  assert.equal((await llamar('/api/registro', 'POST', { alias: 'Extraño', whatsapp: '9990000030', acepta: true })).status, 409);
  const enc = { 'x-sesion': 'token-viejo' };
  const id = nuevoId();
  const g = await post('/api/cocina', { id, registro: registroPozole(), slug: 'mi-fonda-vieja' }, enc);
  assert.equal(g.slug, 'mi-fonda-vieja'); // conserva el enlace que ya compartió
  const { llave } = await post('/api/cuenta/llave', {}, enc);
  assert.equal((await post('/api/entrar', { llave })).alias, 'Vieja');
});

test('soporte: solo con la clave del dueño, y cierra los celulares anteriores', async () => {
  const a = await cuentaNueva('0031');
  assert.equal((await post('/api/soporte/llave', { whatsapp: '9990000031' })).status, 404);
  process.env.CLAVE_ADMIN = 'clave-de-prueba';
  assert.equal((await post('/api/soporte/llave', { whatsapp: '9990000031' }, { 'x-clave-admin': 'otra' })).status, 404);
  const r = await post('/api/soporte/llave', { whatsapp: '9990000031' }, { 'x-clave-admin': 'clave-de-prueba' });
  delete process.env.CLAVE_ADMIN;
  assert.equal((await post('/api/entrar', { llave: r.llave })).status, 200);
  assert.equal((await llamar('/api/cuenta', 'GET', undefined, { 'x-sesion': a.token })).status, 401);
});

test('sanitizarMenu conserva el menú público tal cual (ida y vuelta)', () => {
  const m = menuPozole();
  assert.deepEqual(sanitizarMenu(m), m);
});

test('prospectos: CSV solo con CLAVE_ADMIN', async () => {
  assert.equal((await llamar('/api/prospectos')).status, 404);
  process.env.CLAVE_ADMIN = 'clave-de-prueba';
  const r = await llamar('/api/prospectos?clave=clave-de-prueba');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /"alias","whatsapp"/);
  delete process.env.CLAVE_ADMIN;
});

test('enlace hecho sin cuenta: pasa a la cuenta desde el mismo celular, y a nadie más', async () => {
  const { guardar } = await import('../server/almacen.mjs');
  const { huellaDispositivo } = await import('../server/menus.mjs');
  const llaveA = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
  const llaveB = 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb';
  const m = { ...menuPozole(), nombre: 'Tamales Doña Anónima' };
  // Ya no se crean enlaces sin cuenta, salvo los ejemplos.
  assert.equal((await post('/api/publicar', { menu: m }, { 'x-dispositivo': llaveA })).status, 401);
  const ej = await post('/api/publicar', { menu: m, ejemplo: true }, { 'x-dispositivo': llaveA });
  assert.match(ej.slug, /^ejemplo-/);
  const ejB = await post('/api/publicar', { menu: m, slug: ej.slug, ejemplo: true }, { 'x-dispositivo': llaveB });
  assert.notEqual(ejB.slug, ej.slug);
  // Los que ya existían se reclaman.
  const disp = huellaDispositivo(llaveA);
  await guardar('menus', 'dona-anonima', { menu: m, dueno: disp, dispositivo: disp, creado: '2026-12-11T00:00:00.000Z' });
  const b = await cuentaNueva('0041');
  const ajena = await post('/api/cocina', { id: nuevoId(), registro: registroPozole(), slug: 'dona-anonima' }, { 'x-sesion': b.token, 'x-dispositivo': llaveB });
  assert.equal(ajena.slug, null);
  const a = await cuentaNueva('0040');
  const suya = await post('/api/cocina', { id: nuevoId(), registro: registroPozole(), slug: 'dona-anonima' }, { 'x-sesion': a.token, 'x-dispositivo': llaveA });
  assert.equal(suya.slug, 'dona-anonima');
});

test('resumen anónimo: cifras y negocios, nunca contactos', async () => {
  const r = await llamar('/api/resumen');
  assert.equal(r.status, 200);
  const texto = await r.text();
  const d = JSON.parse(texto);
  assert.ok(d.registros >= 1);
  assert.ok(d.menusPublicados >= 1);
  assert.ok(d.menusDeEjemplo >= 1);
  assert.ok(d.ultimos.every((x) => !x.negocio.startsWith('ejemplo')));
  assert.doesNotMatch(texto, /52999000|@ejemplo\.com|Doña Prueba|Tacos Prueba/);
});
