# Entrega Deskathon 2026 · Abre tu cocina

## Descripción corta (para «Mi equipo»)

**Problema.** Miles de personas cocinan delicioso: el pozole de mamá, los tamales de la tía, las arepas de la vecina. Pero abrir un restaurante es caro y no saben por dónde empezar: qué vender, a cuánto, ni cómo anunciarlo desde el celular.

**Solución.** *Abre tu cocina* convierte un relato como «Quiero vender hamburguesas gourmet los viernes y sábados» en un negocio listo para vender desde casa. La persona confirma sus datos en 4 pasos cortos, sin chat abierto, y recibe:

1. Un menú móvil con enlace para compartir, sin costos ni domicilio.
2. Un cartel cuadrado para WhatsApp e Instagram con su texto.
3. Una ficha privada de costo por porción y precio sugerido, que avisa cuando el resultado es parcial porque falta un dato.

También recibe un simulador de ventas, un modo por temporada (15 de septiembre, 2 de febrero, Navidad), un formulario de pedidos, un panel de comandas local y una guía para publicar en WhatsApp, Instagram y Facebook.

**Qué hizo el agente.** Gemini:

- Convierte el relato en un registro estructurado con `registrar_negocio`, validado contra un esquema. Si algo no cumple, el modelo lo corrige.
- Calcula los costos con `calcular_costo` y decide qué preguntar con `pedir_datos`.
- Con el registro aprobado, ejecuta `calcular_precios` y `redactar_textos`. El servidor rechaza los textos que traen precios u horarios y el modelo reintenta.
- Termina con `armar_menu_publico` y `generar_cartel`.

Las cuentas las hace el código, no la IA. Los tres entregables salen del mismo registro, así que los precios siempre coinciden. La pestaña «⚙️ Por dentro» (solo con `?jurado` en la dirección) muestra cada llamada a herramienta con su entrada y su salida.

## Enlaces

- Repo: https://github.com/robertoazrael/abre-tu-cocina
- Sitio: https://abretucocina.com (también responde en abre-tu-cocina.netlify.app)
- Presentación del proyecto (video, historia, ficha técnica y contacto): https://proyecto.abretucocina.com
- **Modo jurado:** https://abretucocina.com/?jurado muestra la pestaña «⚙️ Por dentro» con cada llamada a herramienta. Sin `?jurado`, quien cocina no ve nada técnico.
- El jurado entra como cualquier persona: con «Arma tu menú» y un registro ligero (apodo + WhatsApp o correo; puede usar datos ficticios como 999 000 0000), o con un ejemplo, que no pide nada.

## Checklist de entrega

- [x] Repo **público** en GitHub, solo con código del evento, datos ficticios y sin `.env`.
- [x] Sitio en Netlify con `GEMINI_API_KEY` (secreta), registro ligero y enlaces cortos.
- [ ] Probar en incógnito: el sitio carga, el enlace del menú abre y el pedido se arma.
- [ ] Probar el caso de costo faltante: la BBQ con tocino sale **PARCIAL** y su margen como «no confirmado».
- [x] Corrida real con Gemini en producción (`gemini-3.5-flash-lite`, unos 4 s por fase).
- [ ] Video de 2:00 o menos subido como *No listado* en YouTube (o Loom o Drive público); confirmar que abre en incógnito.
- [ ] En «Mi equipo» (deskathon.deska.dev/en-vivo): repo, video, descripción y enlace al sitio.
- [ ] Guardar antes de la **meta interna: sábado 12 de diciembre, 11:30 a. m.** (hora de Playa). El cierre oficial es a la 1:00 p. m. de Playa.

## Guion del video (objetivo 1:45–1:55, una sola toma)

**Preparación:** celular o ventana del navegador en modo móvil (DevTools → 375 px), una pestaña limpia (`localStorage.clear()`), con Gemini activo (pastilla azul «✦ Agente con Gemini»), sin notificaciones y sin la llave visible en pantalla.

