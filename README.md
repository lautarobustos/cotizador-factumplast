# Cotizador de envíos al interior - Factumplast

Servicio que Tiendanube llama en el checkout (`POST /cotizar-envio`) para cotizar el envío al interior.

- Tarifas: pestaña "Destinos Interior" de la planilla Factumplast, guardadas en `precios.json` por código postal y capacidad (300 a 1200 L).
- A cada tanque se le resta la bonificación de $15.000 (`BONIFICACION`).
- La capacidad se lee del nombre o SKU del producto ("1000 Litros", "750L").
- Si el CP no está en la planilla, o la capacidad no tiene precio (ej. 2000 L), no se ofrece el envío.

## Administrador (`/admin`)
Página para manejar el cotizador sin tocar código:
- **Cotizar envío**: buscás destino por CP o localidad, elegís tanques y cantidades, y te da lo que paga el cliente, lo que bonifica Factumplast, el plazo y un mensaje listo para copiar al cliente.
- **Tarifas**: tabla editable por destino y capacidad, agregar o quitar destinos, ajuste masivo por porcentaje (con redondeo), importar el CSV de "Destinos Interior" y exportar a CSV.
- **Ajustes**: bonificación por tanque, días de entrega, nombre del envío y capacidades (por ejemplo, sumar 2000 L).

"Guardar y publicar" valida todo, guarda `precios.json` y `config.json` en GitHub en un solo commit (Render vuelve a publicar solo) y el checkout usa los valores nuevos al instante.

Necesita dos variables de entorno en Render:
- `ADMIN_PASSWORD`: la contraseña para entrar. Sin ella el administrador queda apagado.
- `GITHUB_TOKEN`: token fine-grained de GitHub con acceso solo a este repo y permiso "Contents: Read and write". Sin él se puede cotizar pero no guardar.

Una vez que se guarda desde el administrador, `config.json` manda sobre las variables `BONIFICACION`, `DIAS_MIN`, `DIAS_MAX` y `NOMBRE_ENVIO`.

## Probar
- `npm test`
- `GET /cotizar?cp=8324&litros=1000` devuelve la cotización.
- `GET /health` sirve para un monitor que mantenga despierto el servidor (Render gratis se duerme y Tiendanube corta a los 5 segundos).

## Actualizar precios
Lo más simple es desde `/admin` > Tarifas > Importar CSV. Por consola sigue andando: descargar la pestaña "Destinos Interior" como CSV y correr `npm run actualizar-precios -- archivo.csv`.

## Variables de entorno opcionales
`BONIFICACION` (15000), `DIAS_MIN` (3), `DIAS_MAX` (5), en días hábiles, `CODIGO_OPCION` (FLETE_FACTUMPLAST, tiene que coincidir con la opción del carrier en Tiendanube), `NOMBRE_ENVIO`.
