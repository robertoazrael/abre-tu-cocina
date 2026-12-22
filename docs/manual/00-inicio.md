# Abre tu cocina: el sistema de un vistazo

**Abre tu cocina** ([abretucocina.com](https://abretucocina.com)) ayuda a quien cocina en casa a vender: cuenta qué cocina, la IA le arma el menú con precios que cubren sus costos, y recibe un enlace para compartir por WhatsApp donde sus clientes hacen pedidos. Es gratis. Lo de pago serán ayudantes que le ahorran tiempo (revisar pagos, contestar por ella).

Esta documentación sirve a tres lectores:

| Si eres… | Empieza en |
| --- | --- |
| Quien va a usarlo (cocinera, cliente) | **Usuarios** → Manual de la cocinera |
| Quien lo administra (dueño, soporte) | **Administración** → Manual del panel |
| Quien lo va a mantener, comprar o extender | **Técnica** (de arriba abajo) y luego **Operación** |

Cada página abre del panorama al detalle: las secciones se abren y se cierran, y los diagramas se agrandan con un clic.

## Contexto: quién usa el sistema y con qué se conecta

```mermaid
flowchart LR
  cocinera([👩‍🍳 Cocinera]):::actor
  cliente([🧑 Cliente]):::actor
  admin([🛠️ Administrador]):::actor
  asistente([🤖 Asistente de IA<br/>Muse, Dots…]):::actor
  sistema[[Abre tu cocina<br/>abretucocina.com]]
  gemini[(Google Gemini<br/>IA)]:::ext
  resend[(Resend<br/>correos)]:::ext
  r2[(Cloudflare R2<br/>fotos)]:::ext
  push[(Servicios de avisos<br/>Google, Apple, Mozilla)]:::ext
  wa[(WhatsApp<br/>de cada quien)]:::ext
  cocinera -- arma su menú, atiende pedidos --> sistema
  cliente -- ve el menú y pide --> sistema
  admin -- /admin --> sistema
  asistente -- /api/v1 con su llave --> sistema
  sistema -- entender y redactar --> gemini
  sistema -- códigos para entrar --> resend
  sistema -- guarda fotos --> r2
  sistema -- notificación sin contenido --> push
  cliente -. manda su pedido .-> wa
  cocinera -. le contesta .-> wa
  classDef actor fill:#FFD24D,stroke:#172448
  classDef ext fill:#eef2fb,stroke:#1645B9
```

WhatsApp no está conectado al sistema: el cliente y la cocinera usan su propio WhatsApp con mensajes que el sistema les deja escritos. El pedido siempre queda guardado en el sistema, aunque el mensaje no se mande.

## Qué hace, en 6 pasos

1. **Cuenta** qué cocina, escribiendo o dictando («Hago pozole los domingos, el litro me sale en 45 y lo doy en 90»).
2. La **IA lo entiende** y llena un registro: productos, ingredientes, costos, horario, entrega, pago.
3. Ella **revisa y completa** en 4 pasos cortos. El **código** (no la IA) calcula costo por porción y precio.
4. Recibe su **menú con enlace corto** (`abretucocina.com/m/su-cocina`), un cartel, un QR y su ficha privada de costos.
5. Sus **clientes piden** desde el enlace; el pedido llega a **Mis pedidos** y le avisa al celular.
6. Ella lo **acepta, cobra y entrega**; a cada paso le manda al cliente un WhatsApp ya escrito.

## Piezas principales

| Pieza | Qué es | Dónde está |
| --- | --- | --- |
| App de la cocinera | Página sin framework: entrevista, resultados, Mi cuenta, Mis pedidos | `public/index.html`, `public/app.js`, `public/puesto.js` |
| Menú del cliente | Página autocontenida que pide y sigue el pedido | `public/menu.html` |
| Reglas compartidas | Esquema, costos, ventas, cartel: las usan navegador y servidor | `public/lib/*.js` |
| Servidor | Un solo enrutador para Netlify y para Docker | `server/http.mjs` y módulos de `server/` |
| Agente de IA | Gemini decide, las herramientas son código | `server/agente.mjs` |
| Datos | Clave-valor: Netlify Blobs o archivos JSON | `server/almacen.mjs` |
| Panel | Administración, salud y uso | `public/admin.*`, `server/admin.mjs`, `server/salud.mjs`, `server/uso.mjs` |
| Asistentes | API con llave para Muse u otros | `server/asistentes.mjs` |

## Números del proyecto (diciembre de 2026)

- Unas 10,000 líneas de código propio, sin framework. Dos dependencias: `@netlify/blobs` y `qrcode-generator`.
- 113 pruebas automáticas (`npm test`).
- Producción en Netlify (`abretucocina.com`), sitio de pruebas `abre-tu-cocina-stg.netlify.app`. También corre en Docker.

## Cómo mantener esta documentación

- Las páginas son Markdown en `docs/manual/`. El número del archivo dice la sección.
- Los diagramas son texto (Mermaid) dentro del mismo Markdown: se cambian como cualquier línea y se revisan en git.
- Después de editar, `npm run docs` vuelve a armar `docs/manual.html`. Se abre con doble clic y funciona sin internet: marked y Mermaid van dentro del archivo (copias fijas en `docs/manual/vendor`).
- Regla: **quien cambia el comportamiento cambia la página** en el mismo commit. Si agregas un almacén, actualiza «Datos»; si agregas una ruta, «API»; si cambias una pantalla, «Pantallas» y el manual de usuario.
