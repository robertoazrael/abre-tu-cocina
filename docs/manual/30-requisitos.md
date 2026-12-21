# Requisitos y casos de uso

## Actores

| Actor | Quién es | Cómo entra |
| --- | --- | --- |
| **Visitante** | Alguien que llega a la portada | Sin cuenta |
| **Cocinera** | Dueña de una o más cocinas | Código de 6 números a su correo |
| **Cliente** | Quien compra a una cocina | Sin cuenta, con el enlace del menú |
| **Asistente** | Muse, Dots u otro agente de IA de la cocinera | Llave `atc_…` de una cocina |
| **Administrador** | Dueño del proyecto o soporte | Código al correo, solo si está en `ADMIN_CORREOS` |
| **Gemini** (sistema externo) | Modelo de IA que entiende y redacta | Llave del servidor |
| **Reloj** (tiempo) | Vencimientos, fin de tandas, expiración de códigos y sesiones | — |

## Diagrama de casos de uso

```mermaid
flowchart LR
  V([Visitante]):::actor
  K([Cocinera]):::actor
  C([Cliente]):::actor
  A([Asistente]):::actor
  D([Administrador]):::actor
  G([Gemini]):::ext
  subgraph S[Abre tu cocina]
    direction TB
    UC1([CU-01 Contar qué cocina]):::uc
    UC2([CU-02 Crear cuenta / entrar]):::uc
    UC3([CU-03 Revisar y completar cocina]):::uc
    UC4([CU-04 Calcular costos y precio]):::uc
    UC5([CU-05 Publicar menú con enlace]):::uc
    UC6([CU-06 Compartir: imagen, cartel, QR]):::uc
    UC7([CU-07 Hacer pedido]):::uc
    UC8([CU-08 Seguir pedido]):::uc
    UC9([CU-09 Pagar por transferencia]):::uc
    UC10([CU-10 Atender pedidos]):::uc
    UC11([CU-11 Recibir avisos]):::uc
    UC12([CU-12 Administrar cuenta y cocinas]):::uc
    UC13([CU-13 Conectar asistente]):::uc
    UC14([CU-14 Operar por API]):::uc
    UC15([CU-15 Buscar y borrar cuentas]):::uc
    UC16([CU-16 Ajustar límites y excepciones]):::uc
    UC17([CU-17 Vigilar salud y uso]):::uc
  end
  V --> UC1
  V --> UC2
  K --> UC3
  K --> UC5
  K --> UC6
  K --> UC10
  K --> UC11
  K --> UC12
  K --> UC13
  C --> UC7
  C --> UC8
  C --> UC9
  C --> UC11
  A --> UC14
  D --> UC15
  D --> UC16
  D --> UC17
  UC1 -. incluye .-> UC2
  UC1 --- G
  UC3 -. incluye .-> UC4
  UC5 -. incluye .-> UC4
  UC14 -. extiende .-> UC10
  classDef actor fill:#FFD24D,stroke:#172448
  classDef ext fill:#eef2fb,stroke:#1645B9
  classDef uc fill:#fff,stroke:#1645B9
```

Mermaid no tiene un diagrama de casos de uso nativo; este usa la misma notación: actores fuera, casos de uso (óvalos) dentro del sistema, «incluye» y «extiende» con línea punteada.

## Casos de uso

| ID | Caso de uso | Actor | Resultado | Pantalla / ruta |
| --- | --- | --- | --- | --- |
| CU-01 | Contar qué cocina (texto o voz) y que la IA lo entienda | Visitante, Gemini | Registro con productos, costos y preguntas pendientes | Portada · `POST /api/agente` (entender) |
| CU-02 | Crear cuenta o entrar con código al correo | Visitante | Sesión en ese navegador | Acceso · `/api/codigo`, `/api/entrar`, `/api/registro` |
| CU-03 | Revisar y completar su cocina en 4 pasos | Cocinera | Cocina guardada (versión) | Entrevista · `POST /api/cocina` |
| CU-04 | Calcular costo por porción y precio | Sistema | Precio completo o **parcial** | `lib/costos.js` (en el navegador y el servidor) |
| CU-05 | Publicar su menú con enlace corto | Cocinera | `/m/<nombre>` vigente | `POST /api/publicar` |
| CU-06 | Compartir: texto, imagen, PDF, cartel, QR | Cocinera | Archivos e imágenes en su celular | Resultados (canvas en el navegador) |
| CU-07 | Hacer un pedido | Cliente | Pedido con folio, precio calculado por el servidor | Menú · `POST /m/<n>/pedido` |
| CU-08 | Seguir su pedido | Cliente | Estado actual | `GET /m/<n>/pedido/<id>` |
| CU-09 | Pagar por transferencia y mandar comprobante | Cliente | Comprobante para que ella revise | `POST /m/<n>/pedido/<id>/comprobante` |
| CU-10 | Atender pedidos: aceptar, cobrar, listo, entregar, cancelar, existencias, pausa, cerrar el día | Cocinera | Pedidos al día y resumen | Mis pedidos · `GET/POST /api/pedidos` |
| CU-11 | Recibir avisos en el celular | Cocinera, Cliente | Notificación push sin contenido | `sw.js`, `server/avisos.mjs` |
| CU-12 | Administrar cuenta y cocinas | Cocinera | Datos, correo, sesiones, cocinas | Mi cuenta · `/api/cuenta*`, `/api/cocinas` |
| CU-13 | Conectar o quitar un asistente | Cocinera | Llave (se ve una vez) | Mi cuenta · `POST /api/permisos` |
| CU-14 | Operar por API: ver menú y pedidos, anotar, avanzar, precio, destacar, existencias, pausa | Asistente | Cambios con `idempotency` | `/api/v1/*` |
| CU-15 | Buscar y borrar cuentas o cocinas | Administrador | Datos borrados, huella en bitácora | `/admin` · `/api/admin/*` |
| CU-16 | Cambiar límites gratis y excepciones | Administrador | Límites vigentes al momento | `/admin` Números / cuenta |
| CU-17 | Vigilar salud y uso; apagar IA; desconectar asistentes; medir y pasar fotos | Administrador | Panel al día | `/admin` Uso, Salud |

