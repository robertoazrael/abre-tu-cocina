import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizarRegistro, menuPublico, codificar, decodificar, specCartel, textoCompartir } from '../public/lib/esquema.js';
import { PRESETS } from '../public/lib/ejemplos.js';

test('normaliza: máximo 3 productos, limpia HTML y números', () => {
  const { registro, errores } = normalizarRegistro({
    negocio: { nombre: '<b>Mi</b> cocina' },
    productos: [1, 2, 3, 4].map((i) => ({ nombre: `P${i}`, empaque: '$6', ingredientes: [{ nombre: 'x', costo: '12.5' }] })),
  });
  assert.equal(registro.productos.length, 3);
  assert.ok(errores.length > 0);
  assert.ok(!registro.negocio.nombre.includes('<'));
  assert.equal(registro.productos[0].empaque, 6);
  assert.equal(registro.productos[0].ingredientes[0].costo, 12.5);
});

test('menú público no contiene costos, ingredientes ni margen', () => {
  const { registro } = normalizarRegistro(PRESETS.pozole);
  registro.pedido.contacto = '999 000 0000';
  const { menu } = menuPublico(registro);
  const json = JSON.stringify(menu);
  for (const prohibido of ['ingredientes', 'costo"', 'margen', 'rendimiento', 'empaque', 'Carne de cerdo', 'precioManual']) {
    assert.ok(!json.includes(prohibido), `no debe incluir ${prohibido}`);
  }
  assert.equal(menu.productos[0].precio, 155);
});

test('productos sin precio no se publican', () => {
  const { registro } = normalizarRegistro(PRESETS.hamburguesas);
  const { menu, omitidos } = menuPublico(registro);
  assert.deepEqual(menu.productos.map((p) => p.nombre), ['Clásica']);
  assert.deepEqual(omitidos, ['BBQ con tocino']);
});

test('enlace autocontenido ida y vuelta (UTF-8)', () => {
  const { registro } = normalizarRegistro(PRESETS.tamales);
  registro.productos.forEach((p) => (p.precioManual = 30));
  const { menu } = menuPublico(registro);
  assert.deepEqual(decodificar(codificar(menu)), menu);
});

test('cartel y texto usan los mismos precios y horarios del menú', () => {
  const { registro } = normalizarRegistro(PRESETS.pozole);
  const { menu } = menuPublico(registro);
  const spec = specCartel(menu, { estilo: 'calido', titular: 'Llegó el 15' });
  assert.equal(spec.lineas[0].precio, menu.productos[0].precio);
  assert.equal(spec.cuando, menu.cuando);
  const txt = textoCompartir(menu, {}, 'https://ejemplo');
  assert.ok(txt.includes('$155'));
  assert.ok(txt.includes(menu.cuando));
});
