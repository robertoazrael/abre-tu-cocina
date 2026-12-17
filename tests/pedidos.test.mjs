// Pedidos de verdad: del menú público al panel de la cocinera, existencias y cierre del día.
process.env.DATOS_DIR = ':memoria:';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPublicKey, randomUUID, verify } from 'node:crypto';
import { manejar } from '../server/http.mjs';
import { avisar, destinoValido, llavePublica } from '../server/avisos.mjs';
import { leer } from '../server/almacen.mjs';
import { abrirCuenta } from './ayuda/cuenta.mjs';

let token, otra, cocina, slug;
const llamar = async (ruta, cuerpo, t) => {
  const r = await manejar(new Request('http://local' + ruta, { method: cuerpo ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(t ? { 'x-sesion': t } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined }), { ip: `ip-${Math.random()}`, plantilla: async () => '<title>Menú</title><!--DATOS-->' });
  const crudo = await r.text();
  let d = crudo;
  try { d = JSON.parse(crudo); } catch {}
  return { status: r.status, d };
};
const post = async (ruta, c) => { const r = await llamar(ruta, c); return { status: r.status, ...r.d }; };
const panel = async () => (await llamar(`/api/pedidos?cocina=${cocina}`, null, token)).d;
const accion = (c) => llamar('/api/pedidos', { cocina, ...c }, token);
let sabado; // el que ofrece el propio menú
const pedido = (extra = {}) => ({ id: randomUUID(), nombre: 'Nora', tel: '999 000 0002', modo: 'domicilio', dir: 'Calle 1', dia: sabado, hora: '13:30', pago: 'efectivo', items: [{ id: 'gordita', opcion: 'Queso', cant: 2 }, { id: 'gordita', opcion: 'Rajas', cant: 1 }], ...extra });

test('prepara una cocina publicada', async () => {
  token = (await abrirCuenta(post, { alias: 'Lupita', whatsapp: '9990000001' })).token;
  otra = (await abrirCuenta(post, { alias: 'Otra', whatsapp: '9990000009' })).token;
  cocina = randomUUID();
  const registro = {
    negocio: { nombre: 'Gorditas Lupita' }, horario: { tipo: 'semanal', dias: ['sábado'], horas: '10 a 2', zonaHoraria: 'America/Cancun' },
    entrega: { recoger: true, domicilio: true, costoEnvio: 20 }, pedido: { canal: 'whatsapp', contacto: '9990000001', pagos: ['efectivo', 'transferencia'], transferencia: { clabe: '032180000118359719', banco: 'Banco Prueba', titular: 'Lupita Prueba' } },
    productos: [{ id: 'gordita', nombre: 'Gordita', precioManual: 25, opciones: [{ nombre: 'Queso' }, { nombre: 'Rajas', precioExtra: 3 }] }],
  };
  assert.equal((await llamar('/api/cocina', { id: cocina, registro }, token)).status, 200);
  slug = (await llamar('/api/publicar', { cocina }, token)).d.slug;
  assert.match((await llamar(`/m/${slug}`)).d, /__PEDIDOS__=true/);
  const { dias } = (await llamar(`/m/${slug}/estado`)).d;
  sabado = dias[0].dia;
  assert.ok(dias[0].horas.includes('13:30'));
});

test('el pedido le llega a su dueña, con el precio que calcula el servidor', async () => {
  const p = pedido();
  const r = await llamar(`/m/${slug}/pedido`, p);
  assert.equal(r.status, 200);
  assert.equal(r.d.total, 98);
  assert.equal(r.d.tel, undefined);
  assert.equal((await llamar(`/m/${slug}/pedido`, p)).d.folio, 1, 'tocar dos veces no lo duplica');
  const l = await panel();
  assert.equal(l.pedidos.length, 1);
  assert.equal(l.pedidos[0].tel, '529990000002');
  assert.deepEqual(await llamar(`/api/pedidos?cocina=${cocina}&v=${l.v}`, null, token), { status: 200, d: { igual: true, v: l.v } });
  assert.deepEqual((await llamar('/api/pedidos', null, token)).d.cocinas, [{ id: cocina, nuevos: 1, activos: 1 }]);
});

test('nadie más ve ni toca esos pedidos', async () => {
  assert.equal((await llamar(`/api/pedidos?cocina=${cocina}`)).status, 401);
  assert.equal((await llamar(`/api/pedidos?cocina=${cocina}`, null, otra)).status, 404);
  assert.equal((await llamar('/api/pedidos', { cocina, accion: 'pausa', pausado: true }, otra)).status, 404);
  assert.equal((await llamar(`/m/${slug}/pedido/${randomUUID()}`)).status, 404);
});

test('rechaza pedidos incompletos, con otro precio o en un día sin venta', async () => {
  const domingo = new Date(Date.parse(`${sabado}T12:00:00Z`) + 864e5).toISOString().slice(0, 10);
  for (const [extra, status] of [[{ nombre: ' ' }, 400], [{ tel: '123' }, 400], [{ dir: '' }, 400], [{ items: [] }, 400], [{ items: [{ id: 'gordita', opcion: 'Queso', cant: -1 }] }, 400], [{ items: [{ id: 'nada', cant: 1 }] }, 409], [{ total: 5 }, 409], [{ dia: domingo }, 409], [{ dia: '2020-01-01' }, 409], [{ hora: '03:00' }, 409], [{ hora: '' }, 400]])
    assert.equal((await llamar(`/m/${slug}/pedido`, pedido(extra))).status, status, JSON.stringify(extra));
  assert.equal((await panel()).pedidos.length, 1);
});

test('varios clientes al mismo tiempo: no se pierde ninguno ni se repite el número', async () => {
  const r = await Promise.all(Array.from({ length: 6 }, () => llamar(`/m/${slug}/pedido`, pedido({ modo: 'recoger' }))));
  assert.ok(r.every((x) => x.status === 200));
  const folios = (await panel()).pedidos.map((x) => x.folio);
  assert.equal(new Set(folios).size, 7);
});

test('existencias: se acaban, y al cancelar vuelven', async () => {
  await accion({ accion: 'quedan', nombre: 'Gordita · Queso', n: 3 });
  const a = pedido({ modo: 'recoger' });
  assert.equal((await llamar(`/m/${slug}/pedido`, a)).status, 200);
  const r = await llamar(`/m/${slug}/pedido`, pedido());
  assert.equal(r.status, 409);
  assert.match(r.d.error, /solo quedan 1/);
  assert.equal((await accion({ accion: 'estado', id: a.id, estado: 'cancelado' })).d.quedan['Gordita · Queso'], 3);
  assert.equal((await llamar(`/m/${slug}/estado`)).d.quedan['Gordita · Queso'], 3);
  await accion({ accion: 'quedan', nombre: 'Gordita · Queso', n: null });
});

test('en pausa no entran pedidos, pero ella sí puede anotar', async () => {
  await accion({ accion: 'pausa', pausado: true });
  assert.equal((await llamar(`/m/${slug}/pedido`, pedido())).status, 409);
  const r = await accion({ accion: 'anotar', id: randomUUID(), nombre: 'Doña Mary', items: [{ id: 'gordita', opcion: 'Queso', cant: 1 }], dia: sabado });
  assert.equal(r.status, 200);
  assert.equal(r.d.pedidos.at(-1).estado, 'confirmado');
  await accion({ accion: 'pausa', pausado: false });
});

test('transferencia: la CLABE llega cuando ella acepta, el cliente manda su comprobante y ella revisa', async () => {
  const p = pedido({ pago: 'transferencia', modo: 'recoger' });
  const ver = async () => (await llamar(`/m/${slug}/pedido/${p.id}`)).d;
  const foto = { imagen: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(900, 7)]).toString('base64'), mensaje: 'Ya quedó' };
  const mandar = (c) => llamar(`/m/${slug}/pedido/${p.id}/comprobante`, c);
  assert.equal((await llamar(`/m/${slug}/pedido`, p)).d.datosPago, undefined, 'todavía no la acepta');
  assert.equal((await mandar(foto)).status, 409);
  await accion({ accion: 'estado', id: p.id, estado: 'por_pagar' });
  assert.equal((await ver()).datosPago.clabe, '032180000118359719');
  for (const malo of [{}, { imagen: 'PHN2Zz4=' }, { imagen: '/9j/<script>' }]) assert.equal((await mandar(malo)).status, 400);
  assert.equal((await mandar(foto)).d.comprobante, true);
  assert.equal((await llamar('/api/pedidos', null, token)).d.cocinas[0].nuevos > 0, true);
  const url = `/api/comprobante?cocina=${cocina}&id=${p.id}`;
  assert.equal((await llamar(url, null, token)).status, 200);
  assert.equal((await llamar(url)).status, 404);
  assert.equal((await llamar(url, null, otra)).status, 404);
  await accion({ accion: 'pago-no-llega', id: p.id });
  let d = await ver();
  assert.deepEqual([d.pagoRechazado, d.comprobante], [true, false]);
  await mandar({ mensaje: 'Va de nuevo' });
  await accion({ accion: 'estado', id: p.id, estado: 'confirmado', pagado: true });
  d = await ver();
  assert.deepEqual([d.estado, d.pagado, d.datosPago], ['confirmado', true, undefined]);
  assert.equal((await mandar(foto)).status, 409);
  await accion({ accion: 'estado', id: p.id, estado: 'cancelado', motivo: 'Ya no me quedan' });
  assert.equal((await ver()).motivo, 'Ya no me quedan');
});

