import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ejecutarAgente } from '../server/agente.mjs';
import { EJEMPLOS } from '../public/lib/ejemplos.js';

test('modo de ejemplo: entender ejecuta herramientas reales', async () => {
  const r = await ejecutarAgente({ accion: 'entender', relato: EJEMPLOS[0].relato }, { ejemplo: true });
  assert.equal(r.modo, 'ejemplo');
  assert.deepEqual(r.acciones.map((a) => a.herramienta), ['registrar_negocio', 'calcular_costo', 'calcular_costo', 'pedir_datos']);
  assert.equal(r.registro.productos.length, 2);
  assert.ok(r.preguntas.length > 0);
});

test('modo de ejemplo: generar produce menú y cartel coherentes', async () => {
  const e = await ejecutarAgente({ accion: 'entender', relato: EJEMPLOS[1].relato }, { ejemplo: true });
  const g = await ejecutarAgente({ accion: 'generar', registro: e.registro }, { ejemplo: true });
  assert.equal(g.menu.productos[0].precio, 155);
  assert.equal(g.cartel.lineas[0].precio, 155);
  assert.equal(g.cartel.cuando, g.menu.cuando);
  assert.ok(g.registro.textos.faq.length >= 3);
});

test('límites de entrada', async () => {
  await assert.rejects(ejecutarAgente({ accion: 'entender', relato: 'x'.repeat(1300) }, { ejemplo: true }), /largo/);
  await assert.rejects(ejecutarAgente({ accion: 'borrar' }, { ejemplo: true }), /inválida/);
});

// Simula las respuestas HTTP de Gemini para probar el bucle real (sin gastar cuota).
function fakeGemini(guion) {
  const pedidos = [];
  let i = 0;
  const f = async (url, init) => {
    pedidos.push({ url, body: JSON.parse(init.body), headers: init.headers });
    const parts = guion[i++] || [{ text: 'Listo.' }];
    return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts } }], usageMetadata: { totalTokenCount: 100 } }), { status: 200 });
  };
  f.pedidos = pedidos;
  return f;
}

test('ruta Gemini: rechaza texto con precios y el modelo reintenta', async () => {
  const e = await ejecutarAgente({ accion: 'entender', relato: EJEMPLOS[1].relato }, { ejemplo: true });
  const faq = [{ p: 'a', r: 'b' }, { p: 'c', r: 'd' }, { p: 'e', r: 'f' }];
  const f = fakeGemini([
    [{ functionCall: { name: 'calcular_precios', args: {} } }],
    [{ functionCall: { name: 'redactar_textos', args: { anuncio: 'Pozole a solo $155', faq } } }],
    [{ functionCall: { name: 'redactar_textos', args: { anuncio: 'El pozole de la familia', faq } } }],
    [{ functionCall: { name: 'armar_menu_publico', args: {} } }, { functionCall: { name: 'generar_cartel', args: { estilo: 'calido', titular: 'Llegó septiembre' } } }],
    [{ text: '¡A vender!' }],
  ]);
  const g = await ejecutarAgente({ accion: 'generar', registro: e.registro }, { apiKey: 'prueba', modelo: 'gemini-x', fetchImpl: f });
  assert.equal(g.modo, 'gemini');
  const red = g.acciones.filter((a) => a.herramienta === 'redactar_textos');
  assert.equal(red[0].ok, false);
  assert.equal(red[1].ok, true);
  assert.equal(g.registro.textos.anuncio, 'El pozole de la familia');
  assert.equal(g.cartel.titular, 'Llegó septiembre');
  assert.equal(g.mensaje, '¡A vender!');
  // la llave va en encabezado, no en la URL; los costos de ingredientes no se envían al modelo en "generar"
  assert.ok(!f.pedidos[0].url.includes('prueba'));
  assert.equal(f.pedidos[0].headers['x-goog-api-key'], 'prueba');
  assert.ok(!JSON.stringify(f.pedidos[0].body.contents).includes('Carne de cerdo'));
  // las respuestas de herramienta regresan al modelo
  assert.ok(f.pedidos[2].body.contents.some((c) => c.parts.some((p) => p.functionResponse?.name === 'redactar_textos')));
});

