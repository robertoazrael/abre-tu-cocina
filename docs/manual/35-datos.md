# Datos: modelo entidad-relación y almacenes

No hay base de datos relacional. Todo se guarda como **documentos JSON clave-valor** en 15 «almacenes» (`ALMACENES` en `server/almacen.mjs`): en Netlify son *stores* de Netlify Blobs; en Docker, una carpeta por almacén con un archivo por clave. Las «relaciones» son identificadores dentro de los documentos, y el código las mantiene.

## Diagrama entidad-relación

```mermaid
erDiagram
  PROSPECTOS ||--o{ COCINAS : "cocinasIds / dueno"
  PROSPECTOS ||--o{ SESIONES : "clave"
  PROSPECTOS ||--o{ CONTACTOS : "cuenta (huella de WhatsApp/correo)"
  PROSPECTOS ||--o{ MENUS : "menus[] / dueno"
  PROSPECTOS |o--o{ LLAVES : "cuentas antiguas"
  CODIGOS }o--|| PROSPECTOS : "huella del correo"
  COCINAS ||--o| MENUS : "slug / cocina"
  COCINAS ||--|| PUESTOS : "mismo id"
  COCINAS ||--o{ FOTOS : "prefijo de huella"
  COCINAS ||--o| PERMISOS_COCINA : "cocina-<id>"
  PERMISOS_COCINA ||--o{ PERMISOS_LLAVE : "lista[].huella"
  PUESTOS ||--o{ COMPROBANTES : "pedido id"
  DISPOSITIVOS ||--o{ MENUS : "menus[] (sin cuenta)"
  USO }o--o{ PERMISOS_LLAVE : "asistentes[id]"

  PROSPECTOS {
    string clave PK "id al azar"
    string alias
    string whatsapp
    string correo
    bool correoVerificado
    bool aceptaContacto
    string[] cocinasIds FK
    string[] menus FK
    int cocinas "usadas con IA"
    object limites "excepción"
    int ronda "sesiones vigentes"
    date creado
  }
  COCINAS {
    uuid id PK
    string dueno FK
    object registro "completo, privado"
    string slug FK
    int version
    date actualizado
  }
  MENUS {
    string slug PK
    object menu "público"
    string dueno FK
    uuid cocina FK
    bool ejemplo
  }
  PUESTOS {
    uuid cocina PK
    int v
    int folio
    bool pausado
    bool automatico
    int espera
    object quedan
    object[] pedidos
    object[] cortes
    string[] avisos "endpoints push"
  }
  COMPROBANTES {
    uuid id PK "id del pedido"
    uuid cocina FK
    string imagen "base64"
  }
  SESIONES {
    string token PK
    string clave FK
    int ronda
    date creado
  }
  CONTACTOS {
    string huella PK "sha de tipo:valor"
    string cuenta FK
  }
  CODIGOS {
    string huella PK
    string codigoHuella
    int intentos
    date vence
  }
  FOTOS {
    string id PK "prefijo-aleatorio"
    string imagen "solo si no hay R2"
  }
  PERMISOS_COCINA {
    string clave PK "cocina-<id>"
    object[] lista "id, nombre, creado, huella"
    object[] hechos "idempotencia"
  }
  PERMISOS_LLAVE {
    string huella PK "sha de la llave"
    string id
    uuid cocina FK
    string dueno FK
  }
  DISPOSITIVOS {
    string huella PK
    string[] menus
  }
  USO {
    string clave PK "dia-AAAA-MM-DD"
    object ia
    int[] iaHoras
    object correos
    object asistentes
  }
```

## Almacenes uno por uno

