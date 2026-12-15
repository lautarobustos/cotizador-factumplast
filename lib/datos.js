// Tarifas y configuración del cotizador. Viven en memoria y se guardan en
// tarifas.json / config.json del repo (ver lib/github.js), así sobreviven a los
// reinicios de Render, que no tiene disco permanente en el plan gratis.
//
// tarifas.json es una lista de zonas: un rango de códigos postales con su precio
// por tamaño de tanque (los mismos tramos de peso que "Tarifas ME1" de Mercado Libre).
// Los precios ya tienen el descuento aplicado: es lo que paga el cliente.
// Precio vacío (null) = no llegamos con ese tamaño. Precio 0 = envío gratis.
const fs = require('fs');
const path = require('path');

const RAIZ = path.join(__dirname, '..');
const ARCHIVO_TARIFAS = 'tarifas.json';
const ARCHIVO_CONFIG = 'config.json';
const GRUPOS = ['chico', 'mediano', 'grande'];
const TIPOS = ['amba', 'interior'];
// por_tanque: se suma el envío de cada tanque. por_pedido: se cobra una vez, el del tanque más caro.
const COBROS = ['por_tanque', 'por_pedido'];

const CONFIG_BASE = {
  grupos: {
    chico: { nombre: 'Chico (0 a 15 kg)', peso_min: 0, peso_max: 15, litros: ['300', '400'] },
    mediano: { nombre: 'Mediano (16 a 20 kg)', peso_min: 16, peso_max: 20, litros: ['500', '550'] },
    grande: { nombre: 'Grande (21 a 25 kg)', peso_min: 21, peso_max: 25, litros: ['750', '1000', '1100', '1200'] },
  },
  envios: {
    amba: { nombre: 'Envío Factumplast CABA y GBA', dias_min: 1, dias_max: 1, cobro: 'por_tanque' },
    interior: { nombre: 'Flecha Carga / Buspack', dias_min: 3, dias_max: 7, cobro: 'por_tanque' },
  },
};

function leerJSON(nombre) {
  const archivo = path.join(RAIZ, nombre);
  return fs.existsSync(archivo) ? JSON.parse(fs.readFileSync(archivo, 'utf8')) : null;
}

// config.json viejo (antes de las zonas) tenía nombre_envio y días del interior: se respetan.
function configInicial() {
  const c = JSON.parse(JSON.stringify(CONFIG_BASE));
  const guardada = leerJSON(ARCHIVO_CONFIG) || {};
  if (guardada.grupos) Object.assign(c.grupos, guardada.grupos);
  if (guardada.envios) for (const t of TIPOS) Object.assign(c.envios[t], guardada.envios[t] || {});
  if (guardada.nombre_envio) c.envios.interior.nombre = guardada.nombre_envio;
  if (guardada.dias_min !== undefined) c.envios.interior.dias_min = guardada.dias_min;
  if (guardada.dias_max !== undefined) c.envios.interior.dias_max = guardada.dias_max;
  return c;
}

const entero = (v) => Number.isInteger(v) && v >= 0;