test('aceptar solos: en efectivo queda confirmado y con transferencia pide el pago', async () => {
  await accion({ accion: 'automatico', automatico: true });
  const a = (await llamar(`/m/${slug}/pedido`, pedido({ modo: 'recoger' }))).d;
  const b = (await llamar(`/m/${slug}/pedido`, pedido({ modo: 'recoger', pago: 'transferencia' }))).d;
  assert.deepEqual([a.estado, b.estado, b.datosPago.titular], ['confirmado', 'por_pagar', 'Lupita Prueba']);
  for (const x of [a, b]) await accion({ accion: 'estado', id: x.id, estado: 'cancelado' });
  await accion({ accion: 'automatico', automatico: false });
});

test('cierre del día: cuentas claras, sin datos del cliente, y lo pendiente se queda', async () => {
  const antes = (await panel()).pedidos;
  const [uno, dos] = antes;
  await accion({ accion: 'estado', id: uno.id, estado: 'entregado', pagado: true });
  await accion({ accion: 'estado', id: dos.id, estado: 'entregado' });
  let p = (await accion({ accion: 'cerrar', dia: sabado })).d;
  const c = p.cortes[0];
  assert.deepEqual([c.vendido, c.cobrado, c.pendiente, c.cancelados], [176, 98, 78, 4]);
  assert.equal(JSON.stringify(c).includes('529990000002'), false);
  assert.equal(p.pedidos.length, antes.length - 6);
  assert.equal((await llamar(`/m/${slug}/pedido/${uno.id}`)).d.cerrado, true);
  p = (await accion({ accion: 'pagado', corte: c.id, id: dos.id, pagado: true })).d;
  assert.equal(p.cortes[0].pendiente, 0);
  p = (await accion({ accion: 'cerrar', dia: sabado, todos: true })).d;
  assert.equal(p.pedidos.length, 0);
  assert.equal((await accion({ accion: 'cerrar', dia: sabado })).status, 400);
});

