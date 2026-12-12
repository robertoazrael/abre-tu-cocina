# Cómo se construyó «Abre tu cocina» (y cómo pedirle un sistema a un agente)

Este proyecto **lo construyó un agente de IA**, Claude Opus 5.5 trabajando en Claude Code, siguiendo una idea y unas reglas definidas por una persona: **Roberto Medina (Robert Dev)**. No lo ocultamos; al contrario, lo documentamos para que otras personas aprendan a hacerlo.

## 1. De dónde salió la idea

Roberto vive en Yucatán. En su casa, su mamá hace un pozole buenísimo, y como ella hay miles de personas que cocinan delicioso: tamales, birria, arepas, cochinita. Abrir un restaurante cuesta mucho, pero esas personas **ya cocinan para su familia**, y preparar un poco más para vender les sale barato. Lo que les falta es saber qué vender, a cuánto y cómo anunciarlo desde el celular.

Dos casos reales le ayudaron a ver el problema: una señora que vende arepas y un emprendedor de hamburguesas gourmet. Antes de pensar en sistemas de pedidos o agentes que contesten mensajes, una cocina nueva necesita lo básico: **un buen menú, un precio con sustento y una forma de anunciarse**.

## 2. Quién hizo qué

| Quién | Qué hizo |
| --- | --- |
| **Roberto Medina** | Tuvo la idea y la visión (impulsar el emprendimiento desde la cocina de casa). Definió las reglas y tomó las decisiones de alcance: agregar el formulario de pedidos sin servidor, aprobar el gasto de IA, aprobar la publicación del repo y del sitio y pedir esta documentación. |
| **ChatGPT** | Ayudó a Roberto a redactar el **encargo** inicial: objetivo, entregables, reglas, rúbrica del concurso y plan de trabajo. |
| **Claude Opus 5.5** (en Claude Code) | Leyó el encargo, hizo las preguntas necesarias, eligió la arquitectura, escribió el código, las pruebas y la documentación, probó en el navegador, hizo la prueba real con Gemini, corrigió los fallos y desplegó en Netlify con permiso de Roberto. |
| **Gemini** (Google) | Es el modelo que corre **dentro** de la aplicación: entiende el relato de cada usuario y decide qué herramientas usar. |

## 3. Línea de tiempo (10 de diciembre de 2026)

Tomada de las fechas de los archivos y de `git log`:

| Hora (Playa del Carmen) | Hito |
| --- | --- |
| 14:00 | Arranca el Deskathon 2026 |
| 16:00 | El encargo queda en la carpeta del proyecto y Claude lo lee |
| 16:00–16:25 | Preguntas de alcance; Roberto pide el formulario de pedidos. Se construyen el agente, la entrevista, el menú, el cartel, la ficha de costos y el panel de comandas, probados en el navegador en tamaño celular |
| 16:25 | Primer commit: producto completo en modo de ejemplo con 21 pruebas |
| 16:35–16:39 | Prueba real con Gemini y corrección de dos problemas; publicación del repo y despliegue en Netlify |
| Después | Guías con fuentes verificadas, esta documentación y la página de presentación |

## 4. Las reglas que se siguieron

El encargo traía reglas explícitas. Varias son buenas prácticas que vale la pena copiar:

1. **No inventar datos.** Ningún precio, costo ni ganancia sale de la IA. Si falta un dato, el resultado se marca «parcial».
2. **Datos ficticios.** Ningún cliente ni teléfono real; los ejemplos usan «999 000 0000».
3. **Las llaves solo en el servidor.** Nunca en el chat, el código, el README ni el frontend. El repo incluye un `.env.example` sin valores.
4. **Preguntar antes de gastar o publicar.** El agente no llamó a Gemini (que podía generar cargos) ni hizo público el repo hasta que Roberto lo aprobó.
5. **Hacer visible el trabajo del agente** sin simularlo. La pestaña ✦ Agente muestra las llamadas reales, y el modo sin IA se etiqueta como «modo de ejemplo».
6. **Un solo escenario bien resuelto vale más que diez a medias.** Si faltaba tiempo, se recortaba primero lo decorativo y nunca el flujo de punta a punta, el video ni la documentación.

## 5. Problemas reales que aparecieron (y cómo se resolvieron)

Documentarlos es parte de aprender. Un agente también se equivoca, y lo importante es tener pruebas y validaciones que lo detecten.

| Problema | Cómo se detectó | Solución |
| --- | --- | --- |
| La API de Gemini estaba inestable: 404 vacíos, 503 «alta demanda» y una respuesta de 55 s | Prueba real antes de publicar | Modelos de respaldo, presupuesto de tiempo, razonamiento bajo y botón «Seguir en modo de ejemplo» |
| Gemini **omitió** el tocino de la hamburguesa BBQ pero preguntó su costo, y la ficha salía «completa» con un costo falso | Revisión del resultado en producción | Regla en el prompt y una **validación en la herramienta** que rechaza preguntar por ingredientes no registrados; prueba automática |
| El código de demo quedó vacío en Netlify por un error del propio agente en un comando | El sitio respondía `requiereCodigo: false` | Se regeneró el código, se volvió a desplegar y se comprobó que sin código responde 401 |

