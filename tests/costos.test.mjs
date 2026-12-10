import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costearProducto, precioReferencia, analizarProducto, simular, redondearPrecio, validarMeta } from '../public/lib/costos.js';

const clasica = {
  id: 'clasica', nombre: 'Clásica',
  ingredientes: [{ nombre: 'Carne', costo: 264 }, { nombre: 'Pan', costo: 85 }, { nombre: 'Queso', costo: 70 }, { nombre: 'Verdura', costo: 45 }],
  rendimiento: 10, empaque: 6, otrosCostos: null,
};

test('costo unitario = tanda / rendimiento + empaque', () => {
  const c = costearProducto(clasica);
  assert.equal(c.completo, true);
  assert.equal(c.costoTanda, 464);
  assert.equal(c.costoUnitario, 52.4);
  assert.ok(c.advertencias.some((a) => a.includes('gas')));
});

test('margen sobre venta: costo / (1 − m)', () => {
  const r = precioReferencia(52.4, { modo: 'margen', porcentaje: 40 });
  assert.equal(r.exacto, 87.33);
  assert.equal(r.redondeado, 90);
});

test('recargo sobre costo: costo × (1 + r)', () => {
  const r = precioReferencia(60, { modo: 'recargo', porcentaje: 40 });
  assert.equal(r.exacto, 84);
  assert.equal(r.redondeado, 85);
});

test('rango de margen validado', () => {
  assert.equal(validarMeta({ modo: 'margen', porcentaje: 95 }).ok, false);
  assert.equal(validarMeta({ modo: 'margen', porcentaje: 0 }).ok, false);
  assert.equal(validarMeta({ modo: 'recargo', porcentaje: 150 }).ok, true);
});

test('redondeo en MXN', () => {
  assert.equal(redondearPrecio(87.33), 90);
  assert.equal(redondearPrecio(17.2), 18);
  assert.equal(redondearPrecio(155), 155);
});

test('costo faltante ⇒ parcial, sin precio sugerido como venta', () => {
  const bbq = { ...clasica, ingredientes: [...clasica.ingredientes, { nombre: 'Tocino', costo: null }] };
  const a = analizarProducto(bbq, { modo: 'margen', porcentaje: 40 });
  assert.equal(a.parcial, true);
  assert.equal(a.precioVenta, null);
  assert.ok(a.costeo.faltantes.some((f) => f.includes('Tocino')));
});

test('precio manual con costo incompleto NO confirma margen', () => {
  const bbq = { ...clasica, precioManual: 120, ingredientes: [...clasica.ingredientes, { nombre: 'Tocino', costo: null }] };
  const a = analizarProducto(bbq, { modo: 'margen', porcentaje: 40 });
  assert.equal(a.precioVenta, 120);
  assert.equal(a.origenPrecio, 'manual');
  assert.equal(a.estadoMargen, 'no-confirmado');
  assert.equal(a.margenReal, null);
});

test('precio manual debajo del costo ⇒ pérdida', () => {
  const a = analizarProducto({ ...clasica, precioManual: 40 }, { modo: 'margen', porcentaje: 40 });
  assert.equal(a.estadoMargen, 'perdida');
});

test('sin rendimiento ni empaque ⇒ faltantes', () => {
  const c = costearProducto({ ingredientes: [{ nombre: 'Masa', costo: 400 }], rendimiento: null, empaque: null });
  assert.equal(c.completo, false);
  assert.equal(c.costoUnitario, null);
  assert.equal(c.faltantes.length, 2);
});

test('simulador: diferencia no es ganancia y marca parcial', () => {
  const a1 = analizarProducto(clasica, { modo: 'margen', porcentaje: 40 });
  const s = simular([a1], { clasica: 10 }, 8);
  assert.equal(s.ventas, 7200);
  assert.equal(s.costos, 4192);
  assert.equal(s.diferencia, 3008);
  assert.equal(s.parcial, false);
});
