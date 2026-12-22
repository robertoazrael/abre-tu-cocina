# 🍲 Abre tu cocina

▶ **[Video de 1 minuto](https://youtu.be/uRmRh4h8dAQ)** · [Pruébalo](https://abretucocina.com) · [Página del proyecto](https://proyecto.abretucocina.com)

**De tu cocina a WhatsApp.** En México, Colombia y en cualquier ciudad hay alguien que hace el mejor pozole, los mejores tamales o las mejores arepas de su colonia. Abrir un restaurante cuesta mucho, pero esa persona ya cocina para su familia, y preparar un poco más para vender le sale barato. Lo que le falta es saber **qué vender, a cuánto y cómo anunciarlo**.

*Abre tu cocina* es un iniciador de negocio pensado para el celular. La persona cuenta con sus palabras qué cocina («Quiero vender hamburguesas gourmet los viernes y sábados…»). Un agente con IA convierte ese relato en datos, detecta qué falta y hace pocas preguntas. Al final, la persona recibe todo listo:

1. **Menú para pedir, con enlace corto y código QR** (`/m/tortas-el-guero`). Se comparte por WhatsApp en un toque, se guarda como imagen o PDF para imprimir, y el QR lleva directo al formulario de pedidos. No muestra costos ni domicilio, y abre en incógnito sin cuenta.
2. **Cartel cuadrado (1080×1080) para WhatsApp e Instagram,** con un texto listo para copiar y los mismos precios y horarios del menú.
3. **Ficha privada de costo por porción y precio propuesto.** Trae el desglose, los datos que faltan y un recálculo inmediato. Si falta un costo, el resultado sale como **parcial**.

Además incluye:

- **Simulador de ventas** («¿y si vendo 15 por día?»).
- Modo **por temporada**, para quien solo vende el 15 de septiembre, el 2 de febrero o en Navidad.
- **Pedidos en línea:** el cliente pide desde el menú, el pedido se guarda en el servidor y él ve cómo va. Elige día y hora de los que abrió la cocina; si es con transferencia, recibe la CLABE cuando lo aceptan y manda su comprobante ahí mismo.
- **«Mis pedidos»** para la cocinera: por día, con sonido y notificación al celular, qué preparar, existencias («se acabó», «quedan 3»), pausa y cierre con lo vendido, lo cobrado y lo que le deben.
- **Venta por tandas**: periodo de pedidos, preparación y entrega; una vez o cada semana, 15 días o mes.
- **Guía para publicar** en WhatsApp Business, Instagram y Facebook, con textos para copiar, consejos para pagar publicidad y **fuentes verificadas** ([public/lib/recursos.js](public/lib/recursos.js)): ayuda oficial, un libro abierto de costeo de recetas, la NOM-251 y búsquedas de videos en YouTube.

> Proyecto creado durante el **Deskathon 2026** (tema: *Agentes para todos*). Todos los datos son ficticios.

**Enlaces:** [App](https://abretucocina.com) · [Presentación del proyecto](https://proyecto.abretucocina.com) · **[Documentación completa](docs/manual.html)** (usuario, administración, técnica con UML y operación; se arma con `npm run docs` desde `docs/manual/`) · [Arquitectura para estudiantes](docs/arquitectura.md) · [Cómo se construyó y buenas prácticas con agentes](docs/como-se-construyo.md)

## Créditos y transparencia

- **Idea, visión y decisiones:** Roberto Medina (Robert Dev).
- **Código, pruebas y documentación:** escritos por **Claude Opus 5.5** (Anthropic) en Claude Code, a partir de un encargo con reglas explícitas y bajo la supervisión de Roberto. ChatGPT ayudó a redactar el encargo.
- **IA dentro de la app:** Google Gemini, con llamadas a herramientas.

Lo decimos abiertamente porque el proyecto también sirve para aprender a pedirle un sistema a un agente: ver [docs/como-se-construyo.md](docs/como-se-construyo.md).

## Cómo se usa (sin programar)

1. **Cuenta** qué cocinas. En la portada hay un video de cómo funciona.
2. La primera vez te pedimos **cómo te dicen** y tu **WhatsApp o correo**. Es gratis y te da 10 cocinas con el asistente; corregirlas no gasta.
3. **Revisa** los 4 pasos: negocio → productos → cuándo y cómo → precio. Los campos amarillos son lo que falta. El botón «Guía» te lleva de la mano y los «?» explican lo demás. Puedes poner fotos, logo, color y ofertas.
4. **Comparte**: WhatsApp, imagen del menú, PDF o código QR.

### Por qué un registro ligero y no un código

La primera versión pedía un «código de demo» para usar la IA. Lo quitamos: nadie que cocina sabe qué es eso. Ahora la persona deja su apodo y su WhatsApp o correo, que es justo el contacto con el que después se le puede ofrecer un asistente que atienda sus pedidos. El costo de la IA (centavos por cocina) se paga con ese prospecto. Detalles en [server/prospectos.mjs](server/prospectos.mjs) y el [aviso de privacidad](public/privacidad.html).

- Cupo: `LIMITE_COCINAS` (10) cocinas nuevas por contacto. Volver a registrar el mismo número no regala cupo.
- Cocinas guardadas a la vez: 2 por cuenta (`MAX_COCINAS` en [server/cocinas.mjs](server/cocinas.mjs)), la suya y un borrador. Se borran desde «Mi cuenta», con su menú, pedidos, fotos y permisos.
- No se pide nombre completo ni se guarda la IP. Los costos de la persona se quedan en su celular.
- Si la IA falla, **no** se cambia su historia por un guion: se conserva su texto y llena su menú a mano en los mismos 4 pasos.

## Cómo trabaja el agente

```
Relato ─▶ Gemini ──▶ registrar_negocio  (valida contra el esquema; si falla, el modelo corrige)
                 ├─▶ calcular_costo     (código determinista por producto)
                 └─▶ pedir_datos        (máx. 4 preguntas: lo que más afecta precio/publicación)
                          │
              Entrevista de 4 pasos (la persona edita/confirma)
                          │
Registro aprobado ─▶ Gemini ──▶ calcular_precios
                            ├─▶ redactar_textos     (se RECHAZA si trae precios u horarios → reintenta)
                            ├─▶ armar_menu_publico  (filtra costos y domicilio; arma el enlace)
                            └─▶ generar_cartel      (spec derivada del mismo menú)
```

- **Gemini decide** qué herramienta llamar y en qué orden; el servidor ejecuta **herramientas reales** ([server/agente.mjs](server/agente.mjs)) y le devuelve el resultado.
- **Las cuentas las hace el código, no la IA** ([public/lib/costos.js](public/lib/costos.js)):
  - Costo por porción = (ingredientes de la tanda + gas o luz) ÷ rendimiento + empaque.
  - **Margen sobre venta**: precio = costo ÷ (1 − margen). Debe estar entre 1 % y 80 %.
  - **Recargo sobre costo**: precio = costo × (1 + recargo).
  - El precio se redondea hacia arriba a múltiplos de $5. No se inventan precios de tienda.
  - El precio manual con costos incompletos **no** confirma el margen.
- **Un solo registro** ([public/lib/esquema.js](public/lib/esquema.js)) alimenta el menú, el cartel, el texto y la ficha. Por eso los precios siempre coinciden.
- Si el modelo se salta un paso obligatorio, el código lo ejecuta y la pestaña **⚙️ Por dentro** lo marca como «ejecutada por el código como respaldo».
- En la pestaña **⚙️ Por dentro** (aparece solo al abrir la app con `?jurado`) se ve cada llamada: herramienta, entrada, salida y si fue rechazada. La persona que cocina no necesita verla; está para el jurado y para quien estudia.

### Ejemplos fijos

Los botones de ejemplo (y el servidor sin `GEMINI_API_KEY`) usan un **guion fijo que sustituye solo al modelo** ([server/ejemplo.mjs](server/ejemplo.mjs)). Las herramientas, la validación y los cálculos son los mismos y se ejecutan de verdad. La pestaña «Por dentro» lo marca como «Ejemplo fijo».

### El menú en JSON

Cada menú publicado también está en `/m/<nombre>/menu.json`, con un formato documentado y estable (`abre-tu-cocina/menu`, v2): productos, precios, opciones, horario, entrega y pagos, **sin costos**. Es el enchufe para herramientas futuras, como un asistente que conteste el WhatsApp de la cocina con el menú real. Ver [docs/menu-json.md](docs/menu-json.md).

## Arrancar

Requisito: Node 20 o más reciente. Dos dependencias pequeñas: `@netlify/blobs` (guardar contactos y menús) y `qrcode-generator` (QR, copiado en `public/vendor`).

```bash
npm install
cp .env.example .env      # pon tu GEMINI_API_KEY (opcional)
npm run dev               # http://localhost:8788 (en local los datos van a .datos/)
npm test                  # costos, privacidad del menú, agente, cuentas, enlaces y mudanza
```

### Variables de entorno (solo servidor)

| Variable | Uso |
| --- | --- |
| `GEMINI_API_KEY` | Llave de Gemini. Sin ella, la app corre en modo de ejemplo. |
| `GEMINI_MODEL` | Opcional; lista separada por comas con respaldo. Por defecto `gemini-flash-lite-latest,gemini-flash-latest,gemini-2.5-flash-lite`. |
| `LIMITE_COCINAS` | Cocinas nuevas con IA por contacto registrado (10). |
| `CLAVE_ADMIN` | Opcional. CSV de prospectos (`/api/prospectos?clave=…`) y cambio de correo para quien perdió el suyo (`scripts/cambiar-correo.mjs`). |
| `RESEND_API_KEY` | Manda los códigos para entrar ([Resend](https://resend.com)). Sin ella nadie puede entrar ni registrarse, salvo en modo de ejemplo, donde no sale ningún correo. |
| `CORREO_DE`, `CORREO_SOPORTE` | Opcionales. Remitente (`Abre tu Cocina <acceso@abretucocina.com>`) y a dónde llegan las peticiones de ayuda. |
| `URL_PUBLICA`, `CONFIAR_PROXY`, `DATOS_DIR`, `PORT` | Solo fuera de Netlify. Ver [docs/mudanza.md](docs/mudanza.md). |
| `R2_CUENTA`, `R2_LLAVE`, `R2_SECRETO`, `R2_ESPACIO` | Opcionales. Guardan las fotos en Cloudflare R2. Sin ellas van con los demás datos. Con otro servicio S3 se usa `R2_ENDPOINT`. |
| `FOTOS_URL` | Opcional. Dirección pública de las fotos (`https://fotos.…`); así no pasan por el servidor. |
| `MODO_EJEMPLO` | `1` fuerza el modo de ejemplo. |
| `LIMITE_POR_IP`, `LIMITE_TOTAL` | Llamadas por IP cada 10 minutos (20) y tope por servidor y por día (300). |

La llave solo vive en el servidor: viaja en el encabezado `x-goog-api-key`, nunca en la URL, el frontend ni los registros.

## Desplegar en Netlify

```bash
netlify init                                   # crea el sitio (publish: public, functions: netlify/functions)
netlify env:set GEMINI_API_KEY <tu-llave>      # opcional
netlify env:set CLAVE_ADMIN <clave-larga>      # opcional: CSV de prospectos
netlify deploy --prod
```

## Correr en cualquier servidor (Docker)

```bash
docker compose up -d --build     # http://localhost:8080, datos en un volumen
```

El mismo código corre en Netlify, en Docker o con `npm start`. Para cambiar de casa con todo y cuentas: [docs/mudanza.md](docs/mudanza.md).

## Límites y seguridad

- El relato admite hasta 1,200 caracteres y el registro hasta 120 KB. Se aceptan máximo 30 productos, 20 opciones y 12 ingredientes por producto. El agente da máximo 6 vueltas y cada corrida tiene un presupuesto de 24 s (`LIMITE_MS`) con modelos de respaldo si uno falla o se satura.
- Protección de la cuota de IA: registro ligero, cupo por contacto, límite por IP y tope por instancia (en serverless, los dos últimos son de mejor esfuerzo). La cuenta de Google tiene además un tope de gasto.
- El **menú público** pasa por `sanitizarMenu()`, que lo reconstruye campo por campo: lo que no es público se descarta. Con cuenta se guarda en el servidor con enlace corto; sin cuenta solo hay vista previa.
- **Cuenta:** se entra con el correo y un código de 6 números, sin contraseña ([server/acceso.mjs](server/acceso.mjs)). Saber el número de una cocina no abre su cuenta. La CLABE es privada y solo se entrega al confirmar un pedido.
- Los **pedidos** viven en el servidor ([server/pedidos.mjs](server/pedidos.mjs)): los precios se calculan ahí, solo los ve su dueña y al cerrar el día se borran teléfono, dirección y notas del cliente.
- La guía de higiene, permisos e impuestos es información general, no asesoría legal ni fiscal.
- Fuera de alcance: cuentas de Meta, integración oficial con WhatsApp, anuncios pagados, cobros y scraping de precios.

## Estructura

```
public/            sitio estático (sin build)
  index.html       app móvil · privacidad.html (aviso de privacidad)
  app.js, app.css  entrevista, resultados y pestañas · puesto.js («Mis pedidos») · sw.js (notificaciones)
  menu.html        menú público + pedidos (autocontenido)
  lib/             costos.js · esquema.js · cartel.js · imagen-menu.js · qr.js · ejemplos.js · recursos.js
server/            agente.mjs (Gemini + herramientas) · ejemplo.mjs · http.mjs (rutas y límites)
                   prospectos.mjs (cuentas) · acceso.mjs (código al correo) · correo.mjs (envío) · menus.mjs (enlaces cortos) · almacen.mjs (Blobs o archivos) · pedidos.mjs (pedidos y cierre del día) · avisos.mjs (notificaciones) · cocinas.mjs (cocina guardada) · servidor.mjs (servidor portátil)
netlify/functions/ api.mjs → /api/* y /m/*
tests/             node:test
presentacion/      página de presentación del proyecto (sitio aparte, con formulario de contacto)
docs/              manual.html (documentación completa), manual/ (sus fuentes), arquitectura, cómo se construyó, mudanza
```

## Lo que sigue

Cuando muchas cocinas caseras estén vendiendo, el siguiente paso natural es un **directorio de cocinas por ciudad** para encontrar «el mejor pozole cerca de mí». Más adelante vendrían herramientas para quien ya recibe muchos pedidos: **un asistente que conteste el WhatsApp mientras cocinas** (leyendo el menú en JSON), inventario y punto de venta.

**Modelo de negocio:** la herramienta es gratis para la cocina. A cambio deja su contacto, y a quien ya vende se le puede ofrecer el asistente de WhatsApp. Así la IA gratuita se paga sola y la cocina decide si quiere más.

## Licencia

MIT. Los ejemplos son ficticios.
