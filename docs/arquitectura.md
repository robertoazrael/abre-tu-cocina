# Arquitectura de «Abre tu cocina»

Guía técnica para quien quiera entender, estudiar o modificar el sistema. Está escrita pensando en estudiantes: explica no solo *qué* hace cada parte, sino *por qué* se diseñó así.

## 1. La idea en una frase

Una persona describe con sus palabras qué cocina. Un **agente de IA** convierte ese relato en **datos estructurados**. Después, **código normal y verificable** calcula costos y precios y genera el menú, el cartel y la ficha de costos a partir de esos mismos datos.

> **Principio de diseño:** la IA entiende y redacta; el código cuenta y decide qué se publica. Así, la IA nunca puede inventar un precio ni filtrar un costo privado.

## 2. Mapa del sistema

```
┌──────────────── Navegador (celular) ─────────────────┐        ┌──────── Servidor (Netlify Function) ────────┐
│ index.html + app.js                                   │        │ netlify/functions/agente.mjs                 │
│  ├─ Entrevista de 4 pasos (edita E.registro)          │  POST  │  └─ server/http.mjs   límites, código demo   │
│  ├─ lib/costos.js     cuentas deterministas          │ ─────▶ │      └─ server/agente.mjs  bucle del agente  │
│  ├─ lib/esquema.js    validación + menú público      │ ◀───── │           ├─ Gemini (decide herramientas)    │
│  ├─ lib/cartel.js     dibuja el PNG en <canvas>      │  JSON  │           ├─ herramientas = código real      │
│  └─ lib/recursos.js   enlaces verificados            │        │           └─ server/ejemplo.mjs (sin IA)     │
│                                                       │        └──────────────────────────────────────────────┘
│ menu.html  (autocontenido: menú y pedido)            │
└───────────────────────────────────────────────────────┘
```

Los módulos de `public/lib/` se usan **en los dos lados**: el navegador los importa directamente y el servidor los importa con rutas relativas. Así existe una sola implementación de cada regla.

### Venta por tandas

Una venta `temporada` puede llevar su periodo de pedidos (`pedidosAbren`, `pedidosCierran`), entrega (`desde`–`hasta`, de `abre` a `cierra`), horario de reparto (`domAbre`, `domCierra`) y `repite` (`semana`, `quincena`, `mes`). Lo que hay entre cerrar y entregar es la preparación. Se guarda solo la primera tanda; `proximasTandas()` en [`lib/ventas.js`](../public/lib/ventas.js) calcula las demás, y el servidor escribe las fechas vigentes cada vez que se abre el menú (`menuAlDia`). Sin periodo, rigen `diasAntes` y `cierranAntes`, como antes.

### Pedidos

1. El cliente manda su pedido con `POST /m/<nombre>/pedido`. El servidor lo valida contra el menú vigente y calcula el total. El `id` lo genera el celular del cliente: si repite el envío, no se duplica.
2. Se guarda en el almacén `puestos` (un documento por cocina, con escritura condicionada para que dos pedidos simultáneos no se pisen).
3. `server/avisos.mjs` despierta a los celulares de la cocinera con una notificación sin contenido; `public/sw.js` la muestra.
4. `public/puesto.js` pregunta cada 8 segundos con `GET /api/pedidos?cocina=…&v=…`; si nada cambió, el servidor contesta `{igual:true}`.
5. El cliente ve el estado en `GET /m/<nombre>/pedido/<id>`, cada 15 segundos mientras tiene la página abierta.
6. Al cerrar el día, los entregados pasan a un resumen sin teléfono, dirección ni notas. Lo que falte por entregar se queda en la lista.

Estados: `nuevo` → `por_pagar` (solo transferencia: el cliente ya ve la CLABE y manda foto o mensaje) → `confirmado` → `listo` → `entregado`, o `cancelado` con su motivo. La foto vive aparte (almacén `comprobantes`), solo la ve la dueña y se borra al cerrar el día. Una foto no confirma nada: ella busca el depósito en su banco y lo marca. Los mensajes que lleguen por WhatsApp no entran solos al panel.

## 3. El dato central: el «registro»

Todo gira alrededor de un objeto llamado **registro**, definido en [`public/lib/esquema.js`](../public/lib/esquema.js):