| Tiempo | Pantalla | Voz |
| --- | --- | --- |
| 0:00–0:15 | Portada «Tu sazón ya es un negocio» | «Mi mamá hace un pozole buenísimo. Como ella hay miles de personas que cocinan rico, pero abrir un restaurante es carísimo. *Abre tu cocina* les ayuda a empezar desde su casa con lo que ya tienen: su celular.» |
| 0:15–0:40 | Toca el ejemplo 🍔 → «Armar mi cocina» → pasos del agente → paso 1 con las preguntas | «Lo cuentan como se lo dirían a una amiga. El agente lo convierte en datos, calcula costos y me pregunta solo lo que falta: aquí, el costo del tocino y el WhatsApp.» |
| 0:40–1:15 | Paso 3: escribe el WhatsApp de ejemplo. Paso 4: la BBQ aparece **PARCIAL** y se fija en $120 → Generar. Muestra el menú y abre el enlace, «Hacer pedido» → total. Cartel → Descargar. Pestaña Costos | «La hamburguesa clásica cuesta $52.40 y con 40 % de margen sugiere $90. A la BBQ le falta un costo, así que no se inventa su margen: lo marca como parcial y yo pongo mi precio. Genero, y ya tengo menú con enlace y pedidos, cartel para WhatsApp e Instagram, y mi ficha privada.» |
| 1:15–1:40 | Pestaña **✦ Agente**: lista de herramientas, un `redactar_textos` rechazado si lo hubo, entrada y salida | «Esto es lo que hizo el agente: Gemini eligió cada herramienta, el servidor validó contra un esquema y las cuentas las hizo el código. Los tres entregables salen del mismo registro, así que los precios siempre coinciden.» |
| 1:40–1:55 | Panel de comandas → Publicar → enlace del repo | «Además: simulador de ventas, modo por temporada, panel de comandas y guía para publicar. Abre tu cocina: tu sazón ya es un negocio.» |

**Consejos:** graba con la tarjeta de pedido ya practicada y ensaya una vez. Si Gemini tarda, corta el silencio en la edición. Si la cuota falla, graba en modo de ejemplo y dilo en pantalla («modo de ejemplo»).

## Textos del formulario de entrega (deskathon.deska.dev/mi-equipo)

**Entregada:** sábado 12 de diciembre de 2026, 12:09 a. m. (hora del centro de México).

- Repositorio: https://github.com/robertoazrael/abre-tu-cocina
- Demo: https://abretucocina.com
- Video: https://youtu.be/uRmRh4h8dAQ (No listado, 1:10)

**Qué problema resuelve y para quién** (384/400)

Para quien cocina rico en casa y quiere vender sin abrir un restaurante: la señora del pozole, el chavo de las hamburguesas. No saben a cuánto vender ni cómo anunciarse. Con Abre tu cocina cuentan qué cocinan con sus palabras y salen con menú con enlace corto para WhatsApp, cartel, tarjeta con QR, pedidos armados y sus costos privados con precio sugerido. Gratis, sin instalar nada.

**Cómo se usa** (388/400)

1) En https://abretucocina.com cuenta qué cocinas o toca un ejemplo (sin registro). 2) Revisa 4 pasos: negocio, productos y costos, cuándo y cómo pedir, precio. 3) Comparte por WhatsApp, imagen, PDF o tarjeta QR. El video lo muestra, con un cliente pidiendo hasta WhatsApp y el panel de comandas. Modo jurado: https://abretucocina.com/?jurado · Más info: https://proyecto.abretucocina.com

**Cómo usaron agentes de IA** (377/400)

Dentro: un agente con Gemini usa herramientas (registrar_negocio, calcular_costo, pedir_datos, calcular_precios, redactar_textos, armar_menu_publico, generar_cartel). El servidor valida cada una; si algo no cumple, la rechaza y el agente se corrige. Las cuentas las hace el código. Para construirlo: Claude Code programó, probó y desplegó; Gemini en Antigravity editó el video.

**Qué lo hace distinto** (389/400)

No es un chat: es un formulario que se llena solo a partir de tu relato y te pregunta solo lo que falta. Si falta un costo, no inventa el margen: lo marca parcial. Menú, cartel y costos salen del mismo registro, así que los precios siempre coinciden. Pensado para el celular y en lenguaje de cocina, sin palabras técnicas. El menú también sale en JSON para un futuro asistente de WhatsApp.

**Qué falta** (265/400)

Asistente que conteste pedidos en WhatsApp usando el JSON del menú, cobro en línea, panel administrativo (hoy solo hay cifras anónimas en https://proyecto.abretucocina.com/#en-vivo) y que las comandas se sincronicen entre dispositivos: hoy viven en el celular de la cocina.

