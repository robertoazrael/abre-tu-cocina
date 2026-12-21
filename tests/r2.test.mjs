// Fotos en R2: ordenadas por cocina, las viejas se pasan desde el panel, y el panel mide y prueba R2.
// R2 se simula con un fetch que guarda en memoria (sin red ni llaves reales).
process.env.DATOS_DIR = ':memoria:';
process.env.ADMIN_CORREOS = 'jefe@ejemplo.com';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { manejar } from '../server/http.mjs';
import { guardar, listar } from '../server/almacen.mjs';
import { abrirCuenta, ultimoCodigo } from './ayuda/cuenta.mjs';
import { PRESETS } from '../public/lib/ejemplos.js';

const llamar = async (ruta, cuerpo, { token, admin } = {}) => {
  const h = { 'content-type': 'application/json', ...(token ? { 'x-sesion': token } : {}), ...(admin ? { 'x-admin': admin } : {}) };
  const r = await manejar(new Request('http://local' + ruta, { method: cuerpo ? 'POST' : 'GET', headers: h, body: cuerpo ? JSON.stringify(cuerpo) : undefined }), { ip: `ip-${Math.random()}`, plantilla: async () => '<title>Menú</title>' });
  return r.headers.get('content-type')?.includes('json') ? { status: r.status, ...(await r.json()) } : { status: r.status, cuerpo: Buffer.from(await r.arrayBuffer()) };
};

// R2 de mentiras: PUT/GET/DELETE de objetos y ListObjectsV2.
const objetos = new Map();
const fetchReal = globalThis.fetch;
function conR2(fn) {
  return async () => {
    Object.assign(process.env, { R2_CUENTA: 'cuenta', R2_LLAVE: 'LLAVE', R2_SECRETO: 'SECRETO', R2_ESPACIO: 'fotos-prueba' });
    globalThis.fetch = async (url, op = {}) => {
      const u = new URL(url);
      if (!u.host.endsWith('r2.cloudflarestorage.com')) return fetchReal(url, op);
      assert.match(op.headers.authorization, /^AWS4-HMAC-SHA256 /);
      const clave = decodeURIComponent(u.pathname.replace('/fotos-prueba/', ''));
      if (u.searchParams.get('list-type') === '2') {
        const todos = [...objetos].slice(0, Number(u.searchParams.get('max-keys')));
        return new Response(`<ListBucketResult>${todos.map(([k, b]) => `<Contents><Key>${k}</Key><Size>${b.length}</Size></Contents>`).join('')}<IsTruncated>false</IsTruncated></ListBucketResult>`);
      }
      if (op.method === 'PUT') return (objetos.set(clave, Buffer.from(op.body)), new Response(''));
      if (op.method === 'DELETE') return (objetos.delete(clave), new Response('', { status: 204 }));
      return objetos.has(clave) ? new Response(objetos.get(clave)) : new Response('', { status: 404 });
    };
    try {
      await fn();
    } finally {
      globalThis.fetch = fetchReal;
      for (const k of ['R2_CUENTA', 'R2_LLAVE', 'R2_SECRETO', 'R2_ESPACIO']) delete process.env[k];
    }
  };
}
const JPEG = '/9j/' + Buffer.from('foto de prueba').toString('base64');
let admin;
const entrarAdmin = async () => {
  if (admin) return admin;
  await llamar('/api/admin/codigo', { correo: 'jefe@ejemplo.com' });
  return (admin = (await llamar('/api/admin/entrar', { correo: 'jefe@ejemplo.com', codigo: ultimoCodigo('jefe@ejemplo.com') })).token);
};

test('sin R2, las fotos se guardan con los demás datos y el panel lo dice', async () => {
  const a = await entrarAdmin();
  const { token } = await abrirCuenta((r, c) => llamar(r, c), { whatsapp: '9990004001' });
  const id = randomUUID();
  await llamar('/api/cocina', { id, registro: structuredClone(PRESETS.pozole) }, { token });
  const { foto } = await llamar('/api/foto', { cocina: id, imagen: JPEG }, { token });
  assert.equal((await listar('fotos')).filter((x) => x.clave === foto).length, 1);
  const { lista } = await llamar('/api/admin/salud/servicios', null, { admin: a });
  assert.equal(lista.find((x) => x.nombre.startsWith('Fotos')).estado, 'sin llave');
});

test('con R2: las nuevas quedan en carpetas por cocina y se ven', conR2(async () => {
  const { token } = await abrirCuenta((r, c) => llamar(r, c), { whatsapp: '9990004002' });
  const id = randomUUID();
  await llamar('/api/cocina', { id, registro: structuredClone(PRESETS.pozole) }, { token });
  const { foto } = await llamar('/api/foto', { cocina: id, imagen: JPEG }, { token });
  assert.ok(objetos.has(`cocinas/${foto.slice(0, 12)}/${foto.slice(13)}.jpg`), [...objetos.keys()].join());
  assert.equal((await llamar(`/api/foto/${foto}`)).cuerpo.toString('base64'), JPEG);
}));

test('con R2: el panel la prueba, pasa las fotos viejas y mide el espacio', conR2(async () => {
  const a = await entrarAdmin();
  const vieja = 'abcdefabcdef-0123456789abcdef';
  await guardar('fotos', vieja, { imagen: JPEG });
  const antes = (await listar('fotos')).length;
  assert.ok(antes >= 2);

  const { lista } = await llamar('/api/admin/salud/servicios', null, { admin: a });
  assert.equal(lista.find((x) => x.nombre.startsWith('Fotos')).estado, 'bien');

  const r = await llamar('/api/admin/uso/pasar-fotos', {}, { admin: a });
  assert.deepEqual([r.pasadas, r.fallas, r.quedan], [antes, 0, 0]);
  assert.equal((await listar('fotos')).length, 0);
  assert.equal((await llamar(`/api/foto/${vieja}`)).cuerpo.toString('base64'), JPEG, 'se sigue viendo, ahora desde R2');

  const { espacio } = await llamar('/api/admin/uso/espacio', {}, { admin: a });
  assert.equal(espacio.fotosEnR2, true);
  assert.equal(espacio.enR2.cuantos, objetos.size);
  const { lista: bita } = await llamar('/api/admin/bitacora', null, { admin: a });
  assert.ok(bita.some((x) => x.que === 'pasó fotos a R2'));
}));
