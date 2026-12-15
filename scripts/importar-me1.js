// Regenera tarifas.json desde la pestaña "Tarifas ME1" (formato de Mercado Libre).
// Lo más simple es hacerlo desde /admin > Tarifas > Importar ME1. Por consola:
//   node scripts/importar-me1.js "ruta/al/archivo.csv"
// Mantiene provincia, localidad y zona (CABA y GBA / Interior) de tarifas.json.
const fs = require('fs');
const path = require('path');
const datos = require('../lib/datos');

function parseCSV(texto) {
  const filas = [];
  let fila = [], campo = '', comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comillas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (c === '"') comillas = false;
      else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === ',') { fila.push(campo); campo = ''; }
    else if (c === '\n') { fila.push(campo); filas.push(fila); fila = []; campo = ''; }
    else if (c !== '\r') campo += c;
  }
  if (campo || fila.length) { fila.push(campo); filas.push(fila); }
  return filas;
}

const archivo = process.argv[2];
if (!archivo) { console.error('Falta la ruta del CSV'); process.exit(1); }
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();
const [enc, ...filas] = parseCSV(fs.readFileSync(archivo, 'utf8').replace(/^﻿/, ''));
const col = (n) => enc.findIndex((h) => norm(h).startsWith(n));
const iIni = col('CP INICIO'), iFin = col('CP FIN'), iPmax = col('PESO MAX'), iVal = col('VALOR FLETE'), iPlazo = col('PLAZO');
if ([iIni, iFin, iPmax, iVal].some((i) => i < 0)) { console.error('No encuentro CP Inicio, CP Fin, Peso Máximo o Valor Flete Peso'); process.exit(1); }

const config = datos.config();
const numero = (s) => { const d = String(s ?? '').replace(/\D/g, ''); return d === '' ? null : Number(d); };
const grupoPorPeso = (kg) => datos.GRUPOS.find((g) => config.grupos[g].peso_min <= kg && kg <= config.grupos[g].peso_max);
const porRango = new Map();
for (const f of filas) {
  const desde = (String(f[iIni] || '').match(/\d{4}/) || [])[0];
  if (!desde) continue;
  const hasta = (String(f[iFin] || '').match(/\d{4}/) || [])[0] || desde;
  const g = grupoPorPeso(numero(f[iPmax]) ?? -1);
  if (!g) continue;
  const k = `${desde}-${hasta}`;
  if (!porRango.has(k)) porRango.set(k, { desde, hasta, plazo: iPlazo >= 0 ? numero(f[iPlazo]) : null, precios: { chico: null, mediano: null, grande: null } });
  porRango.get(k).precios[g] = numero(f[iVal]);
}

const sinNombre = [];
const zonas = [...porRango.values()].sort((a, b) => a.desde - b.desde).map((r) => {
  const ant = datos.zonas().find((z) => z.desde === r.desde) || datos.buscarZona(r.desde);
  const caba = Number(r.desde) >= 1000 && Number(r.hasta) <= 1499;
  const z = {
    ...r,
    provincia: ant?.provincia || (caba ? 'CABA' : ''),
    localidad: ant?.localidad || (caba ? 'CAPITAL FEDERAL' : ''),
    tipo: ant?.tipo || (r.plazo !== null && r.plazo <= 1 ? 'amba' : 'interior'),
  };
  if (!z.localidad) { sinNombre.push(r.desde); z.provincia = z.provincia || 'SIN DATO'; z.localidad = 'CP ' + r.desde; }
  return z;
});
const juntas = [];
for (const z of zonas) {
  const p = juntas[juntas.length - 1];
  if (p && p.provincia === 'CABA' && z.provincia === 'CABA' && Number(z.desde) === Number(p.hasta) + 1 && JSON.stringify(p.precios) === JSON.stringify(z.precios)) p.hasta = z.hasta;
  else juntas.push(z);
}
const v = datos.validar({ zonas: juntas, config });
if (v.error) { console.error(v.error); process.exit(1); }
fs.writeFileSync(path.join(__dirname, '..', datos.ARCHIVO_TARIFAS), datos.serializarZonas(v.zonas));
console.log(`tarifas.json actualizado: ${v.zonas.length} zonas`);
if (sinNombre.length) console.log(`Sin nombre de localidad (quedaron como "CP ####"): ${sinNombre.join(', ')}`);