| Parte | Campos | ¿Es público? |
| --- | --- | --- |
| `negocio` | nombre, lema, zona (colonia o ciudad, **nunca domicilio**) | Sí |
| `horario` | tipo (`semanal` o `temporada`), días, `abre`/`cierra`, `desde`/`hasta`, cuándo se puede pedir (`diasAntes`, `horaPedidos`, `cierranAntes`), zona horaria. Las reglas están en [`lib/ventas.js`](../public/lib/ventas.js); `horas`, `fecha` y `apartarHasta` son el texto que se muestra | Sí |
| `entrega` | recoger, domicilio, costoEnvio, notaEntrega | Sí |
| `pedido` | canal, contacto, anticipación, formas de pago | Sí |
| `pedido.transferencia` | CLABE, banco, titular | **No.** Solo llega dentro de un pedido que la cocina ya aceptó (`datosPago`) |
| `productos[]` (máx. 30) | nombre, descripción, emoji, unidad, opciones (rellenos, sabores), **ingredientes con costo, rendimiento, empaque, otrosCostos**, precioManual | Solo nombre, descripción, emoji, unidad, opciones y precio final |
| `meta` | modo (`margen` o `recargo`) y porcentaje | No |
| `textos` | anuncio, cierre, preguntas frecuentes (los escribe la IA) | Sí |
| `cartel` | estilo y titular | Sí |

Dos funciones protegen este dato:

- `normalizarRegistro(raw)` limpia **cualquier** entrada, venga del modelo o del formulario. Recorta textos, quita `<` y `>`, convierte `"$6"` en `6`, descarta números fuera de rango y limita a 30 productos y 12 ingredientes. Devuelve los errores encontrados para que el agente pueda corregirse.
- `menuPublico(reg)` construye el menú que se comparte copiando **solo campos permitidos**. Un producto sin precio de venta no se publica. Una prueba automática verifica que el resultado no contenga ingredientes, costos ni margen.

## 4. Las cuentas: `lib/costos.js`

Son funciones puras (sin red ni DOM), fáciles de probar:

```
costo por porción = (suma de ingredientes de la tanda + gas/luz) ÷ rendimiento + empaque
margen sobre venta:   precio = costo ÷ (1 − margen)         (40 % ⇒ costo $52.40 → $87.33)
recargo sobre costo:  precio = costo × (1 + recargo)        (40 % ⇒ costo $60    → $84)
redondeo comercial:   hacia arriba, a múltiplos de $5 desde $20
```

Reglas de honestidad, cada una con su prueba en `tests/costos.test.mjs`:

1. Si falta el costo de un ingrediente, el rendimiento o el empaque, el resultado es **PARCIAL** y no se sugiere ese precio como precio de venta.
2. Un **precio manual** con costos incompletos se acepta, pero el margen queda como «no confirmado».
3. Si el precio queda por debajo del costo, se marca **pérdida**.
4. Nunca se dice «ganancia»: el simulador habla de «diferencia antes de tu tiempo y gastos no capturados».

El método es el de **porcentaje de costo de alimentos** que se enseña en cocina profesional (ver el capítulo «Precios de menú y receta» del libro abierto *Introducción a la Producción y Servicio de Alimentos*, enlazado en la app).

## 5. El agente: `server/agente.mjs`

### 5.1 ¿Qué lo hace un agente y no un simple prompt?

El modelo no devuelve el resultado final. Devuelve **llamadas a herramientas**: el servidor ejecuta cada herramienta, le regresa el resultado al modelo y el modelo decide el siguiente paso. Si una herramienta **rechaza** algo, el modelo lo corrige y vuelve a intentar. Ese ciclo de *decidir → actuar → observar → corregir* es lo que distingue a un agente.

### 5.2 Las dos fases

| Fase | Entrada | Herramientas que el modelo puede llamar |
| --- | --- | --- |
| `entender` | relato libre (≤ 1,200 caracteres) | `registrar_negocio` (valida contra el esquema), `calcular_costo`, `pedir_datos` (máx. 4 preguntas) |
| `generar` | registro aprobado por la persona | `calcular_precios`, `redactar_textos`, `armar_menu_publico`, `generar_cartel` |

En la fase `generar` **no se le envían al modelo los costos de los ingredientes**: solo necesita los nombres, los precios finales y los horarios.

### 5.3 Validaciones que obligan al modelo a corregirse

