// Registro ligero, cupo de cocinas y menús con enlace corto (almacén en memoria).
process.env.DATOS_DIR = ':memoria:';
process.env.LIMITE_COCINAS = '2';
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizarWhatsApp } from '../server/prospectos.mjs';
import { manejar } from '../server/http.mjs';
import { buzon } from '../server/correo.mjs';
import { abrirCuenta, ultimoCodigo } from './ayuda/cuenta.mjs';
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

test('registro: correo comprobado, alias, WhatsApp y aceptar el aviso', async () => {
  const correo = 'prueba@ejemplo.com';
  assert.equal((await post('/api/codigo', { correo: 'no-es-correo' })).status, 400);
  assert.equal((await post('/api/registro', { alias: 'Doña Prueba', whatsapp: '9990000001', correo, acepta: true })).sinPase, true);
  assert.equal((await post('/api/codigo', { correo: ' Prueba@Ejemplo.com ' })).para, correo);
  const { nueva, pase, token } = await post('/api/entrar', { correo, codigo: ultimoCodigo(correo) });
  assert.ok(nueva && pase && !token);
  const datos = { pase, correo, alias: 'Doña Prueba', whatsapp: '999 000 0001' };
  assert.equal((await post('/api/registro', datos)).status, 400);
  assert.match((await post('/api/registro', { ...datos, whatsapp: '', acepta: true })).error, /WhatsApp/);
  // El pase solo sirve para el correo que se comprobó.
  assert.equal((await post('/api/registro', { ...datos, correo: 'ajeno@ejemplo.com', acepta: true })).sinPase, true);
  const d = await post('/api/registro', { ...datos, acepta: true });
  assert.equal(d.status, 200);
  assert.ok(d.token && d.correoVerificado);
  assert.equal(d.quedan, 2);
  assert.equal((await post('/api/registro', { ...datos, whatsapp: '9990000077', acepta: true })).sinPase, true);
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
  const d = await cuentaNueva('0002', 'Tacos Prueba');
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
    const otra = await abrirCuenta(post, { whatsapp: '9990000002', correo: 'otro@ejemplo.com' });
    assert.equal(otra.status, 409);
    assert.equal(otra.token, undefined);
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
const cuentaNueva = (n, alias) => abrirCuenta(post, { alias, whatsapp: `999 000 ${n}` });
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
  const extrano = await abrirCuenta(post, { alias: 'Extraño', whatsapp: '9990000010', correo: 'extrano@ejemplo.com' });
  assert.equal(extrano.status, 409);
  assert.equal(extrano.token, undefined);
  assert.match(extrano.error, /c9•••@ejemplo\.com/);
  assert.equal(extrano.conCorreo, true);
  // Con el número solo logra que el código le llegue a la dueña.
  const antes = buzon.length;
  const pedido = await post('/api/codigo', { whatsapp: '9990000010' });
  assert.doesNotMatch(JSON.stringify(pedido), /c9990000010/);
  assert.equal(buzon.at(-1).para, 'c9990000010@ejemplo.com');
  assert.equal(buzon.length, antes + 1);
  assert.equal((await verMenu(c.slug)).contacto, '999 000 0000');
});

const entrarCon = async (correo, quien = { correo }) => {
  await post('/api/codigo', quien);
  return post('/api/entrar', { ...quien, codigo: ultimoCodigo(correo) });
};
const adelantar = (t, ms) => t.mock.timers.enable({ apis: ['Date'], now: Date.now() + ms });

