# 🍲 Abre tu cocina

**Tu sazón ya es un negocio.** En México, Colombia y en cualquier ciudad hay alguien que hace el mejor pozole, los mejores tamales o las mejores arepas de su colonia. Abrir un restaurante cuesta mucho, pero esa persona ya cocina para su familia, y preparar un poco más para vender le sale barato. Lo que le falta es saber **qué vender, a cuánto y cómo anunciarlo**.

*Abre tu cocina* es un iniciador de negocio pensado para el celular. La persona cuenta con sus palabras qué cocina («Quiero vender hamburguesas gourmet los viernes y sábados…»). Un agente con IA convierte ese relato en datos, detecta qué falta y hace pocas preguntas. Al final, la persona recibe todo listo:

1. **Menú móvil con enlace para compartir.** Muestra productos, precios en MXN, días y horario, forma de entrega y cómo pedir. No muestra costos ni domicilio, y abre en incógnito sin cuenta.
2. **Cartel cuadrado (1080×1080) para WhatsApp e Instagram,** con un texto listo para copiar y los mismos precios y horarios del menú.
3. **Ficha privada de costo por porción y precio propuesto.** Trae el desglose, los datos que faltan y un recálculo inmediato. Si falta un costo, el resultado sale como **parcial**.

Además incluye:

- **Simulador de ventas** («¿y si vendo 15 por día?»).
- Modo **por temporada**, para quien solo vende el 15 de septiembre, el 2 de febrero o en Navidad.
- **Formulario de pedidos** dentro del menú: arma el pedido y lo manda por WhatsApp.
- **Panel de comandas** local: pedidos por estado, lista de qué preparar, impresión o PDF y exportación a CSV.
- **Kit descargable en un solo HTML** que funciona sin internet.
- **Guía para publicar** en WhatsApp Business, Instagram y Facebook, con textos para copiar, consejos para pagar publicidad y **fuentes verificadas** ([public/lib/recursos.js](public/lib/recursos.js)): ayuda oficial, un libro abierto de costeo de recetas, la NOM-251 y búsquedas de videos en YouTube.

> Proyecto creado durante el **Deskathon 2026** (tema: *Agentes para todos*). Todos los datos son ficticios.

