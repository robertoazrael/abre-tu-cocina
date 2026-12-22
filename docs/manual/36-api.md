# API HTTP

Un solo enrutador, `server/http.mjs` → `manejar(req, {ip, plantilla})`, atiende igual en Netlify (`netlify/functions/api.mjs`, rutas `/api/*` y `/m/*`) y en Docker (`server/servidor.mjs`, que además sirve los archivos y `/salud`). Todo es JSON salvo las páginas de menú, fotos y CSV.

## Autenticación

| Quién | Cómo | Encabezado |
| --- | --- | --- |
| Cocinera | Sesión tras el código al correo | `x-sesion: <token>` |
| Celular sin cuenta (ejemplos) | Llave de dispositivo generada en el navegador | `x-dispositivo` |
| Asistente | Llave `atc_` + 64 hex de una cocina | `Authorization: Bearer atc_…` |
| Administrador | Sesión del panel (12 h) | `x-admin: <token>` |
| Soporte heredado | `CLAVE_ADMIN` | `x-clave-admin` o `?clave=` (CSV) |
| Cliente | Ninguna; el `id` secreto del pedido lo genera su celular | — |

## Rutas públicas y de la cocinera

| Método y ruta | Para qué |
| --- | --- |
| `GET /api/agente` | ¿Hay IA?, cupo, límites, modelo |
| `POST /api/agente` | Corre el agente `{accion: entender, relato}` o `{accion: generar, registro}`; `ejemplo: true` = sin IA |
| `POST /api/codigo` | Manda código al correo (o al de la cuenta de ese WhatsApp) |
| `POST /api/entrar` | Con el código → sesión, o un pase si el correo no tiene cuenta |
| `POST /api/registro` | Pase + alias + WhatsApp → cuenta y sesión |
| `POST /api/ayuda` | Ya no tengo ese correo: escribe a soporte |
| `GET/POST /api/cuenta` | Ver o cambiar alias y WhatsApp (cambia también en sus menús) |
| `POST /api/cuenta/correo` · `/no-fui-yo` · `/cerrar-otras` · `/salir` | Cambiar correo; detener un cambio; cerrar sesiones |
| `GET /api/cocinas` | Mis cocinas completas, límites |
| `POST /api/cocina` | Guardar `{id, registro, version}`; 409 si hay versión más nueva o pasa el límite |
| `POST /api/publicar` | Enlace corto para una cocina (o ejemplo) |
| `GET /api/pedidos?cocina=&v=` | Mis pedidos; `{igual:true}` si no cambió |
| `POST /api/pedidos` | `accion`: estado, pagado, pago-no-llega, anotar, quedan, pausa, automatico, espera, cerrar, avisos |
| `GET /api/avisos` | Llave pública VAPID |
| `GET /api/comprobante?cocina=&id=` | Foto del comprobante (solo su dueña) |
| `POST /api/foto` · `GET /api/foto/<id>` | Subir foto (JPEG base64, ≤ 700 KB) · verla (caché de un año) |
| `POST /api/permisos` | `{cocina}` lista · `{accion: crear, nombre}` llave nueva · `{accion: quitar, id}` |
| `GET /api/resumen` | Cifras anónimas (CORS abierto) para la página del proyecto |

## Rutas del cliente (menú)

| Método y ruta | Para qué |
| --- | --- |
| `GET /m/<slug>` | Página del menú (HTML con datos) |
| `GET /m/<slug>/menu.json` | Menú público en JSON estable |
| `GET /m/<slug>/estado` | Pausa, qué se acabó, días y horas para pedir |
| `POST /m/<slug>/pedido` | Pedir `{id, items, modo, dia, hora, pago, nombre, tel, dir, notas}` |
| `GET /m/<slug>/pedido/<id>` | Estado del pedido (y CLABE si ya se aceptó) |
| `POST /m/<slug>/pedido/<id>/comprobante` | Foto o mensaje de la transferencia |
| `POST /m/<slug>/pedido/<id>/aviso` | Suscribir su celular a avisos |

## API para asistentes `/api/v1`

Se describe sola en **`GET /api/v1/openapi.json`** (OpenAPI 3). Toda escritura exige `idempotency` (texto único por orden).

| Operación | Ruta | Notas |
| --- | --- | --- |
| `verMenu` | `GET /api/v1/menu` | Menú público + `quedan` |
| `verPedidos` | `GET /api/v1/pedidos` | Activos, `porPreparar` (aceptados), `porAceptar`, `pedidoTotal`, `quedan`, pausa |
| `anotarPedido` | `POST /api/v1/pedidos` | `cliente`, `productos[{producto, opcion, cantidad}]`, día, hora, entrega; nace confirmado |
| `avanzarPedido` | `POST /api/v1/pedidos/estado` | `folio`, `estado` (no cancela) |
| `cambiarPrecio` | `POST /api/v1/precio` | `precio` o `cambio`; > 50 % pide `confirmar: true` |
| `destacarProducto` | `POST /api/v1/destacar` | `destacado`: oferta, dia, temporada, nuevo (vacío = quitar) |
| `ponerExistencias` | `POST /api/v1/existencias` | `quedan` (0 = se acabó) |
| `pausarPedidos` | `POST /api/v1/pausa` | `pausado` |

No puede crear ni borrar productos o menús, ni ver costos, CLABE, teléfonos o direcciones.

## Rutas del panel `/api/admin/*`

| Método | Ruta | Para qué |
| --- | --- | --- |
| POST | `codigo`, `entrar`, `salir` | Sesión (10 intentos / 10 min por IP) |
| GET | `yo`, `numeros`, `buscar?q=`, `cuenta?id=`, `bitacora?q=`, `limites` | Lectura |
| POST | `borrar-cocina`, `borrar-cuenta`, `limites`, `excepcion` | Escritura con bitácora |
| GET | `salud/versiones`, `salud/servicios`, `salud/vencimientos`, `salud/pendientes` | Salud |
| POST | `salud/revisar`, `salud/interruptores`, `salud/quitar-asistente`, `salud/vencimiento` | Acciones de salud |
| GET | `uso`, `uso/espacio` | Conteos de 30 días; última medición |
| POST | `uso/espacio`, `uso/pasar-fotos` | Medir ahora; pasar fotos a R2 por tandas |

## Errores y límites

- Errores `{error: "texto para la persona"}` con 400, 401, 403, 404, 409, 413, 429 o 502. Los registros del servidor no llevan llaves ni cuerpos.
- IA: `LIMITE_POR_IP` (20 cada 10 min), `LIMITE_TOTAL` (300 llamadas por servidor al día), `LIMITE_COCINAS` por contacto, interruptor del panel.
- Foto ≤ 700 KB; relato ≤ 2,500 caracteres; tamaño máximo de solicitud acotado.
