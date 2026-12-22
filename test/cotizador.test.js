const test = require('node:test');
const assert = require('node:assert');
const { cotizar, capacidadDelItem, normalizarCP } = require('../index.js');

const item = (name, quantity = 1, extra = {}) => ({ name, quantity, grams: 30000, ...extra });
const pedido = (cp, items) => ({ destination: { postal_code: cp }, items });

test('detecta litros del nombre', () => {
  assert.strictEqual(capacidadDelItem(item('Tanque de Agua 1000 Litros - Premium Tricapa')), '1000');
  assert.strictEqual(capacidadDelItem(item('Tanque de Agua 500 Litros SLIM Deluxe Cuatricapa')), '500');
  assert.strictEqual(capacidadDelItem({ name: 'Tanque', sku: 'TQ-750L-BEIGE' }), '750');
  assert.strictEqual(capacidadDelItem({ name: 'Tanque 1.200 lts' }), '1200');
  assert.strictEqual(capacidadDelItem({ name: 'Flotante' }), null);
});

test('normaliza CP', () => {
  assert.strictEqual(normalizarCP('R8324ABC'), '8324');
  assert.strictEqual(normalizarCP(8324), '8324');
});

test('Cipolletti 1200 L = tarifa con descuento de la hoja ME1', () => {
  const r = cotizar(pedido('8324', [item('Tanque de Agua 1200 Litros Estándar Bicapa')]));
  assert.strictEqual(r.rates[0].price, 81570);
  assert.strictEqual(r.rates[0].code, 'FLETE_FACTUMPLAST');
  assert.match(r.rates[0].name, /Flecha Carga \/ Buspack - RIO NEGRO \(CIPOLLETTI\)/);
});

test('9 de Julio: 400 L, 550 L y 2 x 1000 L (un precio por tamaño)', () => {
  const r = cotizar(pedido('6500', [
    item('Tanque de Agua 400 Litros Premium Tricapa'),
    item('Tanque de Agua 550 Litros Premium Tricapa'),
    item('Tanque de Agua 1000 Litros Deluxe Cuatricapa', 2),
  ]));
  assert.strictEqual(r.rates[0].price, 24104 + 29004 + 2 * 53506);
});

test('rangos de CP: 5016 (barrio de Córdoba capital) cotiza como Córdoba', () => {
  const r = cotizar(pedido('X5016ABC', [item('Tanque 1000 Litros')]));
  assert.strictEqual(r.rates[0].price, 53506);
  assert.match(r.rates[0].name, /CORDOBA/);
});

test('CABA es gratis y llega en 1 día hábil', () => {
  const r = cotizar(pedido('C1406', [item('Tanque 1000 Litros', 2)]));
  assert.strictEqual(r.rates[0].price, 0);
  assert.match(r.rates[0].name, /^Flete Factumplast - CAPITAL FEDERAL$/);
  const dias = (new Date(r.rates[0].max_delivery_date) - new Date()) / 86400000;
  assert.ok(dias <= 4.1, `llega en ${dias} días`);
});

test('GBA cobra según distancia (Burzaco, 25,4 km: $5.000 por tanque)', () => {
  assert.strictEqual(cotizar(pedido('1852', [item('Tanque 500 Litros')])).rates[0].price, 5000);
  assert.strictEqual(cotizar(pedido('1824', [item('Tanque 500 Litros')])).rates[0].price, 0);
});

test('CP sin tarifa o producto sin litros no devuelve opción', () => {
  assert.deepStrictEqual(cotizar(pedido('7220', [item('Tanque 1000 Litros')])).rates, []); // Monte, fuera de cobertura
  assert.deepStrictEqual(cotizar(pedido('8324', [item('Producto sin litros')])).rates, []);
});

test('cobro por pedido: un solo envío, el del tanque más caro', () => {
  const datos = require('../lib/datos');
  const antes = datos.config().envios.amba.cobro;
  datos.config().envios.amba.cobro = 'por_pedido';
  try {
    const r = cotizar(pedido('1852', [item('Tanque 1000 Litros', 2), item('Tanque 300 Litros')]));
    assert.strictEqual(r.rates[0].price, 5000);
  } finally { datos.config().envios.amba.cobro = antes; }
});

test('GBA sale como Flete Factumplast, nunca como Flecha', () => {
  const r = cotizar(pedido('1852', [item('Tanque 1000 Litros')]));
  assert.strictEqual(r.rates[0].name, 'Flete Factumplast - BURZACO');
});

test('2000 L cotiza igual que 1200 L (tamaño grande)', () => {
  const precio = (cp, n) => cotizar(pedido(cp, [item(n)])).rates[0].price;
  assert.strictEqual(precio('8324', 'Tanque de Agua 2000 Litros Cuatricapa'), precio('8324', 'Tanque 1200 Litros'));
  assert.strictEqual(precio('5016', 'Tanque 2.000 lts'), 53506);
  assert.strictEqual(precio('1852', 'Tanque 2000 Litros'), 5000);
});

test('accesorios con un tanque no suman al envío', () => {
  const tanque = item('Tanque de Agua 1000 Litros - Premium Tricapa');
  const solo = cotizar(pedido('5000', [tanque])).rates[0].price;
  const conAccesorios = cotizar(pedido('5000', [
    item('Base Grande', 2), item('Flotante varilla acero'), item('Tapa con aro'), tanque,
  ]));
  assert.strictEqual(conAccesorios.rates[0].price, solo);
});

test('accesorios solos pagan una vez la tarifa del tamaño chico', () => {
  const chico = cotizar(pedido('5000', [item('Tanque de Agua 400 Litros Estándar Bicapa')])).rates[0].price;
  assert.strictEqual(cotizar(pedido('5000', [item('Base Chica', 2), item('Flotante varilla acero')])).rates[0].price, chico);
  assert.strictEqual(cotizar(pedido('1426', [item('Base Grande')])).rates[0].price, 0);
});

test('una base que nombra litros es accesorio y un combo es tanque', () => {
  const chico = cotizar(pedido('5000', [item('Tanque 400 Litros')])).rates[0].price;
  const grande = cotizar(pedido('5000', [item('Tanque 1000 Litros')])).rates[0].price;
  assert.strictEqual(cotizar(pedido('5000', [item('Base para tanque de 1000 litros')])).rates[0].price, chico);
  assert.strictEqual(cotizar(pedido('5000', [item('Tanque 1000 Litros + Base Grande')])).rates[0].price, grande);
});
