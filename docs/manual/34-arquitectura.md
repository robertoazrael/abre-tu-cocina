# Diseño: arquitectura, componentes y despliegue

## Principios

1. **La IA entiende y redacta; el código cuenta y decide qué se publica.** Ningún precio, costo ni dato privado depende del modelo.
2. **Una sola implementación de cada regla.** `public/lib/*.js` lo importan el navegador y el servidor.
3. **Pocas piezas.** HTML y JavaScript sin framework ni paso de compilación; dos dependencias.
4. **Portátil.** Netlify hoy; Docker mañana sin reescribir: solo cambia dónde se guarda (`almacen.mjs`).
5. **Fallar sin perder ventas.** Si falla la IA, el correo o un aviso, el pedido ya quedó guardado.

## Vista de capas

```mermaid
flowchart TB
  subgraph Cliente["Navegadores"]
    APP[App de la cocinera<br/>index.html · app.js · puesto.js · app.css]
    MENU[Menú del cliente<br/>menu.html autocontenido]
    ADM[Panel<br/>admin.html · admin.js]
    SW[Service worker<br/>sw.js]
  end
  subgraph Compartido["Reglas compartidas · public/lib"]
    ESQ[esquema.js<br/>registro, menú público]
    COS[costos.js]
    VEN[ventas.js<br/>horarios y tandas]
    GRA[cartel.js · imagen-menu.js · tarjeta-qr.js · foto.js · color.js]
  end
  subgraph Servidor["Servidor · server/"]
    HTTP[http.mjs<br/>enrutador único]
    NEG[Negocio<br/>prospectos · acceso · cocinas · menus · pedidos · asistentes · limites]
    IA[agente.mjs · ejemplo.mjs]
    OPS[admin · salud · uso]
    INF[Infraestructura<br/>almacen · fotos · correo · avisos]
  end
  APP --> HTTP
  MENU --> HTTP
  ADM --> HTTP
  APP -.importa.-> Compartido
  MENU -.datos ya armados.-> HTTP
  HTTP --> NEG & IA & OPS
  NEG -.importa.-> Compartido
  IA -.importa.-> Compartido
  NEG & IA & OPS --> INF
```

## Diagrama de componentes

```mermaid
flowchart LR
  subgraph server
    http[[http.mjs]]
    acceso[acceso.mjs<br/>códigos al correo]
    prosp[prospectos.mjs<br/>cuentas y sesiones]
    coc[cocinas.mjs<br/>guardar y versión]
    men[menus.mjs<br/>enlace corto y HTML]
    ped[pedidos.mjs<br/>puesto y estados]
    asis[asistentes.mjs<br/>API v1 con llave]
    lim[limites.mjs]
    agente[agente.mjs<br/>bucle con herramientas]
    ejemplo[ejemplo.mjs<br/>sin IA]
    admin[admin.mjs]
    salud[salud.mjs]
    uso[uso.mjs]
    alm[(almacen.mjs<br/>clave-valor)]
    fotos[fotos.mjs<br/>R2 firmado S3]
    correo[correo.mjs<br/>Resend]
    avisos[avisos.mjs<br/>Web Push VAPID]
  end
  http --> acceso & prosp & coc & men & ped & asis & agente & admin & salud & uso & fotos
  acceso --> correo & prosp
  coc --> lim & men & fotos
  ped --> avisos & men
  asis --> ped & men & coc
  agente --> ejemplo
  admin --> prosp & coc & salud & lim
  salud --> uso & fotos & asis
  correo --> uso
  acceso & prosp & coc & men & ped & asis & lim & admin & salud & uso & avisos & fotos --> alm
```

| Componente | Responsabilidad | Interfaz principal |
| --- | --- | --- |
| `http.mjs` | Enruta, límites por IP, tamaños, sesiones, errores sin datos sensibles | `manejar(req, {ip, plantilla})` |
| `acceso.mjs` | Códigos de 6 números, enlaces de un uso, pases | `mandarCodigo`, `comprobar` |
| `prospectos.mjs` | Cuentas, contactos apartados, sesiones con ronda, CSV | `registrar`, `sesion`, `actualizarCuenta` |
| `cocinas.mjs` | Guardar con versión, límites del plan, limpiar fotos, borrar | `guardarCocina`, `borrarCocina` |
| `menus.mjs` | Enlace corto, dueño del enlace, HTML del menú | `publicar`, `obtenerFicha`, `htmlMenu` |
| `pedidos.mjs` | Puesto, pedidos, estados, existencias, cortes, comprobantes | `recibirPedido`, `accionPuesto`, `verPuesto`, `recibirComprobante` |
| `asistentes.mjs` | Permisos y API `/api/v1` con OpenAPI e idempotencia | `permisos`, `permisoDe`, `atenderAsistente` |
| `agente.mjs` | Bucle de Gemini con herramientas, respaldo de modelos, tiempos | `ejecutarAgente` |
| `almacen.mjs` | Netlify Blobs o archivos; escritura condicionada | `leer`, `guardar`, `crear`, `reemplazar`, `cambiar`, `listar` |
| `fotos.mjs` | R2 (S3 firmado sin librerías) o almacén | `subirFoto`, `verFoto`, `pasarFotosAR2` |
| `correo.mjs` | Resend; en pruebas, buzón en memoria | `mandar` |
| `avisos.mjs` | Web Push sin contenido; llaves VAPID propias | `avisar`, `llavePublica` |
| `admin/salud/uso` | Panel, versiones, servicios, conteos | rutas `/api/admin/*` |

