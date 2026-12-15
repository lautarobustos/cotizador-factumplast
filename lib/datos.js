// Tarifas y configuración del cotizador. Viven en memoria y se guardan en
// precios.json / config.json del repo (ver lib/github.js), así sobreviven a los
// reinicios de Render, que no tiene disco permanente en el plan gratis.
const fs = require('fs');
const path = require('path');

const RAIZ = path.join(__dirname, '..');
const ARCHIVO_TARIFAS = 'precios.json';
const ARCHIVO_CONFIG = 'config.json';

// Orden de precedencia: valores por defecto < variables de entorno < config.json
// (config.json lo escribe el administrador; mientras no exista, todo sigue igual que antes).
function configInicial() {
  const base = {
    bonificacion: Number(process.env.BONIFICACION ?? 15000),
    dias_min: Number(process.env.DIAS_MIN ?? 3),
    dias_max: Number(process.env.DIAS_MAX ?? 5),
    nombre_envio: process.env.NOMBRE_ENVIO || 'Flecha Carga / Buspack',
    capacidades: ['300', '400', '500', '550', '750', '1000', '1100', '1200'],
  };
  const archivo = path.join(RAIZ, ARCHIVO_CONFIG);
  if (fs.existsSync(archivo)) Object.assign(base, JSON.parse(fs.readFileSync(archivo, 'utf8')));
  return base;
}

let tarifas = JSON.parse(fs.readFileSync(path.join(RAIZ, ARCHIVO_TARIFAS), 'utf8'));
let config = configInicial();

const entero = (v) => Number.isInteger(v) && v >= 0;

// Revisa lo que manda el administrador. Devuelve { error } o { tarifas, config } limpios.
function validar(entrada) {
  const t = entrada?.tarifas, c = entrada?.config;
  if (!t || typeof t !== 'object' || !c || typeof c !== 'object') return { error: 'Faltan tarifas o configuración' };

  const capacidades = [...new Set((c.capacidades || []).map(String))];
  if (capacidades.length === 0 || capacidades.some((x) => !/^\d{2,5}$/.test(x))) return { error: 'Capacidades inválidas' };
  capacidades.sort((a, b) => a - b);
  const nc = {
    bonificacion: Number(c.bonificacion),
    dias_min: Number(c.dias_min),
    dias_max: Number(c.dias_max),
    nombre_envio: String(c.nombre_envio || '').trim(),
    capacidades,
  };
  if (!entero(nc.bonificacion)) return { error: 'La bonificación tiene que ser un número entero' };
  if (!entero(nc.dias_min) || !entero(nc.dias_max) || nc.dias_min > nc.dias_max) return { error: 'Revisá los días de entrega' };
  if (!nc.nombre_envio) return { error: 'Falta el nombre del envío' };

  const nt = {};
  for (const [cp, d] of Object.entries(t)) {
    if (!/^\d{4}$/.test(cp)) return { error: `CP inválido: "${cp}" (tienen que ser 4 números)` };
    const provincia = String(d?.provincia || '').trim().toUpperCase();
    const localidad = String(d?.localidad || '').trim().toUpperCase();
    if (!provincia || !localidad) return { error: `Al CP ${cp} le falta provincia o localidad` };
    const precios = {};
    for (const [litros, precio] of Object.entries(d.tarifas || {})) {
      if (precio === null || precio === '' || precio === 0) continue; // vacío = no llegamos con esa capacidad
      if (!capacidades.includes(String(litros))) continue;
      if (!entero(Number(precio))) return { error: `Precio inválido en CP ${cp}, ${litros} L` };
      precios[litros] = Number(precio);
    }
    nt[cp] = { provincia, localidad, tarifas: precios };
  }
  return { tarifas: nt, config: nc };
}

module.exports = {
  tarifas: () => tarifas,
  config: () => config,
  reemplazar(nuevo) { tarifas = nuevo.tarifas; config = nuevo.config; },
  validar,
  ARCHIVO_TARIFAS,
  ARCHIVO_CONFIG,
};
