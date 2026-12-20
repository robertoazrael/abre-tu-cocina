// Días de venta, horas y cuándo se puede pedir.
import test from 'node:test';
import assert from 'node:assert/strict';
import { leerHoras, leerFecha, completarHorario, diasParaPedir, horasTexto, fechaTexto, ahoraEn, proximasTandas, etapaDe, errorTanda } from '../public/lib/ventas.js';
import { bloqueosPublicar, normalizarRegistro, textoCuando, textoHorario } from '../public/lib/esquema.js';

test('lee las horas como las dice la gente', () => {
  const casos = { '6 a 10 pm': ['18:00', '22:00'], '10 a 2': ['10:00', '14:00'], '10 am a 2 pm': ['10:00', '14:00'], '10 de la mañana a 2 de la tarde': ['10:00', '14:00'], '7 a 11 am': ['07:00', '11:00'], '2 a 8 pm': ['14:00', '20:00'], '10:00 a 14:00': ['10:00', '14:00'], '1 a 5': ['13:00', '17:00'], '10 a 2 pm': ['10:00', '14:00'], 'de 8:30 am a 12:30 pm': ['08:30', '12:30'], '7 pm a 1 am': ['19:00', '01:00'], 'todo el día': ['00:00', '23:59'] };
  for (const [t, [abre, cierra]] of Object.entries(casos)) assert.deepEqual(leerHoras(t), { abre, cierra }, t);
  for (const t of ['', 'en la mañana', 'para vender el primero (un día antes del dos)']) assert.equal(leerHoras(t), null, t);
  assert.equal(horasTexto({ abre: '18:00', cierra: '22:00' }), '6 a 10 pm');
});

test('lee la fecha y la pone en su próxima vez', () => {
  assert.equal(leerFecha('1 de noviembre', '2026-12-13'), '2027-11-01');
  assert.equal(leerFecha('primero de noviembre', '2026-06-01'), '2026-11-01');
  assert.equal(leerFecha('Día de Muertos', '2026-12-13'), '2027-11-02');
  assert.equal(leerFecha('cuando se pueda', '2026-12-13'), '');
  assert.equal(fechaTexto({ desde: '2027-11-01', hasta: '2027-11-02', fecha: 'Día de Muertos' }), 'Día de Muertos · 1 al 2 de noviembre');
  const h = completarHorario({ tipo: 'temporada', fecha: '15 de septiembre', apartarHasta: '12 de septiembre', horas: '2 a 8 pm' }, '2026-06-01');
  assert.deepEqual([h.desde, h.cierranAntes, h.apartarHasta, h.abre], ['2026-09-15', 3, '12 de septiembre', '14:00']);
  assert.deepEqual(completarHorario(h, '2026-06-01'), h, 'completar dos veces no cambia nada');
});

const sabados = (extra) => ({ tipo: 'semanal', dias: ['sábado'], abre: '10:00', cierra: '14:00', diasAntes: 2, horaPedidos: '09:00', ...extra });
test('semanal: abre, cierra y pasa a la siguiente venta', () => {
  // El 19 de diciembre de 2026 es sábado.
  let r = diasParaPedir(sabados(), '2026-12-16T12:00');
  assert.deepEqual(r.dias.map((d) => [d.dia, d.abierto, d.abre]), [['2026-12-19', false, '2026-12-17T09:00']], 'miércoles: queda en espera');
  r = diasParaPedir(sabados(), '2026-12-17T09:00');
  assert.equal(r.dias[0].abierto, true);
  assert.deepEqual([r.dias[0].horas[0], r.dias[0].horas.at(-1), r.dias[0].horas.length], ['10:00', '14:00', 9]);
  r = diasParaPedir(sabados(), '2026-12-19T12:10');
  assert.equal(r.dias[0].horas[0], '12:30', 'ya no ofrece horas que pasaron');
  r = diasParaPedir(sabados(), '2026-12-19T14:00');
  assert.equal(r.dias[0].dia, '2026-12-26');
  assert.equal(diasParaPedir(sabados({ cierranAntes: 1 }), '2026-12-19T09:00').dias[0].dia, '2026-12-26', 'si hay que pedir un día antes, el sábado ya no');
});

test('de noche: la venta que pasa de medianoche sigue abierta', () => {
  const r = diasParaPedir(sabados({ abre: '18:00', cierra: '01:00' }), '2026-12-20T00:10');
  assert.deepEqual([r.dias[0].dia, r.dias[0].horas], ['2026-12-19', ['00:30', '01:00']]);
});

