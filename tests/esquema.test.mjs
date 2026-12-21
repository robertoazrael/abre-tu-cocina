import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAGOS, MAX_PRODUCTOS, bloqueosPublicar, normalizarRegistro, menuPublico, codificar, decodificar, specCartel, textoCompartir } from '../public/lib/esquema.js';
import { clabeValida, bancoDeClabe } from '../public/lib/clabe.js';
import { PRESETS } from '../public/lib/ejemplos.js';

test('normaliza: tope de productos, limpia HTML y números', () => {
  const { registro, errores } = normalizarRegistro({
    negocio: { nombre: '<b>Mi</b> cocina' },
    productos: Array.from({ length: MAX_PRODUCTOS + 1 }, (_, i) => i + 1).map((i) => ({ nombre: `P${i}`, empaque: '$6', ingredientes: [{ nombre: 'x', costo: '12.5' }] })),
  });
  assert.equal(registro.productos.length, MAX_PRODUCTOS);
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

test('opciones: una torta con muchos rellenos es un producto y llegan al menú', () => {
  const { registro } = normalizarRegistro({
    negocio: { nombre: 'Tortas' },
    productos: [{ nombre: 'Torta', precioManual: 50, opciones: [...Array(13)].map((_, i) => ({ nombre: `Relleno ${i}`, precioExtra: i === 2 ? 15 : null })).concat({ nombre: '' }) }],
  });
  const { menu } = menuPublico(registro);
  assert.equal(menu.productos.length, 1);
  assert.equal(menu.productos[0].opciones.length, 13);
  assert.equal(menu.productos[0].opciones[2].precioExtra, 15);
});

test('cartel: caben 3 y anuncia cuántos más hay', () => {
  const { registro } = normalizarRegistro({ negocio: { nombre: 'X' }, productos: [1, 2, 3, 4, 5].map((i) => ({ nombre: `P${i}`, precioManual: 10 })) });
  const spec = specCartel(menuPublico(registro).menu);
  assert.equal(spec.lineas.length, 3);
  assert.equal(spec.mas, 2);
});

test('tarjeta ya no se ofrece, pero los menús que la tenían no cambian solos', () => {
  assert.ok(!PAGOS.includes('tarjeta'));
  assert.deepEqual(normalizarRegistro({ pedido: { pagos: ['efectivo', 'tarjeta'] } }).registro.pedido.pagos, ['efectivo', 'tarjeta']);
});

test('lo que impide publicar dice dónde se arregla', () => {
  const { registro } = normalizarRegistro(PRESETS.hamburguesas);
  assert.deepEqual(bloqueosPublicar(registro).map((b) => b.campo), ['pedido.contacto', 'productos.1.precioManual']);
  assert.deepEqual(bloqueosPublicar(registro, { ejemplo: true }).map((b) => b.campo), ['productos.1.precioManual']);
});

test('CLABE: detecta un dígito mal copiado y reconoce el banco', () => {
  assert.ok(clabeValida('0321 8000 0118 3597 19'));
  assert.ok(!clabeValida('032180000118359718'));
  assert.ok(!clabeValida('12345'));
  assert.equal(bancoDeClabe('012180'), 'BBVA');
  assert.equal(bancoDeClabe('999'), '');
});

test('un relleno puede costar menos, pero nunca queda en cero ni negativo', () => {
  const { registro } = normalizarRegistro({ negocio: { nombre: 'X' }, productos: [{ nombre: 'Gordita', precioManual: 25, opciones: [{ nombre: 'Frijol', precioExtra: -5 }, { nombre: 'Error', precioExtra: -40 }] }] });
  assert.deepEqual(menuPublico(registro).menu.productos[0].opciones.map((o) => o.precioExtra), [-5, 0]);
});

test('un nombre largo se corta en palabra completa, hasta 60 caracteres', () => {
  const reg = structuredClone(PRESETS.pozole);
  reg.productos[0].nombre = 'Rosca de Reyes de tres leches con nueces y arándanos';
  assert.equal(normalizarRegistro(reg).registro.productos[0].nombre, 'Rosca de Reyes de tres leches con nueces y arándanos');
  reg.productos[0].nombre = 'Rosca de Reyes de tres leches con nueces, arándanos y chispas de chocolate';
  const n = normalizarRegistro(reg).registro.productos[0].nombre;
  assert.ok(n.length <= 60);
  assert.equal(n, 'Rosca de Reyes de tres leches con nueces, arándanos');
});
