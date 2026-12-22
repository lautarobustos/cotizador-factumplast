const path = require('path');
const express = require('express');
const datos = require('./lib/datos');
const github = require('./lib/github');
const auth = require('./lib/auth');

// ---------------------------------------------------------------------------
// Configuración
// ---------------------------------------------------------------------------
// Tarifas por zona, tamaños, días de entrega y nombres del envío se editan desde /admin
// (lib/datos.js). El código de la opción queda fijo: tiene que coincidir con la
// opción creada en el carrier de Tiendanube.
const CODIGO_OPCION = process.env.CODIGO_OPCION || 'FLETE_FACTUMPLAST';

const app = express();
app.set('trust proxy', 1); // Render está detrás de un proxy (para req.secure y req.ip)
app.use(express.json({ limit: '5mb' }));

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

// Bases, flotantes y tapas. Se miran por el principio del nombre para que un combo
// ("Tanque 1000 Litros + base") siga contando como tanque, y una base que nombre
// litros ("Base para tanque de 500 litros") no se cobre como si fuera uno.
function esAccesorio(item) {
  return /^\s*(base|flotante|tapa)s?\b/i.test(String(item.name || ''));
}

// Cotiza un carrito: suma el precio de la zona del CP para el tamaño de cada tanque.
// Los accesorios viajan gratis con un tanque; solos pagan una vez la tarifa del tamaño chico.
// Los precios de tarifas.json ya son los finales (con el descuento aplicado).
function cotizar(body) {
  const { destination, items } = body || {};
  const cp = normalizarCP(destination?.postal_code);
  const zona = cp ? datos.buscarZona(cp) : null;
  if (!zona) return { motivo: `CP ${cp || '(vacío)'} sin tarifa`, rates: [] };

  const lista = Array.isArray(items) ? items : [];
  if (lista.length === 0) return { motivo: 'carrito vacío', rates: [] };

  const envio = datos.config().envios[zona.tipo];
  const tanques = lista.filter((item) => !esAccesorio(item));
  let total = 0;
  if (tanques.length === 0) {
    total = zona.precios.chico;
    if (total === null || total === undefined) {
      return { motivo: `sin tarifa chica para accesorios a CP ${cp}`, rates: [] };
    }
  }
  for (const item of tanques) {
    const litros = capacidadDelItem(item);
    const grupo = litros ? datos.grupoDeLitros(litros) : null;
    const precio = grupo ? zona.precios[grupo] : null;
    if (precio === null || precio === undefined) {
      return {
        motivo: `no se puede cotizar "${item.name}" (capacidad ${litros || 'no detectada'}) a CP ${cp}`,
        rates: [],
      };
    }
    const cantidad = parseInt(item.quantity, 10) || 1;
    total = envio.cobro === 'por_pedido' ? Math.max(total, precio) : total + precio * cantidad;
  }

  const hoy = new Date();
  const etiqueta = zona.tipo === 'amba' ? zona.localidad : `${zona.provincia} (${zona.localidad})`;

  return {
    rates: [
      {
        name: `${envio.nombre} - ${etiqueta}`,
        code: CODIGO_OPCION,
        price: total,
        price_merchant: total,
        currency: 'ARS',
        type: 'ship',
        min_delivery_date: sumarDiasHabiles(hoy, envio.dias_min).toISOString(),
        max_delivery_date: sumarDiasHabiles(hoy, envio.dias_max).toISOString(),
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
app.get('/health', (req, res) => res.json({ ok: true, zonas: datos.zonas().length }));

// ---------------------------------------------------------------------------
// Administrador: /admin (tarifas, configuración y cotizador manual)
// ---------------------------------------------------------------------------
app.get('/admin', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(__dirname, 'public', auth.logueado(req) ? 'admin.html' : 'login.html'));
});
app.post('/admin/login', auth.login);
app.post('/admin/logout', auth.logout);

app.get('/admin/api/datos', auth.requerir, (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ zonas: datos.zonas(), config: datos.config(), guarda_en_github: github.configurado() });
});

app.put('/admin/api/datos', auth.requerir, async (req, res) => {
  const limpio = datos.validar(req.body);
  if (limpio.error) return res.status(400).json({ error: limpio.error });
  if (!github.configurado()) {
    return res.status(503).json({ error: 'Falta configurar GITHUB_TOKEN en Render: sin eso los cambios se perderían al reiniciar.' });
  }
  const nota = String(req.body.nota || '').trim().slice(0, 200);
  try {
    const url = await github.guardar({
      [datos.ARCHIVO_TARIFAS]: datos.serializarZonas(limpio.zonas),
      [datos.ARCHIVO_CONFIG]: JSON.stringify(limpio.config, null, 2) + '\n',
    }, `Tarifas actualizadas desde el administrador${nota ? `: ${nota}` : ''}`);
    datos.reemplazar(limpio); // el checkout usa las tarifas nuevas desde ya
    console.log('Tarifas guardadas:', url);
    res.json({ ok: true, commit: url, zonas: limpio.zonas.length });
  } catch (error) {
    console.error('Error al guardar en GitHub:', error);
    res.status(502).json({ error: `No se pudo guardar en GitHub (${error.message}). No se cambió nada.` });
  }
});

// Webhooks de privacidad requeridos por Tiendanube
app.post('/webhook/store-redact', (req, res) => res.sendStatus(200));
app.post('/webhook/customers-redact', (req, res) => res.sendStatus(200));
app.post('/webhook/customers-data', (req, res) => res.sendStatus(200));

if (require.main === module) {
  const PORT = process.env.PORT || 10000;
  app.listen(PORT, () => console.log(`Servidor activo en el puerto ${PORT}`));
}

module.exports = { app, cotizar, capacidadDelItem, normalizarCP };