test('código: abre la cuenta en otro celular y se pueden cerrar los demás', async () => {
  const a = await cuentaNueva('0011');
  const c = await cocinaPublicada(a);
  const otro = await entrarCon('c9990000011@ejemplo.com');
  assert.equal(otro.status, 200, otro.error);
  const suyas = await (await llamar('/api/cocinas', 'GET', undefined, { 'x-sesion': otro.token })).json();
  assert.equal(suyas.cocinas[0].id, c.id);
  assert.ok(suyas.cocinas[0].registro.productos[0].ingredientes.length, 'ella sí ve sus costos');

  await post('/api/cuenta/cerrar-otras', {}, { 'x-sesion': a.token });
  assert.equal((await llamar('/api/cuenta', 'GET', undefined, { 'x-sesion': otro.token })).status, 401);
  assert.equal((await llamar('/api/cuenta', 'GET', undefined, { 'x-sesion': a.token })).status, 200);
  await post('/api/cuenta/salir', {}, { 'x-sesion': a.token });
  assert.equal((await llamar('/api/cuenta', 'GET', undefined, { 'x-sesion': a.token })).status, 401);
});

test('código: se gasta al usarlo, caduca, tiene cinco intentos y no se guarda en claro', async (t) => {
  const correo = 'codigos@ejemplo.com';
  const entra = (codigo) => post('/api/entrar', { correo, codigo });
  await post('/api/codigo', { correo });
  assert.equal((await post('/api/codigo', { correo })).status, 429); // medio minuto entre uno y otro
  const bueno = ultimoCodigo(correo);
  const { listar, ALMACENES } = await import('../server/almacen.mjs');
  assert.ok(!JSON.stringify(await Promise.all(ALMACENES.map(listar))).includes(`"${bueno}"`));
  const malo = bueno === '111111' ? '222222' : '111111';
  for (let i = 0; i < 5; i++) assert.equal((await entra(malo)).status, 400);
  assert.equal((await entra(bueno)).status, 400, 'al quinto error ya no sirve ni el bueno');

  adelantar(t, 60_000);
  await post('/api/codigo', { correo });
  const otro = ultimoCodigo(correo);
  // Dos celulares con el mismo código a la vez: solo pasa uno.
  const dos = await Promise.all([entra(otro), entra(otro)]);
  assert.deepEqual(dos.map((r) => r.status).sort(), [200, 400]);

  await post('/api/codigo', { correo });
  t.mock.timers.tick(11 * 60_000);
  assert.equal((await entra(ultimoCodigo(correo))).status, 400);
});