**Enlaces:** [App](https://abre-tu-cocina.netlify.app) · [Presentación del proyecto](https://abre-tu-cocina-proyecto.netlify.app) · [Arquitectura para estudiantes](docs/arquitectura.md) · [Cómo se construyó y buenas prácticas con agentes](docs/como-se-construyo.md)

## Créditos y transparencia

- **Idea, visión y decisiones:** Roberto Medina (Robert Dev).
- **Código, pruebas y documentación:** escritos por **Claude Opus 5.5** (Anthropic) en Claude Code, a partir de un encargo con reglas explícitas y bajo la supervisión de Roberto. ChatGPT ayudó a redactar el encargo.
- **IA dentro de la app:** Google Gemini, con llamadas a herramientas.

Lo decimos abiertamente porque el proyecto también sirve para aprender a pedirle un sistema a un agente: ver [docs/como-se-construyo.md](docs/como-se-construyo.md).

## Cómo se usa (sin programar)

1. Escribe tu relato o toca un ejemplo (🍔 hamburguesas, 🇲🇽 pozole, 🫔 tamales).
2. Revisa los 4 pasos: **negocio → productos → cuándo y cómo → precio**. Los campos amarillos son lo que falta.
3. Toca **«Generar mis 3 entregables»**.
4. Comparte el enlace del menú, descarga el cartel y guarda tu ficha de costos.

## Cómo trabaja el agente

```
Relato ─▶ Gemini ──▶ registrar_negocio  (valida contra el esquema; si falla, el modelo corrige)
                 ├─▶ calcular_costo     (código determinista por producto)
                 └─▶ pedir_datos        (máx. 4 preguntas: lo que más afecta precio/publicación)
                          │
              Entrevista de 4 pasos (la persona edita/confirma)
                          │
Registro aprobado ─▶ Gemini ──▶ calcular_precios
                            ├─▶ redactar_textos     (se RECHAZA si trae precios u horarios → reintenta)
                            ├─▶ armar_menu_publico  (filtra costos y domicilio; arma el enlace)
                            └─▶ generar_cartel      (spec derivada del mismo menú)
```

- **Gemini decide** qué herramienta llamar y en qué orden; el servidor ejecuta **herramientas reales** ([server/agente.mjs](server/agente.mjs)) y le devuelve el resultado.
- **Las cuentas las hace el código, no la IA** ([public/lib/costos.js](public/lib/costos.js)):
  - Costo por porción = (ingredientes de la tanda + gas o luz) ÷ rendimiento + empaque.
  - **Margen sobre venta**: precio = costo ÷ (1 − margen). Debe estar entre 1 % y 80 %.
  - **Recargo sobre costo**: precio = costo × (1 + recargo).
  - El precio se redondea hacia arriba a múltiplos de $5. No se inventan precios de tienda.
  - El precio manual con costos incompletos **no** confirma el margen.
- **Un solo registro** ([public/lib/esquema.js](public/lib/esquema.js)) alimenta el menú, el cartel, el texto y la ficha. Por eso los precios siempre coinciden.
- Si el modelo se salta un paso obligatorio, el código lo ejecuta y la pestaña **✦ Agente** lo marca como «ejecutada por el código como respaldo».
- En la pestaña **✦ Agente** se ve cada llamada: herramienta, entrada, salida y si fue rechazada.

### Modo de ejemplo

Si no hay `GEMINI_API_KEY`, o si se desmarca «Usar el agente con IA», un **guion fijo sustituye solo al modelo** ([server/ejemplo.mjs](server/ejemplo.mjs)). Las herramientas, la validación y los cálculos son los mismos y se ejecutan de verdad. La interfaz lo marca como **«Modo de ejemplo»**.

## Arrancar

Requisito: Node 20 o más reciente. No hay dependencias que instalar.

```bash
cp .env.example .env      # pon tu GEMINI_API_KEY (opcional)
npm run dev               # http://localhost:8788
npm test                  # 23 pruebas: costos, privacidad del menú, bucle del agente
```

### Variables de entorno (solo servidor)

| Variable | Uso |
| --- | --- |
| `GEMINI_API_KEY` | Llave de Gemini. Sin ella, la app corre en modo de ejemplo. |
| `GEMINI_MODEL` | Opcional; lista separada por comas con respaldo. Por defecto `gemini-flash-lite-latest,gemini-flash-latest,gemini-2.5-flash-lite`. |
| `CODIGO_DEMO` | Opcional. Si se define, exige el encabezado `x-codigo-demo` para usar Gemini (el modo de ejemplo queda abierto). |
| `MODO_EJEMPLO` | `1` fuerza el modo de ejemplo. |
| `LIMITE_POR_IP`, `LIMITE_TOTAL` | Llamadas por IP cada 10 minutos (12) y tope por instancia (300). |

La llave solo vive en el servidor: viaja en el encabezado `x-goog-api-key`, nunca en la URL, el frontend ni los registros.

## Desplegar en Netlify

```bash
netlify init                                   # crea el sitio (publish: public, functions: netlify/functions)
netlify env:set GEMINI_API_KEY <tu-llave>      # opcional
netlify env:set CODIGO_DEMO <código>           # recomendado si el sitio es público
netlify deploy --prod
```

## Límites y seguridad

- El relato admite hasta 1,200 caracteres y el registro hasta 20 KB. Se aceptan máximo 3 productos y 12 ingredientes por producto. El agente da máximo 6 vueltas y cada corrida tiene un presupuesto de 24 s (`LIMITE_MS`) con modelos de respaldo si uno falla o se satura.
- Hay un límite de solicitudes por IP y un tope por instancia. En serverless son límites de mejor esfuerzo; para una demo pública usa `CODIGO_DEMO`.
- El **menú público** solo lleva campos públicos dentro del `#hash` del enlace. No guarda nada en un servidor, así que abre en incógnito.
- Las **comandas** se guardan en el `localStorage` del dispositivo. Es un panel local pensado para empezar, no un sistema de pedidos en línea.
- La guía de higiene, permisos e impuestos es información general, no asesoría legal ni fiscal.
- Fuera de alcance: cuentas de Meta, integración oficial con WhatsApp, anuncios pagados, cobros y scraping de precios.

## Estructura

```
public/            sitio estático (sin build)
  index.html       app móvil
  app.js, app.css  entrevista, resultados y pestañas
  menu.html        menú público + pedidos + panel de comandas (autocontenido; también es el kit descargable)
  lib/             costos.js · esquema.js · cartel.js · ejemplos.js · recursos.js (compartidos con el servidor)
server/            agente.mjs (Gemini + herramientas) · ejemplo.mjs · http.mjs (límites) · dev.mjs
netlify/functions/ agente.mjs → /api/agente
tests/             node:test
presentacion/      página de presentación del proyecto (sitio aparte, con formulario de contacto)
docs/              arquitectura, cómo se construyó, guion del video y checklist de entrega
```

## Lo que sigue

Cuando muchas cocinas caseras estén vendiendo, el siguiente paso natural es un **directorio de cocinas por ciudad** para encontrar «el mejor pozole cerca de mí». Más adelante vendrían herramientas para quien ya recibe muchos pedidos: un asistente que conteste mientras cocinas, inventario y punto de venta.

## Licencia

MIT. Los ejemplos son ficticios.
