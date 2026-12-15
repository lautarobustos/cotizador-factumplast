const test = require('node:test');
const assert = require('node:assert');

process.env.ADMIN_PASSWORD = 'clave-de-prueba';
process.env.GITHUB_TOKEN = 'token-falso';

// Simula la API de GitHub para no tocar el repo real.
const llamadas = [];
const fetchReal = global.fetch;
global.fetch = async (url, opciones = {}) => {
  if (!String(url).startsWith('https://api.github.com')) return fetchReal(url, opciones);
  llamadas.push({ url: String(url), metodo: opciones.method, cuerpo: opciones.body ? JSON.parse(opciones.body) : null });
  const r = (d) => new Response(JSON.stringify(d), { status: 200 });
  if (url.includes('/git/ref/heads/')) return r({ object: { sha: 'padre' } });
  if (url.includes('/git/commits/padre')) return r({ tree: { sha: 'arbol-viejo' } });
  if (url.endsWith('/git/trees')) return r({ sha: 'arbol-nuevo' });
  if (url.endsWith('/git/commits')) return r({ sha: 'nuevo', html_url: 'https://github.com/x/y/commit/nuevo' });
  if (url.includes('/git/refs/heads/')) return r({});
  return new Response('{}', { status: 404 });
};

const { app, cotizar } = require('../index.js');
const datos = require('../lib/datos');

let base, servidor;
test.before(async () => {
  servidor = app.listen(0);
  await new Promise((ok) => servidor.once('listening', ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
test.after(() => servidor.close());

const pedir = (ruta, opciones = {}) => fetchReal(base + ruta, {
  ...opciones,
  headers: { 'Content-Type': 'application/json', ...(opciones.headers || {}) },
  body: opciones.body ? JSON.stringify(opciones.body) : undefined,
});

async function entrar() {
  const r = await pedir('/admin/login', { method: 'POST', body: { password: 'clave-de-prueba' } });
  assert.strictEqual(r.status, 200);
  return r.headers.get('set-cookie').split(';')[0];
}

test('sin sesión no se ven ni se cambian tarifas', async () => {
  assert.strictEqual((await pedir('/admin/api/datos')).status, 401);
  assert.strictEqual((await pedir('/admin/api/datos', { method: 'PUT', body: {} })).status, 401);
  const html = await (await pedir('/admin')).text();
  assert.match(html, /Contraseña/);
});

test('contraseña incorrecta no entra', async () => {
  const r = await pedir('/admin/login', { method: 'POST', body: { password: 'otra' } });
  assert.strictEqual(r.status, 401);
});

test('con sesión lee tarifas y configuración', async () => {
  const cookie = await entrar();
  const d = await (await pedir('/admin/api/datos', { headers: { cookie } })).json();
  assert.strictEqual(d.tarifas['8324'].localidad, 'CIPOLLETTI');
  assert.strictEqual(d.config.bonificacion, 15000);
  assert.strictEqual(d.guarda_en_github, true);
});

test('valida antes de guardar', async () => {
  const cookie = await entrar();
  const r = await pedir('/admin/api/datos', { method: 'PUT', headers: { cookie }, body: {
    tarifas: { '83A4': { provincia: 'X', localidad: 'Y', tarifas: {} } }, config: datos.config(),
  } });
  assert.strictEqual(r.status, 400);
  assert.match((await r.json()).error, /CP inválido/);
  assert.strictEqual(llamadas.length, 0);
});

test('guardar sube los dos archivos en un commit y el checkout usa lo nuevo', async () => {
  const cookie = await entrar();
  const { tarifas, config } = await (await pedir('/admin/api/datos', { headers: { cookie } })).json();
  tarifas['8324'].tarifas['1200'] = 120000;
  tarifas['9999'] = { provincia: 'tierra del fuego', localidad: 'prueba', tarifas: { '1000': 200000, '1200': '' } };
  config.bonificacion = 20000;
  config.capacidades.push('2000');
  tarifas['8324'].tarifas['2000'] = 150000;

  const r = await pedir('/admin/api/datos', { method: 'PUT', headers: { cookie }, body: { tarifas, config, nota: 'aumento diciembre' } });
  assert.strictEqual(r.status, 200, await r.clone().text());

  const arbol = llamadas.find((l) => l.url.endsWith('/git/trees')).cuerpo;
  assert.deepStrictEqual(arbol.tree.map((x) => x.path).sort(), ['config.json', 'precios.json']);
  const guardado = JSON.parse(arbol.tree.find((x) => x.path === 'precios.json').content);
  assert.deepStrictEqual(guardado['9999'], { provincia: 'TIERRA DEL FUEGO', localidad: 'PRUEBA', tarifas: { '1000': 200000 } });
  assert.match(llamadas.find((l) => l.url.endsWith('/git/commits')).cuerpo.message, /aumento diciembre/);

  const item = (name) => ({ destination: { postal_code: '8324' }, items: [{ name, quantity: 1 }] });
  assert.strictEqual(cotizar(item('Tanque 1200 Litros')).rates[0].price, 100000);
  assert.strictEqual(cotizar(item('Tanque 2000 Litros Cuatricapa')).rates[0].price, 130000);
});