| Almacén | Clave | Contenido | Datos personales | Se borra |
| --- | --- | --- | --- | --- |
| `prospectos` | id al azar | Cuenta: alias, WhatsApp, correo, cocinas, menús, excepción, ronda | **Sí** | Al borrar la cuenta |
| `contactos` | huella de `whatsapp:`/`correo:` | `{cuenta, desde}`: evita duplicar cuentas y regalar cupo | Solo huella | Con la cuenta |
| `llaves` | huella | Llaves de cuentas antiguas (ya no se crean) | No | Al registrar correo |
| `codigos` | huella del correo · `pase-<id>` | Código vigente (huella), intentos, enlace de un uso; pase de registro | Solo huella | Vencen (10 min) / con la cuenta |
| `sesiones` | token | Navegadores con sesión: `{clave, ronda, creado}` | No | Salir, cerrar otras, borrar cuenta |
| `cocinas` | uuid | Cocina completa: registro con costos y CLABE | **Sí (CLABE, titular)** | Borrar cocina |
| `menus` | slug | Menú público ya limpio, dueño, cocina, si es ejemplo | Contacto de pedidos | Borrar cocina |
| `dispositivos` | huella del dispositivo | Enlaces de ejemplo creados sin cuenta | No | — |
| `puestos` | id de cocina | Pedidos activos (con nombre, WhatsApp, dirección del cliente), existencias, cortes, endpoints push | **Sí (clientes)** | Cerrar el día limpia contactos; borrar cocina |
| `comprobantes` | id del pedido | Foto del comprobante | Sí | Al cerrar el día |
| `ajustes` | `limites` · `interruptores` · `avisos` | Límites gratis, IA apagada, llaves VAPID | No | — |
| `fotos` | `prefijo-aleatorio` | Foto en base64 **solo si R2 no está configurado** | Imagen | Al dejar de usarse |
| `permisos` | `cocina-<id>` · huella de llave | Lista de asistentes y registro de idempotencia; llave → cocina | No | Quitar permiso / borrar cocina |
| `admin` | `sesion-<token>` · `bitacora` · `salud` · `vencimientos` · `espacio` | Panel | Bitácora solo con huellas | Sesiones vencen en 12 h |
| `uso` | `dia-AAAA-MM-DD` | Conteos por día y hora | No | — (pequeño) |

Fuera del almacén:

- **Cloudflare R2:** `cocinas/<huella de 12 de la cocina>/<16 hex>.jpg`. El registro solo guarda el identificador (`<huella>-<16 hex>`).
- **Navegador (`localStorage`):** borrador de la cocina, sesión, avisos activados, último pedido del cliente.

## Formatos clave

- **Registro** (privado): ver tabla en el anexo «Arquitectura» y `public/lib/esquema.js` (`registroVacio`, `normalizarRegistro`).
- **Menú público** (`/m/<slug>/menu.json`): formato estable documentado en el anexo «Menú en JSON».
- **Pedido:** `{ id, folio, creado, cambio, estado, pagado, origen (cliente | cocina), nombre, tel, modo (recoger | domicilio), dir, dia, hora, abre, pago (efectivo | transferencia), billete, notas, items[{nombre, cant, precio, sub}], envio, total, motivo, comprobante, aviso }`. `origen: cocina` incluye los que anota ella y los de su asistente; esos nacen `confirmado`.

## Integridad y concurrencia

- **Escritura condicionada:** `leerConMarca` + `reemplazar(nombre, clave, valor, marca)` solo escribe si nadie cambió el dato (ETag en Blobs, huella del contenido en archivos). `cambiar(nombre, clave, fn)` reintenta el ciclo. Lo usan puestos, permisos, uso y cocinas.
- **Versiones:** la cocina sube `version`; guardar sobre una vieja devuelve 409 con la vigente.
- **Idempotencia:** el `id` del pedido lo genera el celular del cliente; el asistente manda `idempotency` y se guarda en `permisos/cocina-<id>.hechos`.
- **Huellas:** SHA-256 para correos, WhatsApp, llaves, códigos y dispositivos. Permite buscar sin guardar el dato.

## Respaldos y mudanza

`npm run mudanza -- <origen> <destino>` copia **todos** los almacenes de la lista `ALMACENES` entre Netlify Blobs y una carpeta. La copia lleva datos personales: guardarla cifrada y nunca en el repo. Las fotos en R2 no se copian con este script (se respaldan en Cloudflare). Detalle en el anexo «Mudanza». En el VPS, producción se respalda sola cada noche (ver Operación → Respaldos).
