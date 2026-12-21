# Especificación de pantallas

## Mapa de navegación

```mermaid
flowchart TD
  P[Portada<br/>¿Qué cocinas?] -->|Arma tu menú| AC{¿Tiene sesión?}
  AC -- no --> ACC[Acceso<br/>correo → código → registro]
  ACC --> T
  AC -- sí --> T[Trabajando<br/>la IA lee]
  P -->|Prefiero llenarlo yo| E
  T --> E[Entrevista<br/>4 pasos]
  E -->|Terminar| R[Resultados<br/>Compartir · Cartel · Costos · ¿Y si vendo? · Consejos]
  R -->|✎ Editar datos| E
  R -->|Ver pedidos| MP[Mis pedidos]
  P -->|Entrar a mi cuenta| ACC
  ACC --> MC[Mi cuenta<br/>datos · cocinas · asistentes]
  MC -->|Abrir / Seguir| R
  MC --> MP
  subgraph Cliente
    M[Menú /m/nombre] --> PE[Pedido] --> CF[Confirmación<br/>enviar WhatsApp] --> ES[Estado del pedido<br/>cobro y comprobante]
  end
  subgraph Panel
    AL[Entrar /admin] --> AN[Números] & AB[Buscar y borrar] & AU[Uso] & AS[Salud] & ABI[Bitácora]
  end
```

La app de la cocinera es una sola página (`public/app.js`): `render()` elige la vista según `E.fase`. El estado (`E`) se guarda en `localStorage` para no perder lo escrito si se recarga.

## Portada · `vistaInicio()`

| Elemento | Comportamiento |
| --- | --- |
| Barra con logo, **👆 Guía**, **Entrar a mi cuenta** | La guía explica cada parte; entrar abre Acceso |
| Tres pasos (Cuenta, Revisa, Comparte) y tres entregas (menú, cartel, costos) | Ilustraciones; si falta la imagen se ve el emoji |
| **¿Qué cocinas?** con consejo y caja de texto (2,500) | Contador; se guarda al escribir |
| **🎤 Dictar** | Solo si el navegador tiene reconocimiento de voz; `es-MX`; no gasta IA |
| **Arma tu menú →** | Pide sesión; corre *entender* |
| **Prefiero llenarlo yo** | Entrevista vacía |
| Video «Mira cómo funciona» | YouTube sin cookies (`VIDEO` en `app.js`) |
| **Seguir con «…»** | Si hay un borrador en el celular |

## Acceso · `vistaAcceso()`

Pasos (`acceso.paso`, guardado en la pestaña porque el celular puede recargar al ir por el código):

1. **Correo** → «Mandar código». Alternativas: «No me acuerdo de mi correo» (con WhatsApp), «Tengo una llave de antes».
2. **Código** de 6 números (campo `one-time-code`), «Mandar otro código», «Usar otro correo», «Ya no puedo abrir ese correo» → Ayuda.
3. **Registro** (solo correo nuevo): «¿Cómo te dicen?» (40) y WhatsApp (10 dígitos).
4. **Ayuda:** WhatsApp, correo nuevo y mensaje para soporte.

## Trabajando · `vistaTrabajando()`

Lista de pasos con lo que hace el agente («Leyendo lo que escribiste», «Ordenando tus productos», «Sacando lo que te cuesta», «Viendo qué nos falta»). Si tarda o falla: «Mejor lo lleno yo» o «Que lo lean otra vez».

## Entrevista · `vistaEntrevista()`

Cuatro etapas (`ETAPAS`): **Tu negocio · Tus productos · Cuándo y cómo · Tu precio**. Cada campo usa `data-p` con la ruta dentro del registro (ej. `productos.0.nombre`) y se limpia con `normalizarRegistro`.