- `registrar_negocio` rechaza registros sin productos o con una zona que parece domicilio («calle», «número»).
- `pedir_datos` rechaza preguntas sobre el costo de un ingrediente que **no está registrado**. Este caso ocurrió de verdad: en una prueba, Gemini quitó el tocino de la hamburguesa BBQ pero preguntó por su costo, y la ficha salía «completa» con un costo falso.
- `redactar_textos` rechaza anuncios con precios u horarios. Esos datos los inserta el código para que el cartel, el menú y el texto **siempre coincidan**.
- `generar_cartel` exige un estilo válido y un titular de 32 caracteres como máximo, sin precios.

### 5.4 Red de seguridad

- Si el modelo termina sin llamar una herramienta obligatoria de `generar`, el código la ejecuta y la marca como «ejecutada por el código como respaldo». En la pestaña ✦ Agente se ve.
- **Modelos de respaldo:** `GEMINI_MODEL` acepta una lista. Si el primero responde 404, 429 o 503 o se tarda, se prueba el siguiente. Después del primer éxito se queda con ese modelo, porque Gemini 3 devuelve «firmas de razonamiento» que solo entiende el mismo modelo.
- **Presupuesto de tiempo:** 24 s por fase (`LIMITE_MS`), con un tiempo de espera de 11 a 15 s por llamada.
- **Modo de ejemplo:** `server/ejemplo.mjs` sustituye **solo al modelo** con un guion fijo. Las herramientas, la validación y las cuentas son las mismas. Sirve para probar sin gastar cuota y como salida de emergencia si la IA falla, y la interfaz lo marca siempre.

### 5.5 Seguridad y costos

La lógica está en [`server/http.mjs`](../server/http.mjs):

- La llave vive solo en variables de entorno del servidor y viaja en el encabezado `x-goog-api-key`, nunca en la URL.
- Registro ligero (apodo + WhatsApp o correo) con cupo de cocinas por contacto (`LIMITE_COCINAS`), límite por IP, tope por servidor y por día (`LIMITE_TOTAL`) y tamaño máximo de solicitud, para que una demo abierta no gaste cuota sin control. La primera versión usaba un «código de demo»; se quitó porque la gente que cocina no lo entendía (ver `docs/como-se-construyo.md`).
- Los errores se registran sin la llave ni el cuerpo de la solicitud.

## 6. Cuenta, cocina guardada y menú

- **La cuenta** ([`server/prospectos.mjs`](../server/prospectos.mjs)) se abre con un apodo, un WhatsApp y un correo comprobado. Se entra con un **código de 6 números al correo** ([`server/acceso.mjs`](../server/acceso.mjs)): vive 10 minutos, admite 5 intentos y solo se guarda su huella. Si ya tiene cuenta, el correo trae también un enlace de un solo uso (no gasta el código), que abre únicamente el navegador donde se toca y hasta que se confirma con un botón; su dirección sale de la configuración (`URL_PUBLICA` o Netlify), no de la solicitud. Saber el WhatsApp de una cocina **no** deja entrar: ese número está a la vista en su menú. Si pierde el correo, lo cambia soporte después de llamarle, con aviso al correo anterior y 24 horas de espera. Las llaves de antes siguen abriendo hasta que se registra un correo.
- **La cocina completa** vive en el servidor ([`server/cocinas.mjs`](../server/cocinas.mjs)). El menú público siempre se calcula ahí a partir de ella; por eso cambiar un precio cambia el menú sin volver a compartir nada.
- **Dos celulares a la vez:** cada cambio sube `version`. Si alguien guarda sobre una versión vieja recibe un 409 con la vigente, en lugar de borrar lo del otro.
- **Dónde vive el dato** es asunto de un solo archivo, [`server/almacen.mjs`](../server/almacen.mjs): Netlify Blobs o archivos. Ver [mudanza.md](mudanza.md).

### Fotos, logo y color

- El celular recorta la foto en cuadro (800 × 800, JPEG) antes de subirla: todas se ven parejas, pesan poco y se van sin los datos de dónde se tomaron ([`public/lib/foto.js`](../public/lib/foto.js)).
- [`server/fotos.mjs`](../server/fotos.mjs) las guarda en Cloudflare R2 si están sus variables (en `cocinas/<huella de la cocina>/<foto>.jpg`); si no, en el mismo almacén. Las que quedaron en el almacén se pasan a R2 desde /admin → Uso → Espacio. El registro solo lleva el identificador, así que mudarse no cambia ningún menú. Una foto que ya no se usa se borra al guardar la cocina.
- El color se oscurece hasta que la letra blanca se lea encima ([`public/lib/color.js`](../public/lib/color.js)).