test('botón del correo: entra una vez, deja vivo el código, y no usa la dirección de la solicitud', async (t) => {
  const correo = 'c9990000060@ejemplo.com';
  const enlaceDe = () => /#entrar=(\S+)/.exec(buzon.at(-1).texto)?.[1];
  process.env.URL_PUBLICA = 'https://cocina.test/';
  t.after(() => delete process.env.URL_PUBLICA);
  const registro = await cuentaNueva('0060');
  assert.equal(enlaceDe(), undefined, 'a quien no tiene cuenta solo le llega el código');

  await post('/api/codigo', { correo });
  assert.match(buzon.at(-1).texto, /https:\/\/cocina\.test\/#entrar=/);
  const enlace = enlaceDe();
  const codigo = ultimoCodigo(correo);
  const entra = (e) => post('/api/entrar', { enlace: e });
  assert.equal((await entra(enlace.slice(0, -1) + (enlace.endsWith('A') ? 'B' : 'A'))).status, 400);
  const dos = await Promise.all([entra(enlace), entra(enlace)]);
  assert.deepEqual(dos.map((r) => r.status).sort(), [200, 400]);
  assert.equal(dos.find((r) => r.token).correo, registro.correo);
  // El botón pudo abrirse dentro de la app de correo: el código le sirve, una vez, en su navegador.
  assert.equal((await post('/api/entrar', { correo, codigo })).status, 200);
  assert.equal((await post('/api/entrar', { correo, codigo })).status, 400);

  await post('/api/codigo', { correo });
  const otro = enlaceDe();
  adelantar(t, 11 * 60_000);
  assert.equal((await entra(otro)).status, 400);

  delete process.env.URL_PUBLICA;
  await post('/api/codigo', { correo });
  assert.equal(enlaceDe(), undefined, 'sin dirección configurada no hay enlace');
});

test('olvidó su correo: con su WhatsApp le llega el código y solo ve una pista', async () => {
  await cuentaNueva('0012');
  const r = await post('/api/codigo', { whatsapp: '999 000 0012' });
  assert.equal(r.para, 'c9•••@ejemplo.com');
  assert.equal((await post('/api/entrar', { whatsapp: '9990000012', codigo: ultimoCodigo('c9990000012@ejemplo.com') })).status, 200);
  assert.equal((await post('/api/codigo', { whatsapp: '9990009999' })).status, 404);
});

test('cambiar el correo desde adentro: código al nuevo, aviso al anterior', async () => {
  const a = await cuentaNueva('0050');
  await cuentaNueva('0051');
  const enc = { 'x-sesion': a.token };
  assert.equal((await post('/api/cuenta/correo', { correo: 'c9990000051@ejemplo.com' }, enc)).status, 409);
  const correo = 'nuevo50@ejemplo.com';
  await post('/api/cuenta/correo', { correo }, enc);
  const codigo = ultimoCodigo(correo);
  // Ese código no sirve para entrar ni en otra cuenta: solo para este cambio.
  assert.equal((await post('/api/entrar', { correo, codigo })).status, 400);
  const r = await post('/api/cuenta/correo', { correo, codigo }, enc);
  assert.equal(r.correo, correo);
  assert.equal(buzon.at(-1).para, 'c9990000050@ejemplo.com');
  assert.match(buzon.at(-1).texto, /soporte@abcweb\.mx/);
  assert.equal((await post('/api/cuenta', { alias: 'X', whatsapp: '9990000050', correo: 'colado@ejemplo.com' }, enc)).correo, correo);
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
  assert.ok((await abrirCuenta(post, { whatsapp: '9990000013', correo: 'otra13@ejemplo.com' })).token);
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

test('cuenta vieja (identificada por su contacto): sigue abierta en su celular y registra su correo', async () => {
  const { guardar, leer } = await import('../server/almacen.mjs');
  const { createHash } = await import('node:crypto');
  const clave = createHash('sha256').update('wa:529990000030').digest('hex').slice(0, 32);
  await guardar('prospectos', clave, { alias: 'Vieja', whatsapp: '529990000030', correo: '', cocinas: 1, menus: ['mi-fonda-vieja'], creado: '2026-12-11T00:00:00.000Z' });
  await guardar('sesiones', 'token-viejo', { clave, creado: '2026-12-11T00:00:00.000Z' });
  await guardar('menus', 'mi-fonda-vieja', { menu: menuPozole(), dueno: clave, creado: '2026-12-11T00:00:00.000Z' });
  assert.equal((await abrirCuenta(post, { alias: 'Extraño', whatsapp: '9990000030', correo: 'extrano30@ejemplo.com' })).status, 409);
  const enc = { 'x-sesion': 'token-viejo' };
  const id = nuevoId();
  const g = await post('/api/cocina', { id, registro: registroPozole(), slug: 'mi-fonda-vieja' }, enc);
  assert.equal(g.slug, 'mi-fonda-vieja'); // conserva el enlace que ya compartió
  assert.equal((await post('/api/codigo', { whatsapp: '9990000030' })).sinCorreo, true);
  // Su llave abre hasta que registra un correo.
  const huella = createHash('sha256').update('llave:ABCDEFGH2345').digest('hex');
  await guardar('llaves', huella, { cuenta: clave });
  await guardar('prospectos', clave, { ...(await leer('prospectos', clave)), llave: huella });
  const con = await post('/api/entrar', { llave: 'abcd-efgh 2345' });
  assert.equal(con.correoVerificado, false);
  const correo = 'vieja@ejemplo.com';
  await post('/api/cuenta/correo', { correo }, { 'x-sesion': con.token });
  assert.equal((await post('/api/cuenta/correo', { correo, codigo: ultimoCodigo(correo) }, { 'x-sesion': con.token })).correoVerificado, true);
  assert.equal((await post('/api/entrar', { llave: 'ABCD-EFGH-2345' })).status, 401);
});

test('perdió su correo: pide ayuda, soporte lo cambia y se activa en 24 horas', async (t) => {
  const a = await cuentaNueva('0031');
  const correo = 'nuevo31@ejemplo.com';
  const ayuda = await post('/api/ayuda', { whatsapp: '9990000031', correo });
  assert.deepEqual(ayuda, await post('/api/ayuda', { whatsapp: '9990009998', correo }), 'no dice si la cuenta existe');
  assert.equal(buzon.at(-1).para, 'soporte@abcweb.mx');
  const cambio = (clave, c = correo) => post('/api/soporte/correo', { contacto: '9990000031', correo: c }, clave ? { 'x-clave-admin': clave } : {});
  assert.equal((await cambio()).status, 404);
  process.env.CLAVE_ADMIN = 'clave-de-prueba';
  t.after(() => delete process.env.CLAVE_ADMIN);
  assert.equal((await cambio('otra')).status, 404);

  // Ella lo detiene desde un celular donde su cuenta sigue abierta.
  assert.ok((await cambio('clave-de-prueba')).desde);
  assert.ok(buzon.some((c) => c.para === 'c9990000031@ejemplo.com' && /Cambio de correo/.test(c.asunto)));
  const cuenta = await (await llamar('/api/cuenta', 'GET', undefined, { 'x-sesion': a.token })).json();
  assert.equal(cuenta.cambioCorreo.correo, correo);
  assert.equal((await post('/api/cuenta/no-fui-yo', {}, { 'x-sesion': a.token })).cambioCorreo, null);
  assert.equal((await entrarCon(correo)).nueva, true, 'ese correo ya no abre su cuenta');

  adelantar(t, 60_000);
  assert.equal((await cambio('clave-de-prueba')).status, 200);
  const antes = await entrarCon(correo);
  assert.equal(antes.status, 409);
  assert.equal(antes.token, undefined);
  t.mock.timers.tick(24 * 3600_000 + 1000);
  const despues = await entrarCon(correo);
  assert.equal(despues.status, 200, despues.error);
  assert.equal(despues.correo, correo);
  assert.equal((await llamar('/api/cuenta', 'GET', undefined, { 'x-sesion': a.token })).status, 401, 'cierra los celulares anteriores');
  assert.equal((await entrarCon('c9990000031@ejemplo.com')).nueva, true);
});

test('correo: el botón solo va si el enlace es del mismo dominio que manda', async () => {
  const { enlaceConfiable } = await import('../server/correo.mjs');
  assert.equal(enlaceConfiable('https://otro.ejemplo'), true, 'sin llave no sale ningún correo');
  process.env.RESEND_API_KEY = 'llave-falsa';
  try {
    assert.equal(enlaceConfiable('https://abretucocina.com'), true);
    assert.equal(enlaceConfiable('https://www.abretucocina.com'), true);
    for (const s of ['https://abre-tu-cocina-stg.netlify.app', 'https://falsoabretucocina.com', 'https://abretucocina.com.otro.mx', '']) assert.equal(enlaceConfiable(s), false, s);
  } finally {
    delete process.env.RESEND_API_KEY;
  }
});

test('correo: sale por Resend, y si falla no se filtra nada', async () => {
  const { mandar } = await import('../server/correo.mjs');
  process.env.RESEND_API_KEY = 'llave-falsa';
  try {
    let pedido;
    await mandar({ para: 'a@ejemplo.com', asunto: 'x', lineas: ['Hola <b>'], destacado: '123456' }, async (u, o) => ((pedido = { u, o }), { ok: true }));
    const c = JSON.parse(pedido.o.body);
    assert.equal(pedido.u, 'https://api.resend.com/emails');
    assert.match(c.from, /acceso@abretucocina\.com/);
    assert.ok(c.html.includes('&lt;b&gt;') && c.text.includes('123456'));
    await assert.rejects(mandar({ para: 'a@ejemplo.com', asunto: 'x', lineas: ['x'] }, async () => ({ ok: false, status: 403 })), (e) => e.status === 502 && !/llave-falsa|a@ejemplo/.test(e.message));
  } finally {
    delete process.env.RESEND_API_KEY;
  }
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
