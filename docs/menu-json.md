# Formato JSON del menú (`abre-tu-cocina/menu`, versión 2)

Cada menú publicado con enlace corto también se puede leer como datos:

```
GET https://abretucocina.com/m/<nombre>/menu.json
```

Responde con CORS abierto (`access-control-allow-origin: *`) y caché de 60 s. La persona que cocina no ve este archivo; existe para que **otras herramientas** usen el menú real: por ejemplo, un asistente que conteste el WhatsApp de la cocina, un directorio de cocinas por ciudad o un punto de venta.

## Reglas del formato

- **Solo datos públicos.** Nunca lleva costos, ingredientes con precio, margen, domicilio ni datos para transferir (CLABE, titular). El servidor lo garantiza con `sanitizarMenu()` ([public/lib/esquema.js](../public/lib/esquema.js)), que reconstruye el objeto campo por campo y descarta lo demás.
- **Flexible para cualquier cocina.** Pozole por litro, tamales por docena, aguas por vaso, hamburguesas con extras: la `unidad`, la `categoria` y las `opciones` cubren los casos sin cambiar el formato.
- **Estable.** Si un campo cambia de significado, sube `v`. Los campos nuevos se agregan sin romper a quien ya lee la versión 2.

## Ejemplo (datos ficticios)

```json
{
  "formato": "abre-tu-cocina/menu",
  "v": 2,
  "moneda": "MXN",
  "slug": "tortas-el-guero",
  "actualizado": "2026-12-11T18:00:00.000Z",
  "nombre": "Tortas El Güero",
  "lema": "Como las de la esquina, pero en tu casa",
  "zona": "Centro",
  "cuando": "Viernes y sábado · 6 a 10 pm",
  "tipo": "semanal",
  "horario": { "tipo": "semanal", "dias": ["viernes", "sábado"], "horas": "6 a 10 pm", "fecha": "", "apartarHasta": "" },
  "entrega": "Pasa a recoger o envío a domicilio ($20)",
  "recoger": true,
  "domicilio": true,
  "costoEnvio": 20,
  "notaEntrega": "",
  "canal": "whatsapp",
  "contacto": "999 000 0000",
  "anticipacion": "Pide con 1 hora de anticipación",
  "pagos": ["efectivo", "transferencia"],
  "efectivo": "cambio",
  "productos": [
    {
      "id": "torta-cubana",
      "nombre": "Torta cubana",
      "descripcion": "Milanesa, salchicha, jamón y queso",
      "emoji": "🥪",
      "unidad": "pieza",
      "precio": 95,
      "categoria": "Tortas",
      "disponible": true,
      "opciones": [{ "nombre": "Con chiles en vinagre", "precioExtra": 0 }, { "nombre": "Doble queso", "precioExtra": 15 }]
    }
  ],
  "faq": [{ "p": "¿Hacen envíos?", "r": "Sí, en el Centro por $20." }],
  "estilo": "calido"
}
```

## Campos

| Campo | Tipo | Notas |
| --- | --- | --- |
| `formato`, `v` | texto, número | Siempre `abre-tu-cocina/menu` y `2` |
| `moneda` | texto | `MXN` |
| `slug`, `actualizado` | texto | Nombre del enlace corto y fecha ISO de la última publicación |
| `nombre`, `lema`, `zona` | texto | `zona` es general (colonia o ciudad), nunca un domicilio |
| `cuando` | texto | Horario listo para mostrar |
| `horario` | objeto | `tipo` (`semanal` o `temporada`), `dias`, `horas`, `fecha`, `apartarHasta` |
| `entrega`, `recoger`, `domicilio`, `costoEnvio`, `notaEntrega` | | Cómo llega el pedido. `costoEnvio` es lo que paga el cliente |
| `canal`, `contacto`, `anticipacion`, `pagos` | | Cómo pedir y pagar. `canal`: `whatsapp`, `instagram`, `facebook`, `telefono`, `otro` |
| `efectivo` | texto | `cambio` (lleva cambio), `exacto` (pide el pago exacto) o vacío |
| `productos[]` | lista (máx. 30) | `id`, `nombre`, `descripcion`, `emoji`, `unidad`, `precio`, `categoria`, `disponible`, `opciones[]` (`nombre`, `precioExtra`) |
| `faq[]` | lista (máx. 5) | Preguntas frecuentes: `p`, `r` |
| `estilo` | texto | Paleta del cartel |

## Ideas para usarlo

- **Asistente de WhatsApp:** al recibir «¿qué tienen hoy?», lee el JSON y responde con los productos `disponible: true`, sus precios y el horario. Para tomar el pedido usa `id` y `opciones`.
- **Directorio de cocinas:** agrupa menús por `zona` y `tipo` (por ejemplo, «tamales para el 2 de febrero cerca de mí»).
- **Punto de venta o inventario:** marca `disponible: false` cuando se acaba algo y el menú público lo refleja.
