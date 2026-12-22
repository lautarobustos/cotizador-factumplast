# Cotizador de envíos - Factumplast

Servicio que Tiendanube llama en el checkout (`POST /cotizar-envio`) para cotizar el envío de tanques a CABA, GBA y el interior.

- Tarifas: `tarifas.json`, una lista de zonas. Cada zona es un rango de códigos postales (por ejemplo 5000 a 5019, Córdoba capital) con un precio por tamaño de tanque.
- Tamaños (en `config.json`): chico 300/400 L, mediano 500/550 L y grande 750 a 2000 L. Son los mismos tramos de peso de "Tarifas ME1" de Mercado Libre (0-15, 16-20 y 21-25 kg). El de 2000 L va en grande, con la misma tarifa que el de 1200 L.
- Los precios ya tienen el descuento aplicado: es lo que paga el cliente. Precio vacío = no llegamos con ese tamaño; precio 0 = envío gratis.
- Dos tipos de envío con su nombre y plazo: CABA y GBA (Flete Factumplast, 24 a 48 hs) e Interior (Flecha Carga / Buspack).
- La capacidad se lee del nombre o SKU del producto ("1000 Litros", "750L").
- Bases, flotantes y tapas (por el principio del nombre): con un tanque viajan sin cargo; solos pagan una vez la tarifa del tamaño chico.
- Si el CP no está en ninguna zona, no se ofrece el envío.

## Administrador (`/admin`)
- **Cotizar envío**: destino por CP o localidad, tanques y cantidades. Muestra el precio, el plazo y un mensaje listo para copiar al cliente.
- **Tarifas**: tabla editable de zonas, ajuste masivo por porcentaje, e importar/exportar en el formato de la hoja "Tarifas ME1" (el mismo que se sube a Mercado Libre).
- **Ajustes**: nombre y plazo de cada envío y qué tanques entran en cada tamaño.

"Guardar y publicar" valida (por ejemplo, que no se pisen rangos de CP), guarda `tarifas.json` y `config.json` en GitHub en un solo commit (Render vuelve a publicar solo) y el checkout usa los valores nuevos al instante.

Variables de entorno en Render:
- `ADMIN_PASSWORD`: contraseña para entrar. Sin ella el administrador queda apagado.
- `GITHUB_TOKEN`: token fine-grained con acceso solo a este repo y permiso "Contents: Read and write". Sin él se puede cotizar pero no guardar.
- `CODIGO_OPCION` (opcional, FLETE_FACTUMPLAST): tiene que coincidir con la opción del carrier en Tiendanube.

## Probar
- `npm test`
- `GET /cotizar?cp=5016&litros=1000` devuelve la cotización.
- `GET /health` sirve para un monitor que mantenga despierto el servidor (Render gratis se duerme y Tiendanube corta a los 5 segundos).

## Actualizar tarifas por consola
Descargar la pestaña "Tarifas ME1" como CSV y correr `npm run importar-me1 -- archivo.csv`.
