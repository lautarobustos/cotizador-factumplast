# Cotizador de envíos al interior - Factumplast

Servicio que Tiendanube llama en el checkout (`POST /cotizar-envio`) para cotizar el envío al interior.

- Tarifas: pestaña "Destinos Interior" de la planilla Factumplast, guardadas en `precios.json` por código postal y capacidad (300 a 1200 L).
- A cada tanque se le resta la bonificación de $15.000 (`BONIFICACION`).
- La capacidad se lee del nombre o SKU del producto ("1000 Litros", "750L").
- Si el CP no está en la planilla, o la capacidad no tiene precio (ej. 2000 L), no se ofrece el envío.

## Probar
- `npm test`
- `GET /cotizar?cp=8324&litros=1000` devuelve la cotización.
- `GET /health` sirve para un monitor que mantenga despierto el servidor (Render gratis se duerme y Tiendanube corta a los 5 segundos).

## Actualizar precios
Descargar la pestaña "Destinos Interior" como CSV y correr `npm run actualizar-precios -- archivo.csv`.

## Variables de entorno opcionales
`BONIFICACION` (15000), `DIAS_MIN` (3), `DIAS_MAX` (5), en días hábiles, `CODIGO_OPCION` (FLETE_FACTUMPLAST, tiene que coincidir con la opción del carrier en Tiendanube), `NOMBRE_ENVIO`.
