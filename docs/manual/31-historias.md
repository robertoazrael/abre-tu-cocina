# Historias de usuario

Formato: *Como … quiero … para …*, con criterios de aceptación verificables. La columna **Prueba** dice dónde está la prueba automática cuando existe.

## Cocinera: armar su cocina

**HU-01 · Contarlo con mis palabras.** Como cocinera, quiero contar qué vendo escribiendo o hablando, para no llenar un formulario largo.
- Acepta hasta 2,500 caracteres y dictado (teclado del celular o 🎤 en computadora).
- Lo que dije de costos y precios aparece en su lugar; lo que no dije queda vacío y se pregunta.
- Si la IA no está disponible, mi texto no se pierde y puedo llenarlo a mano.
- Prueba: `agente.test.mjs`, `registro.test.mjs`.

**HU-02 · Entrar sin contraseña.** Como cocinera, quiero entrar con un código a mi correo, para no tener que recordar contraseñas.
- El código tiene 6 números, vive 10 minutos y admite 5 intentos.
- Si olvidé mi correo, con mi WhatsApp me llega al correo de mi cuenta.
- Saber mi WhatsApp no deja entrar a otra persona.
- Prueba: `registro.test.mjs`.

**HU-03 · Saber a cuánto vender.** Como cocinera, quiero ver cuánto me cuesta cada porción y un precio sugerido, para no perder dinero.
- Costo por porción = (ingredientes + gas/luz) ÷ rendimiento + empaque.
- Si falta un costo, el resultado dice **parcial**.
- Si mi precio queda debajo del costo, se marca pérdida.
- Prueba: `costos.test.mjs`.

**HU-04 · Vender por tandas.** Como cocinera de temporada, quiero recibir pedidos solo en un periodo y entregar en fechas fijas (roscas el 5 y 6 de enero), para organizarme.
- Periodo de pedidos, días y horas de entrega; puede repetirse cada semana, quincena o mes.
- El cliente solo puede escoger días y horas válidos.
- Prueba: `ventas.test.mjs`.

**HU-05 · Mi marca y mis fotos.** Como cocinera, quiero subir mi logo, mis fotos y escoger mi color, para que el menú se vea mío.
- La foto se recorta en cuadro en el celular, sin datos de ubicación.
- El color se ajusta para que la letra blanca se lea.
- Prueba: `asistentes.test.mjs` (foto en el menú), `r2.test.mjs`.

**HU-06 · Un enlace que no cambia.** Como cocinera, quiero un enlace corto que siga sirviendo aunque cambie precios, para no volver a compartir.
- `abretucocina.com/m/mi-cocina`; al guardar, el menú se actualiza solo.
- Prueba: `registro.test.mjs`, `cocinas.test.mjs`.

**HU-07 · Algo para anunciarme.** Como cocinera, quiero un cartel, la imagen del menú, un PDF y un QR, para compartirlos en WhatsApp y en papel.
- El cartel y el menú dicen los mismos precios.
- Prueba: `esquema.test.mjs` (coherencia cartel–menú).

## Cocinera: vender

**HU-08 · Que no se me pierda un pedido.** Como cocinera, quiero que cada pedido quede guardado aunque el cliente no mande el WhatsApp.
- El pedido se guarda en el servidor con folio antes de cualquier aviso.
- Repetir el envío no lo duplica.
- Prueba: `pedidos.test.mjs`.

**HU-09 · Enterarme sin estar viendo.** Como cocinera ocupada, quiero que el celular me avise de cada pedido, para no perder ventas.
- Notificación aunque la página esté cerrada (en iPhone, agregada a inicio).

**HU-10 · Cobrar por transferencia sin que me engañen.** Como cocinera, quiero dar mi CLABE solo a quien ya acepté y revisar yo el depósito.
- La CLABE no aparece en el menú ni antes de aceptar.
- El comprobante es una ayuda: el pago lo marco yo.
- Prueba: `pedidos.test.mjs`, `registro.test.mjs`.

**HU-11 · No vender lo que no tengo.** Como cocinera, quiero poner cuántos me quedan y pausar, para que no me pidan de más.
- Al llegar a 0 no se puede pedir; la pausa detiene todos los pedidos.
- Prueba: `pedidos.test.mjs`, `asistentes.test.mjs`.

**HU-12 · Avisarle al cliente fácil.** Como cocinera, quiero mandarle un WhatsApp ya escrito en cada paso.
- Mensaje con folio, estado y total; si marco listo antes de la fecha, me pregunta.

**HU-13 · Pedirle a mi asistente.** Como cocinera, quiero que Muse u otro asistente anote pedidos y cambie precios cuando se lo pido hablando.
- Una llave por asistente; quitarla lo desconecta al momento.
- Un cambio grande de precio pide confirmación.
- Prueba: `asistentes.test.mjs`, `uso.test.mjs`.

## Cliente

**HU-14 · Pedir sin cuenta.** Como cliente, quiero pedir desde el enlace sin registrarme.
- Elijo productos, opciones, día y hora válidos, entrega y pago; veo el total con envío.

**HU-15 · Saber cómo va.** Como cliente, quiero ver el estado de mi pedido y que mi celular me avise.

## Administrador

**HU-16 · Cumplir un borrado.** Como administrador, quiero encontrar una cuenta por correo o WhatsApp y borrarla completa, dejando constancia sin guardar sus datos.
- Prueba: `admin.test.mjs`.

**HU-17 · Controlar el plan gratis.** Como administrador, quiero cambiar los límites y dar excepciones con fecha, sin publicar.
- Prueba: `limites.test.mjs`.

**HU-18 · Saber si algo está mal.** Como administrador, quiero ver si Gemini, Resend y R2 contestan, qué versiones hay que actualizar y qué vence pronto.
- Prueba: `salud.test.mjs`, `r2.test.mjs`.

**HU-19 · Saber cuánto se usa.** Como administrador, quiero ver IA, correos y asistentes por día y hora contra los límites gratis, para no pasarme de gasto.
- Prueba: `uso.test.mjs`.

## Asistente

**HU-20 · Operar con seguridad.** Como asistente, quiero una API documentada (`/api/v1/openapi.json`) con la que repetir una orden no la duplique.
- Prueba: `asistentes.test.mjs`.
