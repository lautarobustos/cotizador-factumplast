// Regenera precios.json desde la pestaña "Destinos Interior" de la planilla Factumplast.
// Uso: en la planilla, Archivo > Descargar > CSV (con la pestaña "Destinos Interior" abierta)
//      node scripts/actualizar-precios.js "ruta/al/archivo.csv"
// Guarda las tarifas tal cual la planilla; la bonificación de $15.000 la resta index.js.
const fs = require('fs');
const path = require('path');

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
const [encabezado, ...filas] = parseCSV(fs.readFileSync(archivo, 'utf8'));
const col = (n) => encabezado.findIndex((h) => h.trim().toUpperCase() === n);
const iCP = col('CP'), iProv = col('PROVINCIA'), iDest = col('DESTINO');
const capacidades = encabezado
  .map((h, i) => ({ m: h.trim().match(/^(\d{3,4})\s*L$/i), i }))
  .filter((x) => x.m)
  .map((x) => ({ litros: x.m[1], i: x.i }));
if (iCP < 0 || capacidades.length === 0) { console.error('No encuentro las columnas CP / 300L...'); process.exit(1); }

const numero = (s) => { const d = String(s || '').replace(/\D/g, ''); return d ? Number(d) : null; };
const salida = {};
for (const f of filas) {
  const cp = (String(f[iCP] || '').match(/\d{4}/) || [])[0];
  if (!cp) continue;
  const t = {};
  for (const { litros, i } of capacidades) { const n = numero(f[i]); if (n) t[litros] = n; }
  if (Object.keys(t).length === 0) continue; // destino sin precio = "NO LLEGAMOS"
  if (salida[cp]) continue; // CP repetido: se queda con el primero
  salida[cp] = { provincia: (f[iProv] || '').trim(), localidad: (f[iDest] || '').trim(), tarifas: t };
}
fs.writeFileSync(path.join(__dirname, '..', 'precios.json'), JSON.stringify(salida, null, 2) + '\n');
console.log(`precios.json actualizado: ${Object.keys(salida).length} códigos postales`);