### Conexión para asistentes

[`server/asistentes.mjs`](../server/asistentes.mjs) atiende `/api/v1/*`. La dueña crea en «Mi cuenta» un permiso para una cocina y recibe una llave que se muestra una vez; aquí solo queda su huella. El asistente lee `/api/v1/openapi.json` para saber qué puede hacer: ver el menú y los pedidos, anotar un pedido, avanzarlo, cambiar un precio, destacar un producto, avisar qué se acabó y pausar.

- Cada escritura lleva `idempotency`: repetir el envío no anota dos veces ni sube dos veces el precio.
- Un cambio de precio de más de la mitad pide confirmación, porque al dictar se confunden 90 y 900.
- No ve costos, CLABE, teléfonos ni direcciones, y no puede cancelar pedidos.

### Sin cuenta: el menú en el enlace

El menú público se serializa en JSON, se codifica en base64url y viaja en el `#hash` del enlace (`menu.html#m=...`). El *hash* nunca se envía al servidor, así que no hace falta guardar nada y el enlace abre en incógnito. La desventaja es que, si cambias un precio, tienes que volver a compartir el enlace. Hoy se usa solo para la vista previa.

Esa vista previa **no acepta pedidos**. Antes había un kit descargable que los guardaba en `localStorage`: así se perdió el primer pedido real, porque solo existía en ese aparato. Ahora todo pedido vive en el servidor.

### Panel de administración: `/admin`

Lo usa solo el dueño del proyecto ([`server/admin.mjs`](../server/admin.mjs), [`public/admin.js`](../public/admin.js)). Vive en el mismo repo y el mismo sitio porque lee y borra los mismos datos con el mismo `almacen.mjs`. Separarlo obligaría a abrir una API más hacia los datos.

- **Entrar:** código de 6 números al correo, igual que las cocineras, pero solo llega a los correos de `ADMIN_CORREOS`. A cualquier otro se le contesta lo mismo y no se manda nada. La sesión dura 12 horas y deja de valer si el correo sale de la lista.
- **Números:** cuentas, cocinas, menús, pedidos, clientes, cocinas activas, cocinas con más de 10 productos y altas por semana.
- **Buscar y borrar:** por correo, WhatsApp, alias o enlace. Muestra sus cocinas con pedidos, clientes y lo vendido. Borrar una cocina hace lo mismo que cuando ella la borra. Borrar la cuenta borra además los enlaces sueltos, las sesiones, los códigos, la llave vieja y los contactos apartados, así que puede volver a registrarse. Las dos cosas piden escribir el nombre para confirmar.
- **Límites** ([`server/limites.mjs`](../server/limites.mjs)): cuántas cocinas por cuenta (2) y cuántos productos por cocina (10) en la cuenta gratis. Se cambian desde el panel y aplican al momento (`ajustes/limites`). Una cuenta puede tener su **excepción** (más cocinas o productos, con fecha de vencimiento opcional): es la base para los planes de pago. Quien ya tenía más de lo permitido lo conserva: puede editar y quitar, pero no agregar. `MAX_PRODUCTOS` (30) sigue siendo el tope para todos.
- **Salud** ([`server/salud.mjs`](../server/salud.mjs)):
  - *Servicios:* si Gemini y Resend contestan con su llave (nunca se muestra), dónde viven datos y fotos, asistentes conectados y qué variables están puestas en ese sitio.
  - *Interruptor de IA* (`ajustes/interruptores`): apaga Gemini para todos sin publicar. La app arma un menú básico y ellas lo completan a mano, sin aviso.
  - *Versiones:* Node y cada librería instalada (se leen de `package-lock.json`), la última en npm, los avisos de seguridad de osv.dev y el fin de soporte de Node. La revisión se guarda en `admin/salud`.
  - *Actualizar:* Dependabot (`.github/dependabot.yml`) abre cada lunes una propuesta con lo nuevo y la revisión de GitHub (`.github/workflows/pruebas.yml`) corre las pruebas. Se junta en GitHub y se publica como siempre: los sitios de Netlify no se publican solos.
  - *Vencimientos* (`admin/vencimientos`): tokens, cuentas gratis y dominios anotados a mano; avisa 30 días antes.
