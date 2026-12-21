// Salud técnica del panel: versiones y avisos, servicios sin mostrar llaves, apagar la IA, desconectar asistentes y vencimientos.
process.env.DATOS_DIR = ':memoria:';
process.env.ADMIN_CORREOS = 'jefe@ejemplo.com';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { manejar } from '../server/http.mjs';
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

/** Simula internet: cada servicio de fuera contesta lo que la prueba necesita. */
const fetchReal = globalThis.fetch;
function simularFuera(respuestas) {
  globalThis.fetch = async (url, op) => {
    const u = String(url);
    for (const [parte, fn] of Object.entries(respuestas)) if (u.includes(parte)) return fn(u, op);
    return fetchReal(url, op);
  };
}
const jsonDe = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json' } });
test.afterEach(() => {
  globalThis.fetch = fetchReal;
});

test('versiones: Node, librerías, actualizaciones y avisos de seguridad', async () => {
  const a = await entrarAdmin();
  const v = await llamar('/api/admin/salud/versiones', null, { admin: a });
  assert.equal(v.node, process.version);
  assert.deepEqual(v.paquetes.map((p) => p.nombre).sort(), ['@netlify/blobs', 'qrcode-generator']);
  assert.ok(v.total > 10, 'cuenta también las que llegan con otras');
  assert.match(v.repositorio, /github\.com\/robertoazrael\/abre-tu-cocina$/);
  assert.equal(v.ultimaRevision, null);

  const serie = process.version.split('.')[0];
  simularFuera({
    'nodejs.org/dist': () => jsonDe([{ version: `${serie}.99.1`, security: true, lts: 'Prueba' }, { version: `${serie}.99.0`, security: false, lts: 'Prueba' }, { version: process.version, security: false, lts: 'Prueba' }]),
    'nodejs/Release': () => jsonDe({ [serie]: { end: '2028-04-30' } }),
    'registry.npmjs.org': (u) => jsonDe({ version: u.includes('qrcode') ? '9.9.9' : '11.1.13' }),
    'api.osv.dev': (u, op) => {
      const { queries } = JSON.parse(op.body);
      return jsonDe({ results: queries.map((q) => (q.package.name === 'debug' ? { vulns: [{ id: 'GHSA-prueba' }] } : {})) });
    },
  });
  const r = await llamar('/api/admin/salud/revisar', {}, { admin: a });
  assert.deepEqual([r.node.ultimaDeSuSerie, r.node.deSeguridad, r.node.finDeSoporte], [`${serie}.99.1`, [`${serie}.99.1`], '2028-04-30']);
  assert.equal(r.npm.find((x) => x.nombre === 'qrcode-generator').ultima, '9.9.9');
  assert.deepEqual(r.avisos.map((x) => x.id), ['GHSA-prueba']);
  assert.equal((await llamar('/api/admin/salud/versiones', null, { admin: a })).ultimaRevision.revisado, r.revisado, 'queda guardada');
  assert.equal((await llamar('/api/admin/salud/pendientes', null, { admin: a })).avisos, 1);

  // Si una fuente no contesta, las demás sí.
  simularFuera({ 'nodejs.org': () => jsonDe({}, 503), 'githubusercontent': () => jsonDe({}, 503), 'registry.npmjs.org': () => jsonDe({ version: '1.0.0' }), 'api.osv.dev': () => jsonDe({ results: [] }) });
  const parcial = await llamar('/api/admin/salud/revisar', {}, { admin: a });
  assert.ok(parcial.node.error && Array.isArray(parcial.avisos) && !parcial.npm.error);
  assert.equal((await llamar('/api/admin/salud/versiones')).status, 401, 'solo con sesión de administración');
});

