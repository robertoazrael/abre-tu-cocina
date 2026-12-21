# Manual de la cocinera

Todo se hace desde el celular (también funciona en la computadora), en [abretucocina.com](https://abretucocina.com). No hay que instalar nada.

## 1. Cuenta qué cocinas

En la portada, en **«¿Qué cocinas?»**, cuéntalo como se lo dirías a una amiga: qué vendes, qué lleva, cuánto te cuesta, en cuánto lo das y qué días. **Entre más le cuentes, más se llena solo tu menú.**

- Puedes escribir o **dictar**: en el celular, con el micrófono del teclado; en la computadora, con el botón **🎤 Dictar** (Chrome, Edge o Safari). Caben 2,500 letras.
- Toca **«Arma tu menú →»**. Si prefieres no contarlo, **«Prefiero llenarlo yo»** abre el formulario vacío.
- La primera vez te pide crear tu cuenta gratis (ver punto 2). Tu texto no se pierde.

> Ejemplo: «Hago pozole rojo los domingos. Una olla me rinde 20 litros, la carne me cuesta 600 y el maíz 150. El litro lo doy en 90. Entrego en mi casa en la colonia Centro o a domicilio con 20 pesos más. Me pagan en efectivo o transferencia.»

## 2. Tu cuenta: sin contraseña

1. Escribe tu **correo**. Te llega un **código de 6 números** (mira también en spam).
2. Escríbelo en la página. Si es tu primera vez, te pide **cómo te dicen** y tu **WhatsApp**.
3. Listo: ese celular queda dentro. En otro celular repites lo mismo.

¿Problemas?

- **«No me acuerdo de mi correo»:** escribe tu WhatsApp y el código llega al correo de tu cuenta (se muestra en parte, como `lu•••@gmail.com`).
- **«Ya no puedo abrir ese correo»:** manda una petición de ayuda. Soporte te llama para confirmar que eres tú y cambia el correo; al correo viejo le llega un aviso y hay 24 horas para detenerlo.

## 3. Revisa en 4 pasos

La IA llenó lo que entendió. Tú revisas y completas lo que falte, en cuatro pasos: **Tu negocio**, **Tus productos**, **Cuándo y cómo**, **Tu precio**.

| Paso | Qué revisas |
| --- | --- |
| Tu negocio | Nombre, frase, zona (colonia o ciudad: nunca tu domicilio), logo y color |
| Tus productos | Nombre, descripción, foto o dibujo, unidad, opciones (sabores, rellenos) e ingredientes con su costo y cuánto rinde |
| Cuándo y cómo | **Días fijos** (ej. sábados de 9 a 2) o **Por pedido** (una fecha o tanda, ej. roscas para el 5 y 6 de enero); recoger o a domicilio; cómo te pagan (efectivo, transferencia con tu CLABE) |
| Tu precio | Si quieres ganar **parte de la venta** o **sumarle al costo**, y cuánto. Puedes poner tu propio precio |

- Lo que falta se marca en su campo. Si no sabes un costo, toca **«Ayúdame a calcular»**.
- **Si falta un costo, el precio sale «parcial»**: no te decimos un precio como si fuera seguro.
- En la cuenta gratis caben **2 cocinas** y **10 productos por cocina**.

## 4. Tus resultados

Al terminar ves tu cocina en pestañas:

| Pestaña | Para qué |
| --- | --- |
| 📲 **Compartir** | Tu enlace corto (`abretucocina.com/m/tu-cocina`), copiar el texto para WhatsApp, guardar la **imagen del menú**, imprimirlo y la **tarjeta con código QR** |
| 🖼️ **Cartel** | Imagen cuadrada para estados de WhatsApp, Instagram o Facebook |
| 🔒 **Costos** | Tu ficha privada: costo por porción, precio y lo que te queda. **Nadie más la ve** |
| 📈 **¿Y si vendo…?** | Simula cuánto te queda si vendes cierta cantidad |
| 📣 **Consejos** | Cómo anunciarte, texto de bienvenida y preguntas frecuentes listas para copiar |

- **✎ Editar datos** te regresa a los 4 pasos. Lo que cambies se actualiza solo en tu enlace: **no tienes que volver a compartirlo**.
- **Empezar otra** arma una cocina nueva.

## 5. Mis pedidos

Tus clientes piden desde tu enlace. Los pedidos llegan a **Mis pedidos** (desde tu cocina o desde Mi cuenta).

1. Toca **🔔 Avísame cuando llegue algo** para que tu celular te avise de cada pedido, aunque cierres la página. (En iPhone, primero agrega la página a tu pantalla de inicio.) O enciende el sonido y deja la pantalla abierta.
2. Cada pedido avanza con un botón:

```mermaid
stateDiagram-v2
  [*] --> nuevo: el cliente pide
  nuevo --> por_pagar: ✓ Sí puedo (transferencia)
  nuevo --> confirmado: ✓ Sí puedo (efectivo)
  por_pagar --> confirmado: ✓ Ya me pagó / Fiárselo
  confirmado --> listo: 🍳 Ya está listo
  listo --> entregado: 🛍️ Ya lo entregué
  nuevo --> cancelado: No puedo
  por_pagar --> cancelado: Cancelar
  confirmado --> cancelado: Cancelar
  entregado --> [*]
  cancelado --> [*]
```

- A cada paso puedes mandarle al cliente un **WhatsApp ya escrito** («tu pedido ya está, puedes pasar por él»).
- **Transferencias:** el cliente ve tu CLABE **solo después de que aceptas**. Manda foto o mensaje del comprobante; **tú revisas en tu banco** y tocas «Ya me transfirió». Una foto no prueba nada.
- Si marcas **listo** un pedido que es para otro día, te pregunta antes, para no avisarle al cliente antes de tiempo.
- **📦 Se acabó o quedan pocos:** pon cuántos te quedan; al llegar a 0 ya no se puede pedir.
- **Pausar:** deja de recibir pedidos un rato.
- **+ Anotar pedido:** para los que te llegan por teléfono o en persona.
- **⚙️ Ajustes:** que los pedidos **se acepten solos**, o en cuánto tiempo contestas tú.
- **🌙 Cerrar el día:** los entregados pasan a tu resumen (sin teléfonos ni direcciones de tus clientes). Lo pendiente se queda.

## 6. Mi cuenta

- Cambiar cómo te dicen y tu WhatsApp (también se cambia en tus menús).
- Cambiar tu correo (te llega un código al nuevo).
- **Mis cocinas:** abrir, seguir la que no terminaste o borrar.
- **🎙️ Conectar un asistente** (Muse u otro): toca «Darle permiso», copia la dirección y la **llave** (se muestra una sola vez) y pégalas en tu asistente. Después le puedes decir: «¿qué pedidos tengo?», «anota 2 roscas para Ana», «súbele 10 pesos a la rosca», «se acabaron». Si vuelves a crear la llave del mismo asistente, la anterior deja de servir. **Quitar** lo desconecta al momento.
- Cerrar tu cuenta en los demás celulares, o salir en este.

## 7. Tu privacidad

- Tu menú muestra solo lo público: nombre, productos, precios, horario, zona y tu WhatsApp de pedidos. **Nunca** tus costos, tu domicilio ni tu CLABE (esa solo la ve quien ya tiene un pedido aceptado).
- Puedes borrar tus cocinas y pedir que se borre tu cuenta (ver `/eliminacion-datos`).