- **Uso** ([`server/uso.mjs`](../server/uso.mjs), almacén `uso`, un documento por día con hora de Quintana Roo): llamadas a Gemini (bien, con reintento, fallidas, frenadas por límite) y por qué no se usó la IA (a mano, apagada, sin llave); correos enviados contra la capa gratis de Resend (100 al día, 3,000 al mes); llamadas de cada llave de asistente por tipo. Solo cantidades: nunca contactos ni lo que se escribió. *Espacio* lee todos los almacenes cuando se pide y compara las fotos con la capa gratis de R2 (10 GB).
- **Bitácora** (`admin/bitacora`): quién hizo qué y cuándo. De una cuenta borrada guarda solo una **huella** de su correo y su WhatsApp. Si la persona vuelve a preguntar, se busca su correo en la bitácora y se comprueba el borrado sin haber conservado el dato.

## 7. Pruebas

```bash
npm test
```

| Archivo | Qué protege |
| --- | --- |
| `tests/costos.test.mjs` | Fórmulas, redondeo, rangos, resultado parcial, precio manual, pérdida, simulador |
| `tests/esquema.test.mjs` | Limpieza de datos, **privacidad del menú**, enlace ida y vuelta, coherencia de cartel y menú |
| `tests/registro.test.mjs` | Cuenta, código al correo, recuperación, dueños de cada menú, precios al día, datos de cobro privados |
| `tests/mudanza.test.mjs` | Mismo comportamiento en archivos y en Netlify Blobs; copiar todo de un lado a otro; servidor portátil |
| `tests/agente.test.mjs` | Bucle del agente con un Gemini simulado (sin gastar cuota): reintento tras un rechazo, respaldo de modelos, la llave no sale en la URL, los costos no se envían al modelo, coherencia de preguntas |

## 8. Cómo extenderlo (ejercicios sugeridos)

1. **Agregar un campo** (por ejemplo, «alérgenos» por producto):
   1. Agrégalo en `productoVacio()` y `normalizarRegistro()` de `esquema.js`.
   2. Si es público, cópialo en `menuPublico()`.
   3. Agrega el `<input data-p="productos.${i}.alergenos">` en `tarjetaProducto()` de `app.js`.
   4. Descríbelo en `ESQ_PRODUCTO` de `agente.mjs` para que el modelo lo llene.
   5. Escribe una prueba.
2. **Agregar una herramienta al agente:** declárala en `HERRAMIENTAS_*` (nombre, descripción y parámetros), implementa su función en `crearHerramientas()` y menciónala en el prompt del sistema. Si puede fallar, devuelve `{ ok: false, errores: [...] }` con un mensaje que le diga al modelo **cómo** corregir.
3. **Nuevo estilo de cartel:** agrega una paleta en `PALETAS` de `cartel.js` y su nombre en `ESTILOS_CARTEL` de `esquema.js`.
4. **Otro país o moneda:** `mxn()` en `costos.js` y los textos de la guía en `tabPublicar()`.
5. **Cambiar de modelo o proveedor de IA:** todo el contacto con Gemini está en `llamarGemini()`. Otro proveedor solo necesita devolver `{ content: { parts: [...] } }` con `functionCall` y `text`.

## 9. Decisiones y alternativas descartadas

| Decisión | Por qué | Alternativa descartada |
| --- | --- | --- |
| HTML + JavaScript sin framework ni build | Cero dependencias; cualquiera lo abre y lo entiende; nada se rompe al instalar | Astro o React: más tiempo y más piezas para un MVP |
| Una función serverless | Solo hace falta para proteger la llave de IA | Un servidor propio con base de datos |
| Menú en el `#hash` | Privacidad y cero almacenamiento | Guardar menús en una base de datos (requiere cuentas y moderación) |
| Cartel en `<canvas>` con plantilla | Rápido, gratis y con precios siempre exactos | Imágenes generadas con IA: costosas y pueden «inventar» texto |
| Formulario de entrevista en lugar de chat | Más fácil para quien no usa tecnología; menos errores | Chat abierto |
