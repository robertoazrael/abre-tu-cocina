# Análisis: modelo del dominio

## Glosario

| Término | Significado |
| --- | --- |
| **Cuenta** (`prospectos`) | La persona que cocina: apodo, WhatsApp, correo, sus cocinas y enlaces. El almacén conserva el nombre antiguo «prospectos» |
| **Cocina** | Un negocio de una cuenta, con su **registro** completo (incluye costos y CLABE). Una cuenta gratis tiene hasta 2 |
| **Registro** | El dato central: negocio, horario, entrega, pedido, productos, meta, textos, cartel (`public/lib/esquema.js`) |
| **Menú** | La versión **pública** de una cocina, con enlace corto `/m/<slug>`. Se recalcula al guardar |
| **Puesto** | El estado de ventas de una cocina: pedidos, existencias (`quedan`), pausa, folio, cortes, avisos |
| **Pedido** | Lo que pide un cliente o anota la cocinera/asistente, con folio y estado |
| **Corte** | Resumen de un día cerrado, sin datos de clientes |
| **Tanda** | Periodo de venta por pedido (abre, cierra, entrega) que puede repetirse |
| **Comprobante** | Foto o mensaje de transferencia de un pedido; solo lo ve la dueña |
| **Permiso / llave** | Autorización de un asistente para una cocina; se guarda solo la huella |
| **Huella** | SHA-256 de un dato (correo, llave, código) para buscar sin guardar el dato |
| **Parcial** | Resultado de costo con datos faltantes: no se sugiere como precio seguro |
| **Excepción** | Límites distintos para una cuenta (base de planes de pago), con fecha opcional |

## Modelo de clases del dominio

```mermaid
classDiagram
  direction LR
  class Cuenta {
    alias
    whatsapp
    correo
    correoVerificado
    cocinasIds[]
    menus[]
    limites: Excepcion
    ronda
  }
  class Cocina {
    id
    dueno
    registro: Registro
    slug
    version
  }
  class Registro {
    negocio
    horario
    entrega
    pedido
    productos[]
    meta
    textos
    cartel
  }
  class Producto {
    id
    nombre
    descripcion
    emoji / foto
    unidad
    opciones[]
    ingredientes[]
    rendimiento
    empaque
    otrosCostos
    precioManual
    destacado
  }
  class Menu {
    slug
    menu (público)
    dueno
    cocina
    ejemplo
  }
  class Puesto {
    v
    folio
    pausado
    automatico
    espera
    quedan
    avisos[]
  }
  class Pedido {
    id
    folio
    estado
    pagado
    origen
    nombre
    modo
    dia / hora
    items[]
    total
  }
  class Corte {
    dia
    totales
  }
  class Permiso {
    id
    nombre
    huella
    creado
  }
  class Sesion {
    token
    clave
    ronda
  }
  Cuenta "1" --> "0..2+" Cocina : es dueña
  Cuenta "1" --> "*" Sesion
  Cocina "1" *-- "1" Registro
  Registro "1" *-- "1..30" Producto
  Cocina "1" --> "0..1" Menu : publica
  Cocina "1" --> "1" Puesto : vende en
  Puesto "1" *-- "*" Pedido
  Puesto "1" *-- "*" Corte
  Cocina "1" --> "0..3" Permiso : asistentes
  Pedido "1" --> "0..1" Comprobante
```

## Ciclo de vida del pedido

```mermaid
stateDiagram-v2
  direction LR
  [*] --> nuevo: cliente pide (venta manual)
  [*] --> confirmado: anotado por ella o asistente / se aceptan solos
  nuevo --> por_pagar: acepta · transferencia sin pagar
  nuevo --> confirmado: acepta · efectivo
  por_pagar --> confirmado: pagado o fiado
  confirmado --> listo
  listo --> entregado: pagado / me lo debe
  entregado --> entregado: ya me pagó (pagado=true)
  nuevo --> cancelado
  por_pagar --> cancelado
  confirmado --> cancelado
  listo --> cancelado
  entregado --> listo: ↩ regresar
  listo --> confirmado: ↩ regresar
  entregado --> corte: cerrar el día
  cancelado --> corte: cerrar el día
  corte --> [*]
```

- Regresar un paso no avisa al cliente.
- `pagado` es independiente del estado (se puede entregar fiado).
- Al cerrar el día, entregados y cancelados pasan al corte; lo pendiente se queda.

## Ciclo de vida de una cocina

```mermaid
stateDiagram-v2
  direction LR
  [*] --> borrador: escribe o dicta (solo en su celular)
  borrador --> guardada: crea cuenta y termina la entrevista
  guardada --> publicada: pide enlace corto
  publicada --> publicada: guarda cambios (menú al día)
  publicada --> pausada: pausa pedidos
  pausada --> publicada
  guardada --> [*]: borrar
  publicada --> [*]: borrar (borra pedidos y fotos)
```

## Cálculo de costos y precio

```mermaid
flowchart LR
  I[Ingredientes de la tanda] --> S((Σ))
  O[Gas, luz, otros] --> S
  S --> D[÷ rendimiento]
  D --> E[+ empaque]
  E --> CP[Costo por porción]
  CP --> M{Modo}
  M -- margen --> PM[precio = costo ÷ 1 − %]
  M -- recargo --> PR[precio = costo × 1 + %]
  PM & PR --> RD[Redondeo hacia arriba<br/>a múltiplos de $5 desde $20]
  RD --> PF[Precio sugerido]
  MAN[Precio manual] -. sustituye .-> PF
  F{¿Falta algún costo?} -. sí .-> PAR[PARCIAL: no se sugiere]
```

Implementación: `public/lib/costos.js` (funciones puras). Detalle y fórmulas en el anexo «Arquitectura».

## Reglas de venta (horario y tandas)

- **Semanal:** días y horas fijos; se puede pedir con `diasAntes` y hasta `cierranAntes`.
- **Temporada / por pedido:** `pedidosAbren` → `pedidosCierran` (periodo para pedir), entrega `desde`–`hasta` de `abre` a `cierra`, reparto `domAbre`–`domCierra`, `repite` (semana, quincena, mes). Solo se guarda la primera tanda; `proximasTandas()` calcula las siguientes.
- Zona horaria por cocina (`horario.zonaHoraria`; si falta, `America/Mexico_City`). El servidor actualiza las fechas vigentes al abrir el menú (`menuAlDia`).
- Cerrar el día guarda el corte (productos, totales, folio, nombre y total de cada pedido; sin teléfono, dirección ni notas), quita entregados y cancelados de ese día y reinicia las existencias (`quedan`).

Implementación: `public/lib/ventas.js`; pruebas: `tests/ventas.test.mjs`.