test('avisos: firma válida, solo servicios conocidos y olvida los celulares que ya no están', async () => {
  assert.equal(destinoValido('https://fcm.googleapis.com/fcm/send/abc'), true);
  for (const d of ['http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.malo.com/x', 'https://127.0.0.1/', 'https://localhost:9/x', null]) assert.equal(destinoValido(d), false);
  let visto;
  const muertos = await avisar(['https://fcm.googleapis.com/a', 'https://web.push.apple.com/b'], 'https://abretucocina.com', async (u, o) => {
    if (u.endsWith('/a')) visto = o.headers.authorization;
    return new Response(null, { status: u.endsWith('/a') ? 201 : 410 });
  });
  assert.deepEqual(muertos, ['https://web.push.apple.com/b']);
  const [, jwt, k] = visto.match(/^vapid t=(.+), k=(.+)$/);
  assert.equal(k, await llavePublica());
  const [a, b, f] = jwt.split('.');
  const { jwk } = await leer('ajustes', 'avisos');
  assert.ok(verify('sha256', Buffer.from(`${a}.${b}`), { key: createPublicKey({ key: { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(f, 'base64url')));
  assert.equal(JSON.parse(Buffer.from(b, 'base64url')).aud, 'https://fcm.googleapis.com');
});

test('por tandas: el servidor cuida el periodo de pedidos y el horario de reparto', async () => {
  const { ahoraEn, sumarDias } = await import('../public/lib/ventas.js');
  const t = (await abrirCuenta(post, { alias: 'Beto', whatsapp: '9990000033' })).token;
  const id = randomUUID();
  const hoy = ahoraEn('America/Cancun').slice(0, 10);
  const registro = (h) => ({ negocio: { nombre: 'Carnes Beto' }, horario: { tipo: 'temporada', zonaHoraria: 'America/Cancun', abre: '10:00', cierra: '14:00', domAbre: '16:00', domCierra: '17:00', ...h }, entrega: { recoger: true, domicilio: true }, pedido: { canal: 'whatsapp', contacto: '9990000033' }, productos: [{ id: 'carne', nombre: 'Paquete de 4', precioManual: 120 }] });
  const abierta = { desde: sumarDias(hoy, 4), pedidosAbren: `${sumarDias(hoy, -1)}T09:00`, pedidosCierran: `${sumarDias(hoy, 2)}T20:00` };
  const g = await llamar('/api/cocina', { id, registro: registro(abierta) }, t);
  const url = (await llamar('/api/publicar', { cocina: id }, t)).d.slug;
  const pide = (extra) => llamar(`/m/${url}/pedido`, { id: randomUUID(), nombre: 'Ana', tel: '9990000044', modo: 'recoger', dia: abierta.desde, hora: '10:00', pago: 'efectivo', items: [{ id: 'carne', cant: 1 }], ...extra });
  assert.equal((await pide()).status, 200);
  assert.equal((await pide({ modo: 'domicilio', dir: 'Calle 1' })).status, 409, 'a las 10 no reparten');
  assert.equal((await pide({ modo: 'domicilio', dir: 'Calle 1', hora: '16:30' })).status, 200);
  // Cierra el periodo: ya no entran pedidos, pero ella sí puede anotar a quien le llame.
  assert.equal((await llamar('/api/cocina', { id, version: g.d.version, registro: registro({ ...abierta, pedidosCierran: `${hoy}T00:00` }) }, t)).status, 200);
  const tarde = await pide();
  assert.deepEqual([tarde.status, tarde.d.error], [409, 'Ya cerraron los pedidos.']);
  const a = await llamar('/api/pedidos', { cocina: id, accion: 'anotar', id: randomUUID(), nombre: 'Le llamó', items: [{ id: 'carne', cant: 2 }], dia: abierta.desde, hora: '10:00' }, t);
  assert.equal(a.d.pedidos.length, 3);
  // Otro aparato con la misma cuenta ve lo mismo.
  assert.equal((await llamar(`/api/pedidos?cocina=${id}`, null, t)).d.pedidos.length, 3);
});
