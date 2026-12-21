# Flujos: diagramas de secuencia

## Entrar con código al correo

```mermaid
sequenceDiagram
  actor K as Cocinera
  participant A as app.js
  participant H as http.mjs
  participant X as acceso.mjs
  participant R as Resend
  participant D as almacén
  K->>A: escribe su correo
  A->>H: POST /api/codigo {correo}
  H->>X: mandarCodigo
  X->>D: codigos/<huella> (huella del código, 10 min, 5 intentos)
  X->>R: correo con código (y enlace de un uso si ya tiene cuenta)
  H-->>A: {ok, oculto: "lu•••@gmail.com"}
  K->>A: escribe los 6 números
  A->>H: POST /api/entrar {correo, codigo}
  H->>X: comprobar
  alt ya tiene cuenta
    X->>D: sesiones/<token>
    H-->>A: {token}
  else correo nuevo
    X->>D: codigos/pase-<id>
    H-->>A: {pase}
    K->>A: apodo + WhatsApp
    A->>H: POST /api/registro {pase, alias, whatsapp}
    H->>D: prospectos, contactos, sesiones
    H-->>A: {token}
  end
```

## Armar el menú con IA (fase *entender*)

```mermaid
sequenceDiagram
  actor K as Cocinera
  participant A as app.js
  participant H as http.mjs
  participant G as agente.mjs
  participant M as Gemini
  participant T as Herramientas (código)
  participant U as uso.mjs
  K->>A: relato (texto o dictado)
  A->>H: POST /api/agente {accion: entender, relato} + x-sesion
  H->>H: ¿IA prendida? límites por IP, instancia y cuenta
  alt sin IA (apagada, sin llave, ejemplo)
    H->>U: anotarIA(apagada | sinLlave | manual)
    H->>G: ejecutar con ejemplo.mjs (guion fijo)
  else con IA
    H->>G: ejecutarAgente
    loop hasta terminar o 24 s
      G->>M: instrucciones + relato + herramientas
      M-->>G: llamada a herramienta
      G->>T: registrar_negocio / calcular_costo / pedir_datos
      T-->>G: resultado o rechazo con cómo corregir
    end
    Note over G,M: si un modelo falla (404, 429, 503, tarda) se prueba el siguiente
    H->>U: anotarIA(ok | relevo | falla)
  end
  H-->>A: registro + faltantes + preguntas + bitácora de herramientas
  A->>K: entrevista con lo encontrado
```

La fase *generar* es igual con `calcular_precios`, `redactar_textos`, `armar_menu_publico` y `generar_cartel`, **sin enviar costos al modelo**. Si el modelo no llama una herramienta obligatoria, el código la ejecuta y lo marca.

## Guardar y publicar

```mermaid
sequenceDiagram
  actor K as Cocinera
  participant A as app.js
  participant H as http.mjs
  participant C as cocinas.mjs
  participant L as limites.mjs
  participant N as menus.mjs
  participant D as almacén
  K->>A: termina la entrevista
  A->>H: POST /api/cocina {id, registro, version}
  H->>C: guardarCocina
  C->>L: limitesDe(cuenta)
  C->>C: normalizarRegistro + revisarProductos
  alt versión vieja
    C-->>A: 409 con la cocina vigente
  else pasa el límite
    C-->>A: 409 limiteProductos
  else bien
    C->>D: cocinas/<id> (version+1, escritura condicionada)
    opt ya tiene enlace
      C->>N: menús al día (menuPublico)
      N->>D: menus/<slug>
    end
    C-->>A: {cocina}
  end
  A->>H: POST /api/publicar {cocina}
  H->>N: publicar → slug único
  H-->>A: abretucocina.com/m/<slug>
```

## Un cliente pide

```mermaid
sequenceDiagram
  actor Cl as Cliente
  participant M as menu.html
  participant H as http.mjs
  participant P as pedidos.mjs
  participant D as almacén (puestos)
  participant V as avisos.mjs
  participant S as Push (Google/Apple)
  actor K as Cocinera
  Cl->>M: arma su pedido
  M->>H: POST /m/<slug>/pedido {id generado por su celular, items, día, hora…}
  H->>P: recibirPedido
  P->>P: valida con el menú vigente (horario, pausa, existencias) y calcula el total
  P->>D: cambiar(puestos/<cocina>) folio+1, quedan−n (escritura condicionada)
  P->>V: avisar(celulares de la cocinera)
  V->>S: notificación SIN contenido (VAPID)
  S-->>K: «Tienes un pedido nuevo»
  H-->>M: {folio, estado: nuevo}
  M->>Cl: «Enviar por WhatsApp» (mensaje ya escrito)
  loop cada 15 s
    M->>H: GET /m/<slug>/pedido/<id>
  end
```

## La cocinera atiende y cobra por transferencia

```mermaid
sequenceDiagram
  actor K as Cocinera
  participant Pu as puesto.js
  participant H as http.mjs
  participant P as pedidos.mjs
  actor Cl as Cliente
  loop cada 8 s
    Pu->>H: GET /api/pedidos?cocina&v
    H-->>Pu: {igual:true} o el puesto nuevo
  end
  K->>Pu: ✓ Sí puedo
  Pu->>H: POST /api/pedidos {accion: estado, por_pagar}
  H->>P: accionPuesto → aviso push al cliente si lo activó
  Cl->>H: GET pedido → ve CLABE, banco, titular y total
  Cl->>H: POST …/comprobante (foto o mensaje)
  K->>Pu: 🖼️ Ver su comprobante → revisa SU banco
  K->>Pu: ✓ Ya me pagó
  K->>Pu: 🍳 Ya está listo (pregunta si es para otro día)
  K->>Cl: WhatsApp ya escrito «ya puedes pasar»
  K->>Pu: 🛍️ Ya lo entregué → 🌙 Cerrar el día (corte sin contactos)
```

## Un asistente anota un pedido

```mermaid
sequenceDiagram
  actor K as Cocinera
  participant Mu as Muse (asistente)
  participant H as http.mjs
  participant As as asistentes.mjs
  participant P as pedidos.mjs
  participant U as uso.mjs
  K->>Mu: «Anota 2 roscas para Ana el 5 a las 10»
  Mu->>H: GET /api/v1/openapi.json (una vez)
  Mu->>H: POST /api/v1/pedidos {idempotency, cliente, productos, dia, hora} + Bearer atc_…
  H->>As: permisoDe(llave) → huella → cocina y dueña
  As->>As: ¿idempotency ya visto? → {duplicado:true}
  As->>P: accionPuesto(anotar) → nace confirmado, descuenta quedan
  H->>U: anotarAsistente(llave, anotarPedido, ok)
  H-->>Mu: {pedido: folio, total, estado}
  Mu->>K: «Listo, folio 4, $700»
```

## Administrador borra una cuenta

```mermaid
sequenceDiagram
  actor Ad as Administrador
  participant P as admin.js
  participant H as http.mjs
  participant A as admin.mjs
  participant D as almacén
  Ad->>P: busca por correo
  P->>H: GET /api/admin/buscar?q=
  Ad->>P: Borrar cuenta + escribe el nombre + motivo
  P->>H: POST /api/admin/borrar-cuenta
  H->>A: borrarCuentaAdmin
  A->>D: cocinas (con pedidos y fotos), menús, sesiones, contactos, códigos, llave, prospecto
  A->>D: admin/bitacora: huellas del correo y WhatsApp + cifras
  H-->>P: {ok}
```