test('ruta Gemini: si el modelo se salta pasos, el código los ejecuta y lo reporta', async () => {
  const e = await ejecutarAgente({ accion: 'entender', relato: EJEMPLOS[1].relato }, { ejemplo: true });
  const f = fakeGemini([[{ text: 'Listo' }]]);
  const g = await ejecutarAgente({ accion: 'generar', registro: e.registro }, { apiKey: 'k', fetchImpl: f });
  assert.ok(g.acciones.every((a) => a.forzada));
  assert.ok(g.menu && g.cartel);
});

test('ruta Gemini: error HTTP se propaga sin filtrar la llave', async () => {
  const f = async () => new Response('cuota', { status: 429 });
  await assert.rejects(ejecutarAgente({ accion: 'entender', relato: 'Vendo tamales los domingos' }, { apiKey: 'secreta', fetchImpl: f }), (e) => e.status === 429 && !e.message.includes('secreta'));
});

test('ruta Gemini: si un modelo falla (503/404) usa el de respaldo', async () => {
  const usados = [];
  const f = async (url) => {
    const m = decodeURIComponent(url.split('/models/')[1].split(':')[0]);
    usados.push(m);
    if (m === 'malo') return new Response('', { status: 503 });
    return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'registrar_negocio', args: { negocio: { nombre: 'X' }, productos: [{ nombre: 'Tamal' }] } } }] } }] }), { status: 200 });
  };
  let n = 0;
  const f2 = async (url, init) => (n++ > 2 ? new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: 'ok' }] } }] }), { status: 200 }) : f(url, init));
  const r = await ejecutarAgente({ accion: 'entender', relato: 'Vendo tamales los domingos' }, { apiKey: 'k', modelo: 'malo,bueno', fetchImpl: f2 });
  assert.equal(r.modo, 'gemini');
  assert.deepEqual(usados.slice(0, 2), ['malo', 'bueno']);
  assert.ok(r.intentos.some((x) => !x.ok && x.status === 503));
});

test('pedir_datos rechaza preguntar por un ingrediente que no se registró', async () => {
  const f = fakeGemini([
    [{ functionCall: { name: 'registrar_negocio', args: { negocio: { nombre: 'X' }, productos: [{ nombre: 'BBQ', ingredientes: [{ nombre: 'carne', costo: 100 }], rendimiento: 10, empaque: 5 }] } } }],
    [{ functionCall: { name: 'pedir_datos', args: { preguntas: [{ campo: 'productos.0.ingredientes', pregunta: '¿Cuánto cuesta el tocino?' }] } } }],
    [{ functionCall: { name: 'registrar_negocio', args: { negocio: { nombre: 'X' }, productos: [{ nombre: 'BBQ', ingredientes: [{ nombre: 'carne', costo: 100 }, { nombre: 'tocino', costo: null }], rendimiento: 10, empaque: 5 }] } } }],
    [{ functionCall: { name: 'pedir_datos', args: { preguntas: [{ campo: 'productos.0.ingredientes', pregunta: '¿Cuánto cuesta el tocino?' }] } } }],
    [{ text: 'listo' }],
  ]);
  const r = await ejecutarAgente({ accion: 'entender', relato: 'Vendo hamburguesas BBQ con tocino' }, { apiKey: 'k', modelo: 'm', fetchImpl: f });
  const pd = r.acciones.filter((a) => a.herramienta === 'pedir_datos');
  assert.equal(pd[0].ok, false);
  assert.equal(pd[1].ok, true);
  assert.equal(r.registro.productos[0].ingredientes.length, 2);
});

test('generar: el modelo nunca recibe su teléfono ni sus datos de cobro', async () => {
  const e = await ejecutarAgente({ accion: 'entender', relato: EJEMPLOS[1].relato }, { ejemplo: true });
  e.registro.pedido.contacto = '999 123 4567';
  e.registro.pedido.transferencia = { clabe: '032180000118359719', banco: 'Banco Prueba', titular: 'Titular Secreta' };
  const f = fakeGemini([]);
  const g = await ejecutarAgente({ accion: 'generar', registro: e.registro }, { apiKey: 'prueba', modelo: 'gemini-x', fetchImpl: f });
  assert.doesNotMatch(JSON.stringify(f.pedidos), /999 123 4567|032180000118359719|Titular Secreta/);
  assert.equal(g.registro.pedido.transferencia.titular, 'Titular Secreta', 'pero ella no los pierde');
});