// Revisa lo que manda el administrador. Devuelve { error } o { zonas, config } limpios.
function validar(entrada) {
  const z = entrada?.zonas, c = entrada?.config;
  if (!Array.isArray(z) || !c || typeof c !== 'object') return { error: 'Faltan zonas o configuración' };

  const nc = { grupos: {}, envios: {} };
  const litrosUsados = new Set();
  for (const g of GRUPOS) {
    const x = c.grupos?.[g];
    if (!x) return { error: `Falta el tamaño "${g}"` };
    const litros = [...new Set((x.litros || []).map(String))].sort((a, b) => a - b);
    if (litros.some((l) => !/^\d{2,5}$/.test(l))) return { error: `Litros inválidos en ${x.nombre || g}` };
    for (const l of litros) {
      if (litrosUsados.has(l)) return { error: `El tanque de ${l} L está en dos tamaños` };
      litrosUsados.add(l);
    }
    const peso_min = Number(x.peso_min), peso_max = Number(x.peso_max);
    if (!entero(peso_min) || !entero(peso_max) || peso_min > peso_max) return { error: `Revisá los kilos de ${x.nombre || g}` };
    nc.grupos[g] = { nombre: String(x.nombre || g).trim(), peso_min, peso_max, litros };
  }
  for (const t of TIPOS) {
    const x = c.envios?.[t];
    const e = { nombre: String(x?.nombre || '').trim(), dias_min: Number(x?.dias_min), dias_max: Number(x?.dias_max), cobro: x?.cobro || 'por_tanque' };
    if (!COBROS.includes(e.cobro)) return { error: 'Forma de cobro inválida' };
    if (!e.nombre) return { error: `Falta el nombre del envío ${t === 'amba' ? 'CABA y GBA' : 'al interior'}` };
    if (!entero(e.dias_min) || !entero(e.dias_max) || e.dias_min > e.dias_max) return { error: `Revisá los días de entrega ${t === 'amba' ? 'CABA y GBA' : 'al interior'}` };
    nc.envios[t] = e;
  }

  const nz = [];
  for (const x of z) {
    const desde = String(x?.desde || '').trim(), hasta = String(x?.hasta || x?.desde || '').trim();
    const nombre = `${x?.localidad || ''} (CP ${desde || '?'})`;
    if (!/^\d{4}$/.test(desde) || !/^\d{4}$/.test(hasta)) return { error: `CP inválido en ${nombre}: tienen que ser 4 números` };
    if (Number(hasta) < Number(desde)) return { error: `En ${nombre} el "CP hasta" es menor que el "CP desde"` };
    const provincia = String(x.provincia || '').trim().toUpperCase();
    const localidad = String(x.localidad || '').trim().toUpperCase();
    if (!provincia || !localidad) return { error: `Al CP ${desde} le falta provincia o localidad` };
    if (!TIPOS.includes(x.tipo)) return { error: `Zona inválida en ${nombre}` };
    const precios = {};
    for (const g of GRUPOS) {
      const p = x.precios?.[g];
      if (p === null || p === undefined || p === '') { precios[g] = null; continue; }
      if (!entero(Number(p))) return { error: `Precio inválido en ${nombre}, ${nc.grupos[g].nombre}` };
      precios[g] = Number(p);
    }
    const plazo = entero(Number(x.plazo)) && x.plazo !== '' && x.plazo !== null ? Number(x.plazo) : (x.tipo === 'amba' ? 1 : 4);
    nz.push({ desde, hasta, provincia, localidad, tipo: x.tipo, plazo, precios });
  }
  nz.sort((a, b) => a.desde - b.desde);
  for (let i = 1; i < nz.length; i++) {
    if (Number(nz[i].desde) <= Number(nz[i - 1].hasta)) {
      return { error: `Se pisan los CP de ${nz[i - 1].localidad} (${nz[i - 1].desde}–${nz[i - 1].hasta}) y ${nz[i].localidad} (${nz[i].desde}–${nz[i].hasta})` };
    }
  }
  return { zonas: nz, config: nc };
}

// Una zona por línea: el archivo queda corto y los cambios se leen fácil en GitHub.
function serializarZonas(zonas) {
  return '[\n' + zonas.map((z) => '  ' + JSON.stringify(z)).join(',\n') + '\n]\n';
}

let zonas = leerJSON(ARCHIVO_TARIFAS) || [];
let config = configInicial();

function buscarZona(cp) {
  const n = Number(cp);
  return zonas.find((z) => Number(z.desde) <= n && n <= Number(z.hasta)) || null;
}

function grupoDeLitros(litros) {
  for (const g of GRUPOS) if (config.grupos[g].litros.includes(String(litros))) return g;
  return null;
}

module.exports = {
  zonas: () => zonas,
  config: () => config,
  reemplazar(nuevo) { zonas = nuevo.zonas; config = nuevo.config; },
  buscarZona,
  grupoDeLitros,
  validar,
  serializarZonas,
  GRUPOS,
  TIPOS,
  ARCHIVO_TARIFAS,
  ARCHIVO_CONFIG,
};
