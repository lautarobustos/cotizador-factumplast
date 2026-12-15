const express = require('express');
const tarifas = require('./precios.json');

// ---------------------------------------------------------------------------
// Configuración (se puede cambiar con variables de entorno sin tocar código)
// ---------------------------------------------------------------------------
// Lo que bonifica Factumplast sobre la tarifa de "Destinos Interior", por tanque.
const BONIFICACION = Number(process.env.BONIFICACION ?? 15000);
const DIAS_MIN = Number(process.env.DIAS_MIN ?? 7);
const DIAS_MAX = Number(process.env.DIAS_MAX ?? 10);
// Tiene que coincidir con el código de la opción creada en el carrier de Tiendanube.
const CODIGO_OPCION = process.env.CODIGO_OPCION || 'FLETE_FACTUMPLAST';
const NOMBRE_ENVIO = process.env.NOMBRE_ENVIO || 'Flecha Carga / Buspack';

const app = express();
app.use(express.json({ limit: '1mb' }));

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------
function sumarDiasHabiles(fechaInicio, diasASumar) {
  const fecha = new Date(fechaInicio);
  let agregados = 0;
  while (agregados < diasASumar) {
    fecha.setDate(fecha.getDate() + 1);
    const dia = fecha.getDay(); // 0 domingo, 6 sábado
    if (dia !== 0 && dia !== 6) agregados++;
  }
  return fecha;
}

// "B1870ABC", "1870", "c1425" -> "1870"
function normalizarCP(raw) {
  const match = String(raw || '').match(/\d{4}/);
  return match ? match[0] : '';
}

// Saca la capacidad en litros del producto. El problema del cotizador viejo era
// que usaba el peso en kg (un tanque de 1000 L pesa ~30 kg) como si fueran litros,
// así que todo caía en el tramo más barato. Ahora se lee del nombre o del SKU.
function capacidadDelItem(item) {
  const textos = [item.name, item.sku, item.variant_name].filter(Boolean).map(String);
  for (const texto of textos) {
    const t = texto.replace(/\./g, '');
    const m = t.match(/(\d{3,4})\s*(?:l\b|lt|lts|litro|litros)/i);
    if (m) return m[1];
  }
  return null;
}

function precioPara(tarifaDestino, capacidad) {
  if (!capacidad) return null;
  const precio = tarifaDestino.tarifas[String(capacidad)];
  if (!precio) return null; // capacidad que no lleva esta empresa a ese destino (ej. 2000 L)
  return Math.max(precio - BONIFICACION, 0);
}

function cotizar(body) {
  const { destination, items } = body || {};
  const cp = normalizarCP(destination?.postal_code);
  const tarifaDestino = tarifas[cp];
  if (!tarifaDestino) return { motivo: `CP ${cp || '(vacío)'} sin tarifa al interior`, rates: [] };

  const lista = Array.isArray(items) ? items : [];
  if (lista.length === 0) return { motivo: 'carrito vacío', rates: [] };

  let total = 0;
  for (const item of lista) {
    const capacidad = capacidadDelItem(item);
    const precio = precioPara(tarifaDestino, capacidad);
    if (precio === null) {
      return {
        motivo: `no se puede cotizar "${item.name}" (capacidad ${capacidad || 'no detectada'}) a CP ${cp}`,
        rates: [],
      };
    }
    const cantidad = parseInt(item.quantity, 10) || 1;
    total += precio * cantidad;
  }

  const hoy = new Date();
  const etiqueta = `${tarifaDestino.provincia} (${tarifaDestino.localidad})`;

  return {
    rates: [
      {
        name: `${NOMBRE_ENVIO} - ${etiqueta}`,
        code: CODIGO_OPCION,
        price: total,
        price_merchant: total,
        currency: 'ARS',
        type: 'ship',
        min_delivery_date: sumarDiasHabiles(hoy, DIAS_MIN).toISOString(),
        max_delivery_date: sumarDiasHabiles(hoy, DIAS_MAX).toISOString(),
        phone_required: true,
        reference: `CP ${cp}`,
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------
app.post('/cotizar-envio', (req, res) => {
  try {
    const resultado = cotizar(req.body);
    if (resultado.motivo) console.log('Sin tarifa:', resultado.motivo);
    else console.log('Cotizado:', JSON.stringify(resultado.rates[0]));
    return res.status(200).json({ rates: resultado.rates });
  } catch (error) {
    console.error('Error al cotizar envío:', error);
    // 200 con lista vacía: Tiendanube no cuenta esto como caída del servicio.
    return res.status(200).json({ rates: [] });
  }
});

// Para probar desde el navegador: /cotizar?cp=8324&litros=1000&cantidad=1
app.get('/cotizar', (req, res) => {
  const litros = String(req.query.litros || '');
  const resultado = cotizar({
    destination: { postal_code: req.query.cp },
    items: [{ name: `Tanque ${litros} Litros`, quantity: req.query.cantidad || 1 }],
  });
  res.json(resultado);
});

// Para mantener el servidor despierto (UptimeRobot / cron-job.org) y chequear que anda.
app.get('/', (req, res) => res.send('Cotizador Factumplast OK'));
app.get('/health', (req, res) => res.json({ ok: true, destinos: Object.keys(tarifas).length }));

// Webhooks de privacidad requeridos por Tiendanube
app.post('/webhook/store-redact', (req, res) => res.sendStatus(200));
app.post('/webhook/customers-redact', (req, res) => res.sendStatus(200));
app.post('/webhook/customers-data', (req, res) => res.sendStatus(200));

if (require.main === module) {
  const PORT = process.env.PORT || 10000;
  app.listen(PORT, () => console.log(`Servidor activo en el puerto ${PORT}`));
}

module.exports = { app, cotizar, capacidadDelItem, normalizarCP };