## Diagrama de despliegue (producción)

```mermaid
flowchart TB
  subgraph Disp["Dispositivos"]
    cel[📱 Celular / computadora<br/>navegador]
  end
  subgraph Netlify["Netlify · sitio abre-tu-cocina"]
    cdn[CDN<br/>.publicar/ estático<br/>index, menu, admin, js, css, img]
    fn[Function api.mjs<br/>Node 24 · esbuild<br/>/api/* y /m/*]
    blobs[(Netlify Blobs<br/>15 almacenes)]
  end
  subgraph Cloudflare
    r2[(R2 abretucocina-fotos<br/>cocinas/huella/foto.jpg)]
  end
  subgraph Google
    gem[Gemini API]
    fcm[FCM push]
  end
  resend[Resend API<br/>correo desde abretucocina.com]
  apns[Apple / Mozilla push]
  gh[GitHub<br/>robertoazrael/abre-tu-cocina<br/>Actions + Dependabot]
  dev[💻 Computadora del dueño<br/>netlify deploy]
  cel -- HTTPS --> cdn
  cel -- HTTPS --> fn
  fn --> blobs
  fn -- S3 firmado --> r2
  fn -- x-goog-api-key --> gem
  fn -- Bearer --> resend
  fn -- VAPID --> fcm & apns
  fcm & apns -. notificación .-> cel
  dev -- push --> gh
  dev -- deploy --> Netlify
```

- **Producción:** `abretucocina.com` (sitio Netlify `abre-tu-cocina`). **Pruebas:** `abre-tu-cocina-stg.netlify.app` (sitio `abre-tu-cocina-stg`, R2 `abretucocina-fotos-stg`). Los dos tienen sus propios datos y variables.
- Los sitios **no están ligados a git**: se publican desde la computadora (ver Operación).
- La página del proyecto (`proyecto.abretucocina.com`) es otro sitio estático (`presentacion/`).

## Despliegue alternativo: Docker

```mermaid
flowchart LR
  inter[Internet] --> proxy[Proxy HTTPS<br/>Caddy / Nginx / Cloudflare]
  proxy --> cont[Contenedor node:24-alpine<br/>server/servidor.mjs :8080<br/>sirve .publicar + /api + /m]
  cont --> vol[(Volumen /datos<br/>JSON por almacén)]
  cont --> ext[R2 · Gemini · Resend · Push]
```

Un solo contenedor (los datos en archivos no admiten varios a la vez). Healthcheck en `/salud`. Mudanza de datos con `npm run mudanza` (anexo «Mudanza»).

## Decisiones de diseño

| Decisión | Por qué | Alternativa descartada |
| --- | --- | --- |
| Sin framework ni build (solo copia con hash de versión) | Cualquiera lo entiende; nada se rompe al actualizar | React/Astro |
| Clave-valor con escritura condicionada | Sin base de datos que administrar; suficiente para miles de cocinas | Postgres (se puede escribir otro `almacen.mjs`) |
| Un documento «puesto» por cocina | Pedidos de una cocina se leen y escriben juntos; versión para sondeo barato | Un documento por pedido |
| Sondeo cada 8 s en lugar de WebSocket | Funciona en funciones serverless sin estado | WebSockets / tiempo real |
| Web Push sin contenido | Los datos del cliente no pasan por Google ni Apple; sin librerías | Notificación con texto |
| Firma S3 propia para R2 | Sin SDK de AWS (pesado) | `@aws-sdk/client-s3` |
| Panel en el mismo sitio | Usa el mismo `almacen.mjs`; no abre otra API a los datos | App de administración aparte |
| Código al correo en vez de contraseña | Nada que olvidar ni filtrar | Contraseña o login social |
| WhatsApp por enlace `wa.me` | Gratis y sin aprobación de Meta | API de WhatsApp Business (en el roadmap) |
| Cartel en `<canvas>` | Gratis y con precios exactos | Imágenes con IA que pueden inventar texto |
