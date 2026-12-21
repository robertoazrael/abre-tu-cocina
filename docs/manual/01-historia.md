# Historia, propósito y modelo de negocio

## De dónde viene

**Abre tu cocina** nace de una idea de Roberto Medina (Robert Dev): ayudar a negocios pequeños que **no pueden contestar mientras trabajan** y pierden clientes por eso. Las **cocineras de casa** son el caso más claro: cocinan, entregan y cobran, y los mensajes se quedan sin respuesta.

Se empezó por la cocina por tres razones:

1. **Una historia cercana:** el pozole de la mamá de Roberto. Como ella, miles de personas cocinan delicioso y podrían vender un poco más de lo que ya hacen para su familia.
2. **Una oportunidad:** el **Deskathon 2026** (10 de diciembre de 2026) pedía un agente de IA útil. En una tarde se construyó la primera versión, y se siguió mejorando con pruebas reales.
3. **Es el caso más simple y más compartible:** casi todo el mundo quiere vender comida alguna vez (para una fecha especial, para completar el gasto), y un menú se comparte solo.

## El problema que resuelve

Quien cocina en casa no sabe por dónde empezar:

- **Qué vender y a cuánto.** Pone el precio «a ojo» y a veces pierde sin darse cuenta.
- **Cómo anunciarse** desde el celular, con algo que se vea bien.
- **Cómo recibir pedidos** sin perderlos entre mensajes, ni perder la venta cuando está ocupada cocinando.
- **Cómo cobrar** por transferencia sin que la engañen con comprobantes falsos.

## Para quién es (y cómo le hablamos)

- Mujeres y hombres que cocinan en casa, muchas veces de más de 50 años, que usan WhatsApp pero no «sistemas».
- Negocio **informal**: sin RFC, sin facturas, sin trámites. Nada del sistema debe pedir papeles.
- Se le habla en su idioma: «Arma tu menú», «Mis pedidos», «Por dentro». **Nunca** «chatbot», «agente», «IA» en lo que ella ve.

## Modelo de negocio

```mermaid
flowchart LR
  A[Gratis: armar su cocina,<br/>menú, cartel, QR,<br/>recibir pedidos] --> B{¿Sigue vendiendo<br/>y le falta tiempo?}
  B -- no --> C[Nos costó centavos<br/>y nos dio prospecto]
  B -- sí --> D[Renta mensual<br/>~200–300 MXN:<br/>ayudantes básicos]
  D --> E[Paquetes mayores<br/>~400–500 MXN:<br/>marketing, voz, conexiones]
```

- **Lo gratis es la demo.** Puede armar su cocina, publicar y recibir pedidos sin pagar nunca. La mayoría usará solo eso, quizá una vez.
- **Se cobra por ahorrar tiempo**, como una renta parecida al plan del celular, pagando un solo mes si quiere: revisar pagos (comprobantes y luego avisos del banco), contestar dudas por ella, más de 2 cocinas o más de 10 productos.
- **Paquetes mayores** para quien ya vende y ve retorno: marketing (imágenes, videos), canal de voz, conexión con WhatsApp u otros sistemas.
- **Se vende con su propia herramienta:** la idea es que Abre tu cocina tenga su propio asistente que atienda y cobre; quien lo ve trabajar quiere lo mismo para su cocina.

## Línea de tiempo

| Fecha | Hito |
| --- | --- |
| Antes | Idea de un ayudante para quien no puede contestar mientras trabaja |
| 10 dic 2026 | Deskathon: primera versión en una tarde (entrevista, agente, menú, cartel, ficha de costos) |
| Dic 2026 | Segunda versión tras probarla: registro sin «código de demo», enlaces cortos, imagen, PDF y QR |
| Dic 2026 | Cuentas con código al correo, cocinas en el servidor, pedidos con estados, transferencias con comprobante, avisos al celular |
| Dic 2026 | Conexión para asistentes (Muse), primer cocinero real probándolo |
| 20–21 dic 2026 | Panel de administración: búsqueda y borrado, límites del plan gratis, salud técnica, uso; fotos a Cloudflare R2; dictado; logo nuevo |

El detalle de cómo se construyó con un agente está en el anexo **«Cómo se construyó»**.

## Lo que aprendimos de usuarios reales

- El «código de demo» no lo entendía ni quien pidió la app: se cambió por un registro ligero.
- Un pedido guardado solo en el celular **se perdió**: desde entonces todo pedido vive en el servidor.
- El primer cocinero real pidió: vender por tandas (Roscas de Reyes para el 5 y 6 de enero), sus fotos, su propia marca y anotar pedidos hablando. Todo eso ya existe.
- La gente «hace mucho rollo» al contar: el relato pasó de 1,200 a 2,500 caracteres y se puede dictar también en la computadora.