## 6. Buenas prácticas para pedirle un sistema a un agente

Lo que funcionó en este proyecto, en forma de lista para reutilizar:

### Antes de empezar: escribe un buen encargo

- **Describe el problema y a la persona**, no solo la solución («una señora que vende arepas no sabe a cuánto vender»).
- **Define el resultado verificable:** qué debe poder hacer el usuario al terminar y qué entregables recibe.
- **Pon límites de alcance explícitos:** lo que *no* se hace también es una instrucción («sin chat abierto», «sin pagos», «sin scraping»).
- **Escribe las reglas de seguridad y de dinero:** dónde van las llaves, cuándo preguntar y qué nunca publicar.
- **Da criterios de aceptación** («si falta un costo, mostrar parcial»). Se convierten directamente en pruebas.
- **Indica el contexto de entrega:** fecha límite, rúbrica y formato (repo público, video de 2 minutos).

### Durante la construcción

- **Responde las preguntas del agente pronto.** Una sola decisión, como «sí, agrega el formulario, pero sin servidor», cambia el diseño completo.
- **Pide que las cuentas las haga el código, no la IA.** Pide también validaciones que obliguen al modelo a corregirse.
- **Exige pruebas automáticas y una prueba en el navegador real.** Varios errores solo se vieron al usar la app.
- **Prueba con la IA real antes de publicar.** El modo de ejemplo no detecta lo que hará el modelo real.
- **Revisa los resultados como usuario, no como programador:** ¿el precio tiene sentido?, ¿el cartel se lee?

### Al entregar

- **Revisa qué se publica:** sin llaves (`git ls-files`), sin datos reales y con licencia.
- **Prueba en incógnito** el sitio, el enlace del menú y el repo.
- **Documenta para humanos:** qué hace, cómo arrancarlo, cómo trabaja el agente, sus límites y quién hizo qué.

## 7. Plantilla de encargo

Puedes copiar esta plantilla para tu propio proyecto:

```markdown
# <Nombre del proyecto> | Encargo para el agente

## Problema
<Quién sufre el problema, con un ejemplo real.>

## Resultado que quiero ver
<Qué hace la persona paso a paso y qué recibe al final. Entregables numerados.>

## Fuera de alcance
<Lista de lo que NO se construye.>

## Reglas
- Datos: <ficticios, privados, qué nunca se publica>
- Dinero y llaves: <dónde van las llaves; preguntar antes de gastar>
- Publicación: <preguntar antes de hacer algo público>
- Honestidad: <qué no debe inventar la IA>

## Criterios de aceptación
- [ ] <comportamiento verificable 1>
- [ ] <comportamiento verificable 2>

## Arquitectura sugerida (opcional)
<Tu punto de partida; permite que el agente proponga algo más simple si lo justifica.>

## Entrega
<Fecha límite, formato, rúbrica, video, README.>
```

## Segunda versión: escuchar a quien lo va a usar

Al probar la primera versión, Roberto notó algo que ninguna prueba automática detecta: **él mismo no entendió el «código de demo»**, y eso que pidió la app. Si quien la encargó se confunde, una cocinera de 60 años no va a pasar de ahí. De esa revisión (con ideas de Roberto, una propuesta de ChatGPT y la opinión de Claude) salieron los cambios:

| Antes | Después | Por qué |
| --- | --- | --- |
| Código de demo para usar la IA | Registro ligero: «¿Cómo te dicen?» + WhatsApp o correo; 2 cocinas por contacto | Se entiende, da prospectos y paga los centavos de IA |
| Si la IA fallaba, se ofrecía «modo de ejemplo» con su texto | Se conserva su texto y llena su menú a mano | Nunca cambiar la historia de alguien por un guion sin avisar |
| «Agente», «IA», «modo de ejemplo» en pantalla | «Arma tu menú», «Comparte», «Por dentro» | La gente que cocina no usa esas palabras |
| Enlace larguísimo con el menú dentro | Enlace corto `/m/nombre`, imagen del menú, PDF y QR | Nadie comparte un enlace que no puede leer |
| Menú solo para verse | Menú también en JSON con formato estable | Es el enchufe del futuro asistente de WhatsApp |

**Lección para quien pide sistemas a un agente:** pruébalo tú como si fueras la usuaria final antes de pedir más funciones. El agente cumple el encargo al pie de la letra («limita la exposición del endpoint»); traducir eso a algo que entienda una persona sin experiencia técnica es una decisión de producto que conviene revisar con ojos humanos.
