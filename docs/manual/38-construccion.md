# Construcción: código, pruebas y lo que encontramos

## Estructura del repositorio

```
abre-tu-cocina/
├── public/                 lo que ve el navegador (se publica tal cual, con ?v=hash)
│   ├── index.html app.js app.css    app de la cocinera
│   ├── puesto.js                    Mis pedidos
│   ├── menu.html                    menú del cliente (autocontenido)
│   ├── admin.html admin.js admin.css panel
│   ├── sw.js                        service worker de avisos
│   ├── lib/                         reglas compartidas con el servidor
│   ├── img/  vendor/                imágenes, logo e íconos; QR
│   └── privacidad, terminos, eliminacion-datos, resumen (.html)
├── server/                 lógica del servidor (ver Arquitectura)
├── netlify/functions/api.mjs   entrada en Netlify → manejar()
├── scripts/                construir, mudanza, cambiar-correo, docs
├── tests/                  node:test, sin librerías
├── docs/                   esta documentación (manual/ + anexos)
├── presentacion/           página del proyecto (otro sitio)
├── .github/                Dependabot y pruebas en GitHub Actions
├── Dockerfile  docker-compose.yml  netlify.toml  .env.example
└── package.json            2 dependencias; scripts dev, test, docs, deploy:app, mudanza
```

## Trabajar en local

```bash
npm ci
cp .env.example .env          # sin llaves: modo de ejemplo, correos a la consola
npm run dev                   # http://localhost:8788
npm test                      # 113 pruebas, datos en memoria
npm run docs                  # vuelve a armar docs/manual.html
```

- `MODO_EJEMPLO=1` fuerza el agente sin IA aunque haya llave.
- Sin `RESEND_API_KEY`, el código para entrar se imprime en la consola.
- `DATOS_DIR=./.datos` (por omisión) guarda los JSON; `:memoria:` en pruebas.

## Convenciones

- **Español** en nombres, comentarios y mensajes; los textos para la cocinera, sin tecnicismos.
- Módulos ES (`.mjs` en el servidor, `.js` en `public/`), Node 24 (mínimo 20). Sin TypeScript ni transpilación.
- Cada módulo empieza con un comentario que explica **qué guarda y por qué**.
- Nada se guarda sin pasar por `normalizarRegistro` o validaciones del módulo; nada sale al público sin pasar por `menuPublico`.
- Errores para la persona: `falla('mensaje claro', status)`.
- Commits pequeños y descriptivos; ramas por tema → sitio de pruebas → fusión a `main` → producción.

## Pruebas automáticas

| Archivo | Pruebas | Qué protege |
| --- | --- | --- |
| `registro.test.mjs` | 24 | Cuenta, código, recuperación, dueños de menús, precios al día, CLABE privada |
| `agente.test.mjs` | 14 | Bucle con Gemini simulado: reintentos, respaldo de modelos, llave fuera de la URL, costos no enviados |
| `esquema.test.mjs` | 12 | Limpieza, **privacidad del menú**, enlace ida y vuelta, cartel = menú, nombres largos |
| `pedidos.test.mjs` | 12 | Precio del servidor, duplicados, horarios, existencias, estados, transferencias, cierre |
| `ventas.test.mjs` | 12 | Horarios, tandas, zonas horarias |
| `costos.test.mjs` | 10 | Fórmulas, redondeo, parcial, pérdida |
| `asistentes.test.mjs` | 7 | Llaves, idempotencia, confirmación de precio, firma S3 |
| `mudanza.test.mjs` | 4 | Archivos y Blobs se comportan igual; copia completa |
| `salud.test.mjs` | 4 | Servicios, versiones, llaves nunca expuestas |
| `uso.test.mjs` | 4 | Conteos sin datos personales, una llave por asistente |
| `admin.test.mjs` | 3 | Acceso, búsqueda, borrado con huellas |
| `limites.test.mjs` | 3 | Plan gratis, excepciones, conservar lo que ya tenían |
| `r2.test.mjs` | 3 | Fotos en carpetas por cocina, paso a R2, medición |
| `cocinas.test.mjs` | 1 | Guardar con versión |

Las pruebas usan `fetch` simulado (Gemini, R2, Resend), así que **no gastan cuota ni necesitan red**. En GitHub corren en cada push a `main` y en cada propuesta (`.github/workflows/pruebas.yml`).

Además de las automáticas, cada cambio visible se prueba en el navegador (tamaño celular) antes de publicarlo en el sitio de pruebas.

## Lo que encontramos al construir

| Hallazgo | Cómo se vio | Qué se hizo |
| --- | --- | --- |
| Gemini inestable: 404, 503, respuestas de 55 s | Prueba real | Lista de modelos de respaldo, presupuesto de 24 s, salida sin IA |
| La IA omitió un ingrediente pero preguntó su costo | Resultado en producción | Validación en la herramienta `pedir_datos` + prueba |
| El «código de demo» no se entendía | Prueba del propio dueño | Registro ligero; después, código al correo |
| Un pedido guardado en `localStorage` se perdió | Primer pedido real | Todo pedido vive en el servidor |
| Dos celulares editando se borraban cambios | Uso real | Versión + escritura condicionada (409) |
| Riesgo de comprobantes falsos en transferencias | Conversación con cocineras | La CLABE solo tras aceptar; la foto no confirma |
| Nombres cortados («aránda») | Muse leyó el menú | Límite de 60 y corte en palabra completa |
| «Por preparar» vacío con pedidos nuevos | Muse | `porAceptar` y `pedidoTotal` en la API |
| Dos llaves de Muse para la misma cocina | Panel de salud | Una llave por asistente: la nueva reemplaza |
| La revisión de versiones no se guardaba | Panel en pruebas | Guarda aunque falle una parte y dice cuál |
| «Avisos: llaves creadas» confundía | Panel | Ahora cuenta celulares suscritos |
| Seguir/Abrir confuso en la lista de cocinas | Uso del dueño | «Abrir» si ya tiene enlace |

Historia completa: anexo «Cómo se construyó».

## Deuda técnica y riesgos conocidos

| Tema | Riesgo | Siguiente paso |
| --- | --- | --- |
| `CLAVE_ADMIN` en la URL del CSV | La clave puede quedar en historiales y registros | Pasar CSV y cambio de correo al panel; quitar la variable |
| Datos en archivos = un solo contenedor | No escala horizontalmente fuera de Netlify | Otro `almacen.mjs` (Postgres, KV) si hace falta |
| Medir espacio lee todo | Lento con muchos datos | Contadores al escribir |
| Límites por instancia en memoria | Cada instancia de función cuenta por separado | Contador global en el almacén |
| Sondeo cada 8 s | Gasto de invocaciones con muchas cocinas abiertas | Ajustar intervalo o usar avisos |
| Mermaid y marked copiados en `docs/manual/vendor` | Hay que actualizarlos a mano (versión fija) | Bajar la versión nueva y correr `npm run docs` |
| `app.js` de 2,400 líneas | Difícil de navegar | Partir por vista cuando se toque |