const contesta = (parts) => new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts } }] }), { status: 200 });
const registrar = { functionCall: { name: 'registrar_negocio', args: { negocio: { nombre: 'Gorditas' }, productos: [{ nombre: 'Gordita', precioManual: 25, opciones: [{ nombre: 'Queso' }, { nombre: 'Rajas', precioExtra: 3 }] }] } } };
const cuelga = (op) => new Promise((_, mal) => op.signal.addEventListener('abort', () => mal(op.signal.reason)));

test('si un modelo tarda, contesta el relevo y no se pierde el intento', async () => {
  const pedidos = [];
  const impl = (url, op) => {
    pedidos.push(url);
    if (url.includes('/lento:')) return cuelga(op);
    return Promise.resolve(contesta(pedidos.length < 3 ? [registrar] : [{ text: 'Listo' }]));
  };
  const r = await ejecutarAgente({ accion: 'entender', relato: 'Vendo gorditas de queso y rajas' }, { apiKey: 'x', modelo: 'lento,rapido', fetchImpl: impl, relevoMs: 30, limiteMs: 5000 });
  assert.equal(r.registro.productos[0].opciones[1].precioExtra, 3);
  assert.ok(pedidos.length < 5, 'después se queda con el que sí contesta');
});

test('si ya entendió la cocina y luego se traba, se conserva lo entendido', async () => {
  let n = 0;
  const impl = (_, op) => (++n === 1 ? Promise.resolve(contesta([registrar])) : cuelga(op));
  const r = await ejecutarAgente({ accion: 'entender', relato: 'Vendo gorditas de queso y rajas' }, { apiKey: 'x', modelo: 'a,b', fetchImpl: impl, relevoMs: 30, limiteMs: 1700 });
  assert.equal(r.registro.negocio.nombre, 'Gorditas');
});

test('si nadie contesta a tiempo, avisa en lugar de inventar', async () => {
  await assert.rejects(ejecutarAgente({ accion: 'entender', relato: 'Vendo gorditas de queso' }, { apiKey: 'x', modelo: 'a,b', fetchImpl: (_, op) => cuelga(op), relevoMs: 30, limiteMs: 1700 }), (e) => e.upstream === true);
});

test('entender: no cobra dos veces el extra y pide las horas que sí dijo', async () => {
  const args = (horas) => ({ negocio: { nombre: 'Gorditas' }, horario: { dias: ['sábado'], horas }, productos: [{ nombre: 'Gordita de rajas', precioManual: 28, opciones: [{ nombre: 'Rajas', precioExtra: 3 }] }] });
  const turnos = [[{ functionCall: { name: 'registrar_negocio', args: args('') } }], [{ functionCall: { name: 'registrar_negocio', args: args('10 am a 2 pm') } }], [{ text: 'Listo' }]];
  const r = await ejecutarAgente({ accion: 'entender', relato: 'Los sábados de 10 de la mañana a 2 de la tarde vendo gorditas de rajas a 28' }, { apiKey: 'x', modelo: 'a', fetchImpl: async () => contesta(turnos.shift()) });
  assert.equal(r.registro.horario.horas, '10 am a 2 pm');
  assert.deepEqual(r.registro.productos[0].opciones, []);
  assert.equal(r.acciones[0].ok, false);
});

test('entender: «de queso a 25» no se confunde con un horario', async () => {
  const turnos = [[registrar], [{ text: 'Listo' }]];
  const r = await ejecutarAgente({ accion: 'entender', relato: 'Vendo gorditas de queso a 25 pesos y de rajas a 28 pesos los sábados' }, { apiKey: 'x', modelo: 'a', fetchImpl: async () => contesta(turnos.shift()) });
  assert.equal(r.acciones[0].ok, true);
});