test('temporada: no se piden pibes con un año de anticipación', () => {
  const pib = { tipo: 'temporada', fecha: 'Día de Muertos', desde: '2027-11-01', abre: '10:00', cierra: '18:00', diasAntes: 15 };
  assert.deepEqual(diasParaPedir(pib, '2026-12-13T20:00'), { dias: [], siguiente: { dia: '2027-11-01', abre: '2027-10-17T08:00' } });
  assert.equal(diasParaPedir(pib, '2027-10-12T20:00').dias[0].abierto, false);
  assert.equal(diasParaPedir(pib, '2027-10-20T20:00').dias[0].abierto, true);
  assert.deepEqual(diasParaPedir(pib, '2027-11-01T18:30'), { dias: [], siguiente: null });
});

test('la hora es la de la cocina, no la del servidor', () => {
  const f = new Date('2026-12-14T03:30:00Z');
  assert.equal(ahoraEn('America/Cancun', f), '2026-12-13T22:30');
  assert.equal(ahoraEn('no-existe', f), '2026-12-13T21:30');
});

test('no se publica sin horas, sin fecha o con la CLABE incompleta', () => {
  const reg = normalizarRegistro({ negocio: { nombre: 'Pibes' }, horario: { tipo: 'temporada' }, pedido: { contacto: '9990000000', pagos: ['transferencia'], transferencia: { clabe: '03218000011835971', titular: 'X' } }, productos: [{ nombre: 'Pib', precioManual: 300 }] }).registro;
  assert.deepEqual(bloqueosPublicar(reg).map((b) => b.campo), ['horario.desde', 'horario.abre', 'pedido.transferencia.clabe']);
  assert.match(bloqueosPublicar(reg)[2].texto, /17 de 18/);
  Object.assign(reg.horario, { desde: '2099-11-01', abre: '10:00', cierra: '18:00', fecha: 'Día de Muertos' });
  reg.pedido.transferencia.clabe = '032180000118359719';
  assert.deepEqual(bloqueosPublicar(reg), []);
  assert.equal(textoCuando(reg), 'Para el Día de Muertos · 1 de noviembre · 10 am a 6 pm');
  reg.horario.desde = '2020-11-01';
  assert.match(bloqueosPublicar(reg)[0].texto, /ya pasó/);
});

// Pide del 4 (9 am) al 7 (8 pm), prepara dos días y entrega el 9 y el 10.
const tanda = (extra) => completarHorario({ tipo: 'temporada', desde: '2027-01-09', hasta: '2027-01-10', abre: '10:00', cierra: '14:00', pedidosAbren: '2027-01-04T09:00', pedidosCierran: '2027-01-07T20:00', ...extra }, '2026-12-16');

test('por tandas: solo se pide dentro del periodo', () => {
  assert.deepEqual(completarHorario(tanda(), '2026-12-16'), tanda());
  assert.deepEqual(diasParaPedir(tanda(), '2027-01-04T08:59'), { dias: [], siguiente: { dia: '2027-01-09', abre: '2027-01-04T09:00' } }, 'antes no se guardan pedidos');
  const r = diasParaPedir(tanda(), '2027-01-07T19:59');
  assert.deepEqual(r.dias.map((d) => [d.dia, d.abierto, d.cierra]), [['2027-01-09', true, '2027-01-07T20:00'], ['2027-01-10', true, '2027-01-07T20:00']]);
  assert.deepEqual(diasParaPedir(tanda(), '2027-01-07T20:00'), { dias: [], siguiente: null, entrega: '2027-01-09' }, 'cerrado, pero falta entregar');
  assert.deepEqual(diasParaPedir(tanda(), '2027-01-10T14:00'), { dias: [], siguiente: null });
  assert.deepEqual(['2027-01-01T00:00', '2027-01-05T00:00', '2027-01-08T00:00', '2027-01-09T10:00'].map((x) => etapaDe(tanda(), x)), ['antes', 'pedidos', 'preparar', 'entregar']);
});