test('servicios: dice si cada llave está y si contesta, sin mostrarla; la IA se apaga sin publicar', async () => {
  const a = await entrarAdmin();
  process.env.GEMINI_API_KEY = 'llave-secreta-de-prueba';
  process.env.RESEND_API_KEY = 're_secreta_de_prueba';
  simularFuera({
    generativelanguage: (u, op) => jsonDe({ models: [] }, op.headers['x-goog-api-key'] === 'llave-secreta-de-prueba' ? 200 : 403),
    'api.resend.com/domains': () => jsonDe({ name: 'restricted_api_key', message: 'This API key is restricted to only send emails' }, 401),
  });
  try {
    const s = await llamar('/api/admin/salud/servicios', null, { admin: a });
    assert.ok(!/llave-secreta-de-prueba|re_secreta_de_prueba/.test(JSON.stringify(s)), 'nunca sale una llave');
    const de = (n) => s.lista.find((x) => x.nombre.startsWith(n));
    assert.equal(de('IA').estado, 'bien');
    assert.deepEqual([de('Correos').estado, de('Correos').detalle], ['bien', 'Llave solo para mandar (lo recomendado)']);
    assert.deepEqual(s.variables.find((x) => x.nombre === 'GEMINI_API_KEY'), { nombre: 'GEMINI_API_KEY', para: 'IA que arma los menús (Google Gemini)', secreta: true, puesta: true });
    assert.equal(s.variables.find((x) => x.nombre === 'R2_LLAVE').puesta, false);

    assert.equal((await llamar('/api/agente')).ia, true);
    assert.equal((await llamar('/api/admin/salud/interruptores', { iaApagada: true, motivo: 'se disparó el gasto' }, { admin: a })).iaApagada, true);
    assert.equal((await llamar('/api/agente')).ia, false, 'la app deja de usar la IA');
    assert.equal((await llamar('/api/admin/salud/servicios', null, { admin: a })).lista[0].estado, 'apagada');
    await llamar('/api/admin/salud/interruptores', { iaApagada: false }, { admin: a });
    assert.equal((await llamar('/api/agente')).ia, true);
    const b = await llamar('/api/admin/bitacora', null, { admin: a });
    assert.ok(b.lista.some((x) => x.que === 'apagó la IA' && x.motivo === 'se disparó el gasto'));
  } finally {
    delete process.env.GEMINI_API_KEY;
    delete process.env.RESEND_API_KEY;
  }
});

test('asistentes conectados: se ven todos y se desconectan desde el panel', async () => {
  const a = await entrarAdmin();
  const { token } = await abrirCuenta((r, c) => llamar(r, c), { alias: 'Doña Rosa', whatsapp: '9990002001' });
  const id = randomUUID();
  const r = structuredClone(PRESETS.pozole);
  r.negocio.nombre = 'Pozole Rosa';
  await llamar('/api/cocina', { id, registro: r }, { token });
  const { llave } = await llamar('/api/permisos', { cocina: id, accion: 'crear', nombre: 'Muse' }, { token });
  const auth = { headers: { authorization: `Bearer ${llave}` } };
  assert.equal((await llamar('/api/v1/menu', null, auth)).status, 200);

  const { asistentes } = await llamar('/api/admin/salud/servicios', null, { admin: a });
  const muse = asistentes.find((x) => x.cocina === id);
  assert.deepEqual([muse.nombre, muse.cocinaNombre, muse.alias], ['Muse', 'Pozole Rosa', 'Doña Rosa']);
  assert.equal((await llamar('/api/admin/salud/quitar-asistente', { cocina: id, id: muse.id, nombre: 'Muse', motivo: 'prueba' }, { admin: a })).status, 200);
  assert.equal((await llamar('/api/v1/menu', null, auth)).status, 401, 'su llave deja de servir al momento');
  assert.ok(!(await llamar('/api/admin/salud/servicios', null, { admin: a })).asistentes.some((x) => x.cocina === id));
});

test('vencimientos: se anotan, avisan si ya vencieron o vencen pronto y se quitan', async () => {
  const a = await entrarAdmin();
  const pronto = new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10);
  assert.equal((await llamar('/api/admin/salud/vencimiento', { servicio: 'Meta', que: 'token de WhatsApp' }, { admin: a })).status, 400);
  await llamar('/api/admin/salud/vencimiento', { servicio: 'Dominio', que: 'abretucocina.com', vence: '2030-01-01' }, { admin: a });
  await llamar('/api/admin/salud/vencimiento', { servicio: 'Meta', que: 'token de WhatsApp de prueba', vence: pronto }, { admin: a });
  const r = await llamar('/api/admin/salud/vencimiento', { servicio: 'Gemini', que: 'crédito gratis', vence: '2020-01-01' }, { admin: a });
  assert.deepEqual(r.lista.map((x) => [x.servicio, x.estado]), [['Gemini', 'vencido'], ['Meta', 'pronto'], ['Dominio', 'bien']]);
  assert.equal((await llamar('/api/admin/salud/pendientes', null, { admin: a })).vencimientos, 2);
  const sin = await llamar('/api/admin/salud/vencimiento', { quitar: r.lista[0].id }, { admin: a });
  assert.equal(sin.lista.length, 2);
});
