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

test('Cipolletti 1200 L = planilla 101.570 - 15.000', () => {
  const r = cotizar(pedido('8324', [item('Tanque de Agua 1200 Litros Estándar Bicapa')]));
  assert.strictEqual(r.rates[0].price, 86570);
  assert.strictEqual(r.rates[0].code, 'FLETE_FACTUMPLAST');
});

test('9 de Julio: 400 L, 550 L y 2 x 1000 L', () => {
  const r = cotizar(pedido('6500', [
    item('Tanque de Agua 400 Litros Premium Tricapa'),
    item('Tanque de Agua 550 Litros Premium Tricapa'),
    item('Tanque de Agua 1000 Litros Deluxe Cuatricapa', 2),
  ]));
  assert.strictEqual(r.rates[0].price, (44104 - 15000) + (49004 - 15000) + 2 * (73506 - 15000));
});

test('CP sin tarifa o 2000 L no devuelve opción', () => {
  assert.deepStrictEqual(cotizar(pedido('1406', [item('Tanque 1000 Litros')])).rates, []);
  assert.deepStrictEqual(cotizar(pedido('8324', [item('Tanque de Agua 2000 Litros Cuatricapa')])).rates, []);
});
