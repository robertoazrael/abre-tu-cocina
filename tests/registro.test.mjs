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
    // Volver a registrar el mismo número no regala cupo.
    const otra = await (await llamar('/api/registro', 'POST', { alias: 'Otro alias', whatsapp: '9990000002', acepta: true })).json();
    assert.equal(otra.quedan, 0);
  } finally {
    if (antes === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = antes;
  }
});

test('publicar: enlace corto, JSON público sin costos y solo el dueño actualiza', async () => {
  const a = await (await llamar('/api/registro', 'POST', { alias: 'A', whatsapp: '999 000 0003', acepta: true })).json();
  const b = await (await llamar('/api/registro', 'POST', { alias: 'B', whatsapp: '999 000 0004', acepta: true })).json();
  assert.equal((await llamar('/api/publicar', 'POST', { menu: menuPozole() })).status, 400); // sin sesión ni dispositivo

  const sucio = { ...menuPozole(), costoTanda: 500, margen: 0.4, productos: menuPozole().productos.map((p) => ({ ...p, ingredientes: [{ nombre: 'maíz', costo: 30 }] })) };
  const pa = await (await llamar('/api/publicar', 'POST', { menu: sucio }, { 'x-sesion': a.token })).json();
  assert.ok(pa.ok);
  const json = await (await llamar(`/m/${pa.slug}/menu.json`)).json();
  assert.equal(json.formato, FORMATO_MENU);
  assert.equal(json.costoTanda, undefined);
  assert.equal(json.margen, undefined);
  assert.equal(json.productos[0].ingredientes, undefined);

  // Otra cocina con el mismo nombre recibe otro enlace; no pisa el de A.
  const pb = await (await llamar('/api/publicar', 'POST', { menu: menuPozole() }, { 'x-sesion': b.token })).json();
  assert.notEqual(pb.slug, pa.slug);
  // A vuelve a publicar: mismo enlace.
  const pa2 = await (await llamar('/api/publicar', 'POST', { menu: menuPozole(), slug: pa.slug }, { 'x-sesion': a.token })).json();
  assert.equal(pa2.slug, pa.slug);

  const html = await (await llamar(`/m/${pa.slug}`)).text();
  assert.match(html, /window\.__MENU__=/);
  assert.match(html, /<title>[^<]+ · Menú<\/title>/);
  assert.match(html, /og:description" content="[^"]*\$\d+/);
  assert.equal((await llamar('/m/no-existe')).status, 404);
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

test('publicar sin registro: llave de dispositivo, prefijo de ejemplo y solo su dueño actualiza', async () => {
  const llaveA = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
  const llaveB = 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb';
  const m = { ...menuPozole(), nombre: 'Tamales Doña Anónima' };
  const a1 = await (await llamar('/api/publicar', 'POST', { menu: m }, { 'x-dispositivo': llaveA })).json();
  assert.equal(a1.slug, 'tamales-dona-anonima');
  const a2 = await (await llamar('/api/publicar', 'POST', { menu: m, slug: a1.slug }, { 'x-dispositivo': llaveA })).json();
  assert.equal(a2.slug, a1.slug); // mismo dispositivo: actualiza
  const b1 = await (await llamar('/api/publicar', 'POST', { menu: m }, { 'x-dispositivo': llaveB })).json();
  assert.notEqual(b1.slug, a1.slug); // otro dispositivo: no pisa
  const ej = await (await llamar('/api/publicar', 'POST', { menu: m, ejemplo: true }, { 'x-dispositivo': llaveA })).json();
  assert.match(ej.slug, /^ejemplo-/);
  assert.equal((await llamar('/api/publicar', 'POST', { menu: m }, { 'x-dispositivo': 'no-es-llave' })).status, 400);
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