### Detalle de los casos principales

#### CU-01 Contar qué cocina

- **Precondición:** ninguna. Para usar la IA necesita cuenta (CU-02); su texto se conserva mientras la crea.
- **Flujo:** escribe o dicta (≤ 2,500 caracteres) → «Arma tu menú» → el servidor corre la fase *entender* → se abre la entrevista con lo encontrado y las preguntas.
- **Alternos:** IA apagada, sin llave o límite alcanzado → se arma un menú básico de ejemplo y ella completa a mano. Gemini falla → se conserva su texto y se ofrece llenarlo a mano.
- **Reglas:** la IA no inventa costos, precios, teléfonos ni horarios; la zona nunca es un domicilio; máximo 30 productos (10 en la cuenta gratis al guardar).

#### CU-07 Hacer un pedido

- **Precondición:** menú publicado y que reciba pedidos (forma de contacto y horario vigentes).
- **Flujo:** elige productos, día y hora válidos, entrega, pago y datos → el servidor valida contra el menú **vigente**, calcula total y envío, descuenta existencias y guarda con folio → se avisa a los celulares de la cocinera → el cliente puede mandar el WhatsApp ya escrito.
- **Alternos:** pausa, fuera de horario, se acabó o pide más de lo que queda → error claro y no se guarda. Reintento con el mismo `id` → no se duplica.

#### CU-10 Atender pedidos

- **Flujo:** ve los pedidos por día → acepta (efectivo → confirmado; transferencia → por pagar) → marca pagado → listo → entregado → cierra el día.
- **Reglas:** la CLABE solo aparece al cliente cuando el pedido fue aceptado; una foto de comprobante no confirma el pago; marcar listo/entregado un pedido de un día posterior pide confirmación; regresar un paso no avisa al cliente.

#### CU-14 Operar por API (asistente)

- **Precondición:** llave vigente de esa cocina.
- **Reglas:** toda escritura lleva `idempotency`; un cambio de precio de más de la mitad pide `confirmar: true`; no ve costos, CLABE, teléfonos ni direcciones; no puede cancelar pedidos ni crear o borrar productos.

## Reglas de negocio

| ID | Regla |
| --- | --- |
| RN-01 | Las cuentas las hace el código; la IA solo entiende y redacta |
| RN-02 | Si falta un costo, el precio es **parcial** y no se sugiere como seguro; nunca se dice «ganancia» |
| RN-03 | El menú público copia solo campos permitidos: nunca costos, margen, CLABE ni domicilio |
| RN-04 | Los precios y el total de un pedido los calcula el servidor con el menú vigente |
| RN-05 | Plan gratis: 2 cocinas por cuenta y 10 productos por cocina; quien ya tenía más lo conserva sin agregar; tope duro 30 |
| RN-06 | Saber el WhatsApp de una cocina nunca abre su cuenta |
| RN-07 | Al cerrar el día, el resumen se queda sin teléfono, dirección ni notas de clientes |
| RN-08 | Una llave por asistente y cocina: crear otra con el mismo nombre invalida la anterior |
| RN-09 | El uso se cuenta solo en cantidades, sin datos de personas |
| RN-10 | Se le habla a la cocinera sin tecnicismos («Arma tu menú», nunca «chatbot» ni «agente») |

## Requisitos no funcionales

| Tipo | Requisito | Cómo se cumple |
| --- | --- | --- |
| Usabilidad | Usable por personas mayores en celular | Pasos cortos, botones grandes, dictado, textos simples, pruebas con usuarios |
| Privacidad | Mínimos datos; nada sensible en el menú ni en el uso | `menuPublico`, huellas en lugar de datos, cortes sin contactos |
| Seguridad | Sin contraseñas; llaves nunca en el navegador ni en el repo | Código al correo, huellas SHA-256, variables de entorno |
| Costo | Operar casi gratis | Capas gratis, límites por IP, por instancia y por cuenta, interruptor de IA |
| Portabilidad | Salir de Netlify sin reescribir | `almacen.mjs`, servidor Node y Docker, script de mudanza |
| Mantenibilidad | Pocas piezas y probadas | Sin framework, 2 dependencias, 113 pruebas, Dependabot |
| Disponibilidad | Que un fallo de IA, correo o aviso no tumbe pedidos | Respaldo de modelos, modo de ejemplo, pedidos guardados antes de avisar |
| Concurrencia | Dos celulares a la vez no se pisan | Versiones y escritura condicionada (`reemplazar` con marca) |