test('por tandas: se repite sin volver a poner fechas', () => {
  const desdes = (h, ahora) => proximasTandas(h, ahora).map((t) => t.desde);
  assert.deepEqual(desdes(tanda({ repite: 'semana' }), '2027-01-10T14:00'), ['2027-01-16', '2027-01-23', '2027-01-30']);
  assert.deepEqual(desdes(tanda({ repite: 'quincena' }), '2028-06-01T00:00').map((d) => new Date(`${d}T12:00Z`).getUTCDay()), [6, 6, 6], 'sigue cayendo en sábado');
  assert.deepEqual(desdes(tanda({ repite: 'mes', desde: '2027-01-31', hasta: '' }), '2027-01-01T00:00'), ['2027-01-31', '2027-02-28', '2027-03-31']);
  assert.equal(diasParaPedir(tanda({ repite: 'semana' }), '2027-01-08T12:00').siguiente.abre, '2027-01-11T09:00');
  assert.equal(diasParaPedir(tanda({ repite: 'mes' }), '2029-05-05T12:00').dias[0].dia, '2029-05-09', 'años después sigue sirviendo');
  assert.equal(textoHorario(tanda(), '2027-01-01T00:00'), 'Pide del 4 al 7 de enero · Entrega del 9 al 10 de enero · 10 am a 2 pm');
  assert.equal(textoHorario(tanda({ repite: 'semana', hasta: '' }), '2027-01-25T00:00'), 'Pide del 25 al 28 de enero · Entrega el 30 de enero · 10 am a 2 pm · Cada semana');
});

test('por tandas: los repartidores tienen su horario', () => {
  const d = diasParaPedir(tanda({ domAbre: '16:00', domCierra: '17:00' }), '2027-01-05T00:00').dias[0];
  assert.deepEqual([d.horas[0], d.horasDomicilio], ['10:00', ['16:00', '16:30', '17:00']]);
});

test('por tandas: avisa si las fechas no cuadran', () => {
  assert.match(errorTanda(tanda({ pedidosCierran: '2027-01-03T10:00' })).texto, /después de que abren/);
  assert.match(errorTanda(tanda({ pedidosCierran: '2027-01-11T10:00' })).texto, /antes de tu entrega/);
  assert.match(errorTanda(tanda({ hasta: '2027-01-16', repite: 'semana' })).texto, /dura más/);
  assert.equal(errorTanda(tanda({ repite: 'mes' })), null);
});

test('días fijos: cierra los pedidos a una hora y entrega después', () => {
  const cocinero = completarHorario({ tipo: 'semanal', dias: ['sábado'], abre: '18:00', cierra: '20:00', diasAntes: 0, horaPedidos: '08:00', cierranAntes: 0, horaCierre: '16:00' });
  assert.deepEqual(completarHorario(cocinero), cocinero);
  const dia = diasParaPedir(cocinero, '2026-12-19T15:59').dias[0];
  assert.deepEqual([dia.dia, dia.abierto, dia.cierra, dia.horas[0]], ['2026-12-19', true, '2026-12-19T16:00', '18:00']);
  assert.equal(diasParaPedir(cocinero, '2026-12-19T16:00').dias[0].dia, '2026-12-26', 'a las 4 ya no entra ninguno para hoy');
  assert.equal(textoHorario(cocinero), 'Sábado · 6 a 8 pm · Pide antes de las 4 pm');
  assert.equal(textoHorario({ ...cocinero, horaCierre: '' }), 'Sábado · 6 a 8 pm');
  assert.equal(textoHorario({ ...cocinero, cierranAntes: 1, horaCierre: '20:00' }), 'Sábado · 6 a 8 pm · Pide hasta 1 día antes, 8 pm');
  // Sin hora: igual que siempre.
  assert.equal(diasParaPedir({ ...cocinero, horaCierre: '' }, '2026-12-19T17:00').dias[0].dia, '2026-12-19');
  assert.equal(completarHorario(sabados({ cierranAntes: 1 })).horaCierre, '23:59');
  assert.equal(errorTanda(cocinero), null);
  assert.equal(errorTanda({ ...cocinero, horaCierre: '07:00' }).campo, 'horario.horaCierre');
  // Nunca después de terminar la venta, y de noche la 1 am es del día siguiente.
  assert.equal(diasParaPedir({ ...cocinero, horaCierre: '22:00' }, '2026-12-19T12:00').dias[0].cierra, '2026-12-19T20:00');
  assert.equal(diasParaPedir({ ...cocinero, cierra: '02:00', horaCierre: '01:00' }, '2026-12-19T12:00').dias[0].cierra, '2026-12-20T01:00');
});