| Etapa | Campos y reglas |
| --- | --- |
| Tu negocio | Nombre, frase, zona (avisa si parece domicilio), logo, color (paleta legible) |
| Tus productos | Hasta el límite del plan (10) con aviso; por producto: nombre (60), descripción (120), foto o emoji, unidad, opciones con precio extra, ingredientes (12) con costo, rendimiento, empaque, otros costos; «Ayúdame a calcular» |
| Cuándo y cómo | **Días fijos** o **Por pedido** (tandas); «Vendo todos los días, a toda hora»; recoger y/o domicilio con costo; pago en efectivo (cambio o exacto) y/o transferencia (CLABE validada con su dígito y banco) |
| Tu precio | «Parte de la venta» (margen) o «Le sumo al costo» (recargo) y %; «Poner mi precio» por producto |

Al terminar, guarda en el servidor (`POST /api/cocina`); si otro celular guardó antes, recibe la versión vigente (409) en vez de pisarla.

## Resultados · `vistaResultados()`

Pestañas (`PESTANAS`): **📲 Compartir** (`tabMenu`), **🖼️ Cartel** (`tabCartel`), **🔒 Costos** (`tabFicha`), **📈 ¿Y si vendo…?** (`tabSim`), **📣 Consejos** (`tabPublicar`) y **⚙️ Por dentro** (`tabAgente`, solo con `?jurado`). Pie fijo: **✎ Editar datos** y **Empezar otra**.

- Compartir: enlace corto (se pide con `POST /api/publicar`), copiar texto, imagen del menú (`lib/imagen-menu.js`), imprimir, tarjeta QR (`lib/tarjeta-qr.js`).
- Cartel: `lib/cartel.js` dibuja en `<canvas>`; guardar o compartir.
- Costos: ficha privada con parcial/pérdida.

## Mis pedidos · `public/puesto.js`

| Zona | Contenido |
| --- | --- |
| Arriba | **🔔 Avísame cuando llegue algo** o **🔊 Encender el sonido**; ⚙️ ajustes (aceptar solos, tiempo de respuesta) |
| Días | Chips por día con 🔴 si hay algo por atender y cuántos activos |
| Tarjeta de pedido | Folio, cliente, productos, entrega, pago, pasos (recibido → listo → entregado), botones del estado, WhatsApp ya escrito, ↩ Regresar |
| Acciones | **+ Anotar pedido**, **📦 Se acabó o quedan pocos**, **Pausar**, **🌙 Cerrar el día**, cortes anteriores |

Pregunta cada 8 s con `v` (versión): si nada cambió el servidor contesta `{igual:true}` y no se vuelve a pintar.

## Mi cuenta · `vistaCuenta()`

Datos (apodo, WhatsApp), correo (registrar o cambiar, con «No fui yo»), **Mis cocinas** (Tienes N de M; **Abrir** si ya tiene enlace, **Seguir** si no está lista; Borrar), **🎙️ Conectar un asistente** (nombre, Darle permiso, lista con Quitar), cerrar sesión en otros celulares, salir.

## Menú del cliente · `public/menu.html`

Página autocontenida (no carga `app.js`); recibe el menú ya armado por el servidor (`htmlMenu`). Vistas: **menú** (productos, opciones, quedan, pausa, preguntas frecuentes) → **pedido** (día y hora válidos, entrega, pago, datos) → **confirmación** («Enviar por WhatsApp», «Copiar mi pedido») → **estado** (pasos, cobro con CLABE si ya se aceptó, comprobante, 🔔 avisos). Pregunta el estado cada 15 s.

## Panel · `public/admin.html` + `admin.js`

Entrar con código; pestañas **Números**, **Buscar y borrar**, **Uso**, **Salud** (con número de pendientes), **Bitácora**. Borrar pide escribir el nombre. Detalle en el manual del administrador.

## Otras páginas

`/privacidad`, `/terminos`, `/eliminacion-datos` (estáticas) y `/resumen` (cifras anónimas para la página del proyecto, desde `/api/resumen`).
